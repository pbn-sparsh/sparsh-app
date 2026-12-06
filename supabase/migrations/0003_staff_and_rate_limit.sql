-- 1) Volunteer management: name + email on staff, super admins can list everyone.
alter table public.staff add column if not exists name text, add column if not exists email text;
update public.staff s set email = u.email from auth.users u where u.id = s.user_id and s.email is null;
create policy staff_super_read on public.staff for select to authenticated using (public.is_super());
-- Creating/removing staff happens only in the manage-staff Edge Function (service role).

-- 2) Spam protection for the public form: per-IP and global rate limit inside submit_registration.
create table if not exists public.rate_hits (id bigserial primary key, ip text not null, at timestamptz not null default now());
create index if not exists rate_hits_at on public.rate_hits (at);
alter table public.rate_hits enable row level security;  -- no policies: only the security-definer function touches it

create or replace function public.submit_registration(p jsonb) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  new_code text;
  new_id uuid := gen_random_uuid();
  new_ts timestamptz := now();
  i int;
  ph text := regexp_replace(coalesce(p->>'phone', ''), '\D', '', 'g');
  att boolean := coalesce((p->>'attending')::boolean, false);
  ad int := coalesce((p->>'adults')::int, 0);
  kd int := coalesce((p->>'kids')::int, 0);
  client_ip text := coalesce(split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', ''), ',', 1), '');
begin
  -- limits: 10 per IP per 10 minutes, 300 in total per minute (1500 guests can still register over a few hours)
  delete from rate_hits where at < now() - interval '1 hour';
  if (select count(*) from rate_hits where ip = client_ip and at > now() - interval '10 minutes') >= 10
     or (select count(*) from rate_hits where at > now() - interval '1 minute') >= 300 then
    raise exception 'rate_limited';
  end if;
  insert into rate_hits (ip) values (client_ip);

  if char_length(trim(coalesce(p->>'full_name', ''))) = 0 or char_length(p->>'full_name') > 120 then raise exception 'invalid_name'; end if;
  if ph !~ '^[6-9][0-9]{9}$' then raise exception 'invalid_phone'; end if;
  if char_length(coalesce(p->>'photo', '')) > 600000 or char_length(coalesce(p->>'thumb', '')) > 60000 then raise exception 'photo_too_large'; end if;
  if exists (select 1 from registrations where phone = ph and source = 'online') then raise exception 'duplicate_phone'; end if;
  loop
    new_code := 'SP27-';
    for i in 1..10 loop
      new_code := new_code || substr(chars, 1 + floor(random() * 32)::int, 1);
    end loop;
    exit when not exists (select 1 from registrations where code = new_code);
  end loop;
  insert into registrations (id, code, full_name, phone, chapter_id, company, email, photo, thumb, attending, adults, kids, jain, special, created_at)
  values (new_id, new_code, trim(p->>'full_name'), ph, p->>'chapter_id', left(p->>'company', 120), left(p->>'email', 120),
          p->>'photo', p->>'thumb', att, case when att then ad else 0 end, case when att then kd else 0 end,
          case when att then coalesce((p->>'jain')::int, 0) else 0 end, left(p->>'special', 500), new_ts);
  return jsonb_build_object('id', new_id, 'code', new_code, 'created_at', new_ts);
end $$;
