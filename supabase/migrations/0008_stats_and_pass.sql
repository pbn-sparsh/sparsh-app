-- Public numbers on the form, and "get my entry pass" for people who already registered.

-- Only two totals ever leave the database.
create or replace function public.event_stats() returns jsonb
language sql stable security definer set search_path = public
as $$
  select jsonb_build_object('people', coalesce(sum(adults + kids), 0), 'families', count(*))
  from registrations where attending
$$;
revoke all on function public.event_stats() from public;
grant execute on function public.event_stats() to anon, authenticated;

create or replace function public.pass_json(r public.registrations) returns jsonb
language sql stable set search_path = public
as $$
  select jsonb_build_object('code', r.code, 'full_name', r.full_name, 'chapter_id', r.chapter_id,
                            'adults', r.adults, 'kids', r.kids, 'photo', r.photo)
$$;
revoke all on function public.pass_json(public.registrations) from public, anon, authenticated;

-- The pass code is long and random, so whoever has it already has the pass.
create or replace function public.pass_by_code(p_code text) returns jsonb
language sql stable security definer set search_path = public
as $$ select pass_json(r) from registrations r where r.code = p_code and r.attending $$;
revoke all on function public.pass_by_code(text) from public;
grant execute on function public.pass_by_code(text) to anon, authenticated;

-- Find a pass by number AND chapter, with limits so the chapter cannot be guessed quickly:
-- 5 tries per number per day, 30 per IP per 10 minutes.
create table if not exists public.lookup_hits (id bigserial primary key, ip text not null, phone text not null, at timestamptz not null default now());
create index if not exists lookup_hits_at on public.lookup_hits (at);
alter table public.lookup_hits enable row level security;  -- no policies: only the function below touches it

create or replace function public.find_pass(p_phone text, p_chapter text) returns jsonb
language plpgsql volatile security definer set search_path = public
as $$
declare
  client_ip text := coalesce(split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', ''), ',', 1), '');
  result jsonb;
begin
  delete from lookup_hits where at < now() - interval '1 day';
  if (select count(*) from lookup_hits where phone = p_phone) >= 5
     or (select count(*) from lookup_hits where ip = client_ip and at > now() - interval '10 minutes') >= 30 then
    raise exception 'rate_limited';
  end if;
  select pass_json(r) into result from registrations r
    where r.phone = p_phone and r.chapter_id = p_chapter and r.attending
    order by r.created_at desc limit 1;
  -- only wrong tries count, so a member can open their pass as often as they like
  if result is null then
    insert into lookup_hits (ip, phone) values (client_ip, p_phone);
  end if;
  return result;
end $$;
revoke all on function public.find_pass(text, text) from public;
grant execute on function public.find_pass(text, text) to anon, authenticated;
