-- "Edit your response": a member changes their own registration until 26 December 2026 (India time).
-- Run after 0009. Super admins can edit at any time.

-- A changed photo gets a new file name, because guests may only add files, never overwrite them.
alter table public.registrations
  add column if not exists photo_rev int not null default 0,
  add column if not exists photo_at timestamptz;

create or replace function public.photo_upload_allowed(object_name text) returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from registrations r
    where object_name = r.id::text || case when r.photo_rev = 0 then '' else '-' || r.photo_rev end || '.jpg'
      and coalesce(r.photo_at, r.created_at) > now() - interval '1 hour')
$$;

-- Super admin can correct the home address too.
grant insert, update on public.registration_private to authenticated;
drop policy if exists private_super_insert on public.registration_private;
create policy private_super_insert on public.registration_private for insert to authenticated with check (public.is_super());
drop policy if exists private_super_update on public.registration_private;
create policy private_super_update on public.registration_private for update to authenticated using (public.is_super()) with check (public.is_super());

-- Find by number AND chapter. Shares the wrong-try limits of find_pass.
create or replace function public.find_response(p_phone text, p_chapter text) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  client_ip text := coalesce(split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', ''), ',', 1), '');
  result jsonb;
begin
  if now() >= timestamptz '2026-12-27 00:00:00+05:30' then raise exception 'edit_closed'; end if;
  delete from lookup_hits where at < now() - interval '1 day';
  if (select count(*) from lookup_hits where phone = p_phone) >= 5
     or (select count(*) from lookup_hits where ip = client_ip and at > now() - interval '10 minutes') >= 30 then
    raise exception 'rate_limited';
  end if;
  select jsonb_build_object(
           'code', r.code, 'full_name', r.full_name, 'phone', r.phone, 'chapter_id', r.chapter_id, 'company', r.company,
           'email', r.email, 'address', a.address, 'photo', r.photo, 'thumb', r.thumb, 'attending', r.attending,
           'adults', r.adults, 'kids', r.kids, 'jain', r.jain, 'special', r.special, 'details', r.details)
    into result
    from registrations r left join registration_private a on a.reg_id = r.id
    where r.phone = p_phone and r.chapter_id = p_chapter and r.source = 'online';
  if result is null then
    insert into lookup_hits (ip, phone) values (client_ip, p_phone);
  end if;
  return result;
end $$;
revoke all on function public.find_response(text, text) from public;
grant execute on function public.find_response(text, text) to anon, authenticated;

-- Needs the pass code (given only by find_response) together with the number. The number itself cannot be changed here.
create or replace function public.update_response(p jsonb) returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  client_ip text := coalesce(split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', ''), ',', 1), '');
  r registrations;
  att boolean := coalesce((p->>'attending')::boolean, false);
  d jsonb := p->'details';
  companion text := coalesce(p->'details'->>'companion', '');
  kids_list jsonb;
  ad int := 0;
  kd int := 0;
  new_photo boolean;
  rev int;
begin
  if now() >= timestamptz '2026-12-27 00:00:00+05:30' then raise exception 'edit_closed'; end if;
  delete from rate_hits where at < now() - interval '1 hour';
  if (select count(*) from rate_hits where ip = client_ip and at > now() - interval '10 minutes') >= 10 then
    raise exception 'rate_limited';
  end if;
  insert into rate_hits (ip) values (client_ip);

  select * into r from registrations where code = p->>'code' and phone = p->>'phone' and source = 'online' for update;
  if not found then raise exception 'not_found'; end if;

  if char_length(trim(coalesce(p->>'full_name', ''))) = 0 or char_length(p->>'full_name') > 120 then raise exception 'invalid_name'; end if;
  if char_length(coalesce(p->>'photo', '')) > 600000 or char_length(coalesce(p->>'thumb', '')) > 60000 then raise exception 'photo_too_large'; end if;
  if jsonb_typeof(d) is distinct from 'object' then raise exception 'invalid_family'; end if;
  kids_list := case when att and jsonb_typeof(d->'children') = 'array' then d->'children' else '[0,0,0,0,0,0,0,0]'::jsonb end;
  if not att then companion := ''; end if;
  if companion not in ('', 'spouse', 'fiance', 'parent') or jsonb_array_length(kids_list) <> 8
     or exists (select 1 from jsonb_array_elements_text(kids_list) x where x !~ '^([0-9]|10)$') then
    raise exception 'invalid_family';
  end if;
  if att then
    ad := 1 + case when companion = '' then 0 else 1 end;
    select coalesce(sum(x::int), 0) into kd from jsonb_array_elements_text(kids_list) x;
    if kd > 10 then raise exception 'invalid_family'; end if;
  end if;

  new_photo := coalesce(p->>'photo', '') <> '' and p->>'photo' is distinct from r.photo;
  rev := r.photo_rev + case when new_photo then 1 else 0 end;

  update registrations set
    full_name = trim(p->>'full_name'),
    chapter_id = p->>'chapter_id',
    company = left(p->>'company', 120),
    email = coalesce(nullif(left(p->>'email', 120), ''), email),
    photo = case when new_photo then p->>'photo' else photo end,
    thumb = case when new_photo then p->>'thumb' else thumb end,
    photo_rev = rev,
    photo_at = case when new_photo then now() else photo_at end,
    attending = att,
    adults = ad,
    kids = kd,
    jain = case when d->>'food' = 'nog' then ad + kd else 0 end,
    special = left(p->>'special', 500),
    details = jsonb_build_object('first', left(d->>'first', 60), 'last', left(d->>'last', 60), 'companion', companion, 'children', kids_list),
    -- someone who now says yes has no pass on WhatsApp yet: show it as pending on the dashboard
    wa_status = case when att and not r.attending then null else wa_status end
  where id = r.id;

  if char_length(trim(coalesce(p->>'address', ''))) > 0 then
    insert into registration_private (reg_id, address) values (r.id, left(trim(p->>'address'), 300))
    on conflict (reg_id) do update set address = excluded.address;
  end if;
  return jsonb_build_object('id', r.id, 'code', r.code, 'created_at', r.created_at, 'photo_rev', rev);
end $$;
revoke all on function public.update_response(jsonb) from public;
grant execute on function public.update_response(jsonb) to anon, authenticated;
