-- The same name in the same chapter may not register again with another number.
-- Only the last 4 digits of the earlier number are ever shown.

-- "  Ravi   PATEL " and "ravi patel" are the same person.
create or replace function public.person_key(p_name text) returns text
language sql immutable
as $$ select lower(trim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'))) $$;

-- Early check from the first page. Shares the limit of phone_registered (60 per 10 minutes per IP);
-- over the limit it says nothing, and the check on submit below still applies.
create or replace function public.person_registered(p_name text, p_chapter text) returns text
language plpgsql volatile security definer set search_path = public
as $$
declare
  client_ip text := coalesce(split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', ''), ',', 1), '');
  result text;
begin
  delete from check_hits where at < now() - interval '1 hour';
  if (select count(*) from check_hits where ip = client_ip and at > now() - interval '10 minutes') >= 60 then
    return null;
  end if;
  insert into check_hits (ip) values (client_ip);
  select right(phone, 4) into result from registrations
    where source = 'online' and chapter_id = p_chapter and person_key(full_name) = person_key(p_name)
    order by created_at limit 1;
  return result;
end $$;
revoke all on function public.person_registered(text, text) from public;
grant execute on function public.person_registered(text, text) to anon, authenticated;

-- The check that really holds: runs for every new online registration. Walk-ins and edits are not affected.
create or replace function public.block_same_person() returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  other text;
begin
  select right(phone, 4) into other from registrations
    where source = 'online' and chapter_id = new.chapter_id and person_key(full_name) = person_key(new.full_name)
      and phone <> new.phone  -- the same number is already refused as duplicate_phone
    order by created_at limit 1;
  if other is not null then
    raise exception 'duplicate_person %', other;
  end if;
  return new;
end $$;
drop trigger if exists registrations_same_person on public.registrations;
create trigger registrations_same_person
  before insert on public.registrations
  for each row when (new.source = 'online') execute function public.block_same_person();
