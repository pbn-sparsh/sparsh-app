-- WhatsApp OTP before "Edit your response": only the owner of the number can open or change a response.
-- Run after 0012, at the same time as the new site goes live (the old site cannot edit after this).
--
-- Flow: the edit-otp Edge Function makes a 6 digit code, stores only its hash here (create_edit_otp)
-- and sends it on WhatsApp. The guest enters it (verify_edit_otp) and gets a token valid for 60 minutes.
-- find_response and update_response refuse to work without that token.

create table if not exists public.edit_otps (
  id bigserial primary key,
  phone text not null,
  ip text not null default '',
  code_hash text not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  tries int not null default 0,
  token_hash text,
  token_expires timestamptz
);
create index if not exists edit_otps_phone on public.edit_otps (phone, created_at);
create index if not exists edit_otps_ip on public.edit_otps (ip, created_at);
alter table public.edit_otps enable row level security;  -- no policies: only the functions below touch it

create or replace function public.otp_hash(p_phone text, p_secret text) returns text
language sql immutable set search_path = public
as $$ select encode(sha256(convert_to(p_phone || ':' || p_secret, 'UTF8')), 'hex') $$;
revoke all on function public.otp_hash(text, text) from public, anon, authenticated;

-- Called only by the edit-otp Edge Function (service role). Returns the new row id, or null when
-- this number and chapter have no online registration. The code itself is made by the function.
create or replace function public.create_edit_otp(p_phone text, p_chapter text, p_ip text, p_code text) returns bigint
language plpgsql volatile security definer set search_path = public
as $$
declare
  new_id bigint;
begin
  if now() >= timestamptz '2026-12-27 00:00:00+05:30' then raise exception 'edit_closed'; end if;
  if p_code !~ '^[0-9]{6}$' then raise exception 'bad_code'; end if;
  delete from edit_otps where created_at < now() - interval '2 days';
  delete from lookup_hits where at < now() - interval '1 day';

  -- same wrong-number limits as find_response / find_pass
  if (select count(*) from lookup_hits where phone = p_phone) >= 5
     or (select count(*) from lookup_hits where ip = p_ip and at > now() - interval '10 minutes') >= 30 then
    raise exception 'rate_limited';
  end if;
  if (select coalesce(sum(tries), 0) from edit_otps where phone = p_phone and created_at > now() - interval '1 day') >= 10 then
    raise exception 'otp_locked';
  end if;
  -- at most 3 codes per number in 15 minutes, 10 per network in an hour
  if (select count(*) from edit_otps where phone = p_phone and created_at > now() - interval '15 minutes') >= 3
     or (select count(*) from edit_otps where ip = p_ip and created_at > now() - interval '1 hour') >= 10 then
    raise exception 'rate_limited';
  end if;

  if not exists (select 1 from registrations where phone = p_phone and chapter_id = p_chapter and source = 'online') then
    insert into lookup_hits (ip, phone) values (p_ip, p_phone);
    return null;
  end if;

  insert into edit_otps (phone, ip, code_hash, expires_at)
  values (p_phone, p_ip, otp_hash(p_phone, p_code), now() + interval '10 minutes')
  returning id into new_id;
  return new_id;
end $$;
revoke all on function public.create_edit_otp(text, text, text, text) from public, anon, authenticated;
grant execute on function public.create_edit_otp(text, text, text, text) to service_role;

-- The guest's code check. Answers { token } or { error: wrong | expired | locked }.
-- Only the newest code of a number counts; 5 wrong tries end it, 10 wrong tries in a day lock the number.
create or replace function public.verify_edit_otp(p_phone text, p_code text) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  o edit_otps;
  token text;
begin
  if now() >= timestamptz '2026-12-27 00:00:00+05:30' then raise exception 'edit_closed'; end if;
  if (select coalesce(sum(tries), 0) from edit_otps where phone = p_phone and created_at > now() - interval '1 day') >= 10 then
    return jsonb_build_object('error', 'locked');
  end if;
  select * into o from edit_otps where phone = p_phone order by created_at desc limit 1 for update;
  if not found or o.expires_at < now() or o.token_hash is not null or o.tries >= 5 then
    return jsonb_build_object('error', 'expired');
  end if;
  if o.code_hash is distinct from otp_hash(p_phone, coalesce(p_code, '')) then
    update edit_otps set tries = tries + 1 where id = o.id;
    return jsonb_build_object('error', 'wrong');
  end if;
  token := gen_random_uuid()::text;
  update edit_otps set token_hash = otp_hash(p_phone, token), token_expires = now() + interval '60 minutes' where id = o.id;
  return jsonb_build_object('token', token);
end $$;
revoke all on function public.verify_edit_otp(text, text) from public;
grant execute on function public.verify_edit_otp(text, text) to anon, authenticated;

create or replace function public.edit_token_ok(p_phone text, p_token text) returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(p_token, '') <> '' and exists (
    select 1 from edit_otps
    where phone = p_phone and token_hash = otp_hash(p_phone, p_token) and token_expires > now())
$$;
revoke all on function public.edit_token_ok(text, text) from public, anon, authenticated;

-- The old two-argument version worked with only the number and chapter: remove it.
drop function if exists public.find_response(text, text);

create or replace function public.find_response(p_phone text, p_chapter text, p_token text) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  client_ip text := coalesce(split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', ''), ',', 1), '');
  result jsonb;
begin
  if now() >= timestamptz '2026-12-27 00:00:00+05:30' then raise exception 'edit_closed'; end if;
  if not edit_token_ok(p_phone, p_token) then raise exception 'otp_required'; end if;
  delete from lookup_hits where at < now() - interval '1 day';
  if (select count(*) from lookup_hits where phone = p_phone) >= 5
     or (select count(*) from lookup_hits where ip = client_ip and at > now() - interval '10 minutes') >= 30 then
    raise exception 'rate_limited';
  end if;
  select jsonb_build_object(
           'code', r.code, 'full_name', r.full_name, 'phone', r.phone, 'chapter_id', r.chapter_id, 'company', r.company,
           'email', r.email, 'address', a.address, 'area', a.area, 'photo', r.photo, 'thumb', r.thumb, 'attending', r.attending,
           'adults', r.adults, 'kids', r.kids, 'jain', r.jain, 'special', r.special, 'details', r.details)
    into result
    from registrations r left join registration_private a on a.reg_id = r.id
    where r.phone = p_phone and r.chapter_id = p_chapter and r.source = 'online';
  if result is null then
    insert into lookup_hits (ip, phone) values (client_ip, p_phone);
  end if;
  return result;
end $$;
revoke all on function public.find_response(text, text, text) from public;
grant execute on function public.find_response(text, text, text) to anon, authenticated;

-- Same as in 0012, plus the OTP token check (p->>'edit_token').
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
  if not edit_token_ok(p->>'phone', p->>'edit_token') then raise exception 'otp_required'; end if;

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

  if trim(coalesce(p->>'address', '') || coalesce(p->>'area', '')) <> '' then
    insert into registration_private as old (reg_id, address, area)
    values (r.id, left(trim(coalesce(p->>'address', '')), 300), left(trim(coalesce(p->>'area', '')), 80))
    on conflict (reg_id) do update set  -- an empty value never wipes what is saved
      address = coalesce(nullif(excluded.address, ''), old.address),
      area = coalesce(nullif(excluded.area, ''), old.area);
  end if;
  return jsonb_build_object('id', r.id, 'code', r.code, 'created_at', r.created_at, 'photo_rev', rev);
end $$;
revoke all on function public.update_response(jsonb) from public;
grant execute on function public.update_response(jsonb) to anon, authenticated;
