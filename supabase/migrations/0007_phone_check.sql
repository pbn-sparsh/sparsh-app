-- Lets the form say "already registered" as soon as the number is typed.
-- It answers only yes/no, and only 60 times per 10 minutes per IP so numbers cannot be tried in bulk.
-- submit_registration() still does its own check, which is the one that really protects the data.
create table if not exists public.check_hits (id bigserial primary key, ip text not null, at timestamptz not null default now());
create index if not exists check_hits_at on public.check_hits (at);
alter table public.check_hits enable row level security;  -- no policies: only the function below touches it

create or replace function public.phone_registered(p_phone text) returns boolean
language plpgsql volatile security definer set search_path = public
as $$
declare
  client_ip text := coalesce(split_part(coalesce(current_setting('request.headers', true)::json->>'x-forwarded-for', ''), ',', 1), '');
begin
  delete from check_hits where at < now() - interval '1 hour';
  -- over the limit: say nothing, the check on submit still applies
  if (select count(*) from check_hits where ip = client_ip and at > now() - interval '10 minutes') >= 60 then
    return false;
  end if;
  insert into check_hits (ip) values (client_ip);
  return exists (select 1 from registrations where phone = p_phone and source = 'online');
end $$;
revoke all on function public.phone_registered(text) from public;
grant execute on function public.phone_registered(text) to anon, authenticated;
