-- "Select Area" below the home address. Kept with the address, so only super admins can read it.
-- Run this before publishing the new site. The functions are those of 0009 and 0010 with the area added.

alter table public.registration_private add column if not exists area text not null default '';
alter table public.registration_private alter column address set default '';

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
  if trim(coalesce(p->>'address', '') || coalesce(p->>'area', '')) <> '' then
    insert into registration_private (reg_id, address, area)
    values (new_id, left(trim(coalesce(p->>'address', '')), 300), left(trim(coalesce(p->>'area', '')), 80));
  end if;
  return jsonb_build_object('id', new_id, 'code', new_code, 'created_at', new_ts);
end $$;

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

  if trim(coalesce(p->>'address', '') || coalesce(p->>'area', '')) <> '' then
    insert into registration_private as old (reg_id, address, area)
    values (r.id, left(trim(coalesce(p->>'address', '')), 300), left(trim(coalesce(p->>'area', '')), 80))
    on conflict (reg_id) do update set  -- an empty value never wipes what is saved
      address = coalesce(nullif(excluded.address, ''), old.address),
      area = coalesce(nullif(excluded.area, ''), old.area);
  end if;
  return jsonb_build_object('id', r.id, 'code', r.code, 'created_at', r.created_at, 'photo_rev', rev);
end $$;
