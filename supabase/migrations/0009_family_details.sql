-- New registration form: who is coming (one adult at most, children by age) and home address.

alter table public.registrations add column if not exists details jsonb;  -- {first, last, companion, children[8]}

-- The home address is kept apart so that only super admins can read it (gate volunteers read registrations).
create table if not exists public.registration_private (
  reg_id uuid primary key references public.registrations(id) on delete cascade,
  address text not null
);
alter table public.registration_private enable row level security;
drop policy if exists private_super_read on public.registration_private;
create policy private_super_read on public.registration_private for select to authenticated using (public.is_super());
grant select on public.registration_private to authenticated;
grant all on public.registration_private to service_role;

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
  jn int := coalesce((p->>'jain')::int, 0);
  d jsonb := case when jsonb_typeof(p->'details') = 'object' then p->'details' end;
  kids_list jsonb;
  companion text := coalesce(p->'details'->>'companion', '');
  stored jsonb;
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
  -- the newer form sends who is coming; the counts are worked out here from that
  if d is not null then
    kids_list := case when att and jsonb_typeof(d->'children') = 'array' then d->'children' else '[0,0,0,0,0,0,0,0]'::jsonb end;
    if not att then companion := ''; end if;
    if companion not in ('', 'spouse', 'fiance', 'parent') or jsonb_array_length(kids_list) <> 8
       or exists (select 1 from jsonb_array_elements_text(kids_list) x where x !~ '^([0-9]|10)$') then
      raise exception 'invalid_family';
    end if;
    ad := 1 + case when companion = '' then 0 else 1 end;  -- the member and at most one adult
    select coalesce(sum(x::int), 0) into kd from jsonb_array_elements_text(kids_list) x;
    if kd > 10 then raise exception 'invalid_family'; end if;
    jn := case when d->>'food' = 'nog' then ad + kd else 0 end;  -- "jain" holds the no onion-garlic count
    stored := jsonb_build_object('first', left(d->>'first', 60), 'last', left(d->>'last', 60), 'companion', companion, 'children', kids_list);
  end if;
  loop
    new_code := 'SP27-';
    for i in 1..10 loop
      new_code := new_code || substr(chars, 1 + floor(random() * 32)::int, 1);
    end loop;
    exit when not exists (select 1 from registrations where code = new_code);
  end loop;
  insert into registrations (id, code, full_name, phone, chapter_id, company, email, photo, thumb, attending, adults, kids, jain, special, created_at, details)
  values (new_id, new_code, trim(p->>'full_name'), ph, p->>'chapter_id', left(p->>'company', 120), left(p->>'email', 120),
          p->>'photo', p->>'thumb', att, case when att then ad else 0 end, case when att then kd else 0 end,
          case when att then jn else 0 end, left(p->>'special', 500), new_ts, stored);
  if char_length(trim(coalesce(p->>'address', ''))) > 0 then
    insert into registration_private (reg_id, address) values (new_id, left(trim(p->>'address'), 300));
  end if;
  return jsonb_build_object('id', new_id, 'code', new_code, 'created_at', new_ts);
end $$;
