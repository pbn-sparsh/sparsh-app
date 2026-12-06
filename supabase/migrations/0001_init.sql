-- Sparsh 2027 schema. Run once in the Supabase SQL editor.
-- Staff users: create them in Authentication > Users, then add a row to `staff` (see bottom).

create extension if not exists pgcrypto;

create table public.events (
  id text primary key,
  name text not null,
  starts_on date
);
insert into public.events values ('sparsh-2027', 'Sparsh 2027', '2027-01-03');

create table public.staff (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('super', 'gate'))
);

create table public.registrations (
  id uuid primary key default gen_random_uuid(),
  event_id text not null default 'sparsh-2027' references public.events(id),
  code text not null unique,
  source text not null default 'online' check (source in ('online', 'walkin')),
  full_name text not null,
  phone text not null,
  chapter_id text not null,
  company text,
  email text,
  photo text,   -- 800px JPEG data URL
  thumb text,   -- 160px JPEG data URL (shown at the gate)
  attending boolean not null,
  adults int not null default 0 check (adults between 0 and 20),
  kids int not null default 0 check (kids between 0 and 20),
  jain int not null default 0 check (jain >= 0 and jain <= adults + kids),
  special text,
  wa_status text,          -- filled by the WhatsApp step later
  created_at timestamptz not null default now()
);
-- One online registration per phone. Walk-ins may repeat (flagged on the dashboard).
create unique index registrations_phone_online on public.registrations (event_id, phone) where source = 'online';
create index registrations_chapter on public.registrations (chapter_id);

create table public.entries (
  id uuid primary key,               -- generated on the gate phone, makes retries safe
  reg_id uuid not null references public.registrations(id),
  code text not null,
  adults_in int not null check (adults_in >= 0),
  kids_in int not null check (kids_in >= 0),
  device_id text not null,
  device_seq int not null,
  scanned_at timestamptz not null,   -- device clock
  received_at timestamptz not null default now(), -- server clock
  override boolean not null default false
);
create index entries_reg on public.entries (reg_id);
create index entries_time on public.entries (received_at);

create table public.devices (
  id text primary key,
  name text not null,
  seq int not null default 0,
  pending int not null default 0,
  last_seen timestamptz not null default now()
);

create table public.suggestions (
  id uuid primary key default gen_random_uuid(),
  name text check (char_length(name) <= 80),
  text text not null check (char_length(text) between 1 and 800),
  created_at timestamptz not null default now()
);

-- helpers ---------------------------------------------------------------
create function public.is_staff() returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from staff where user_id = auth.uid()) $$;
create function public.is_super() returns boolean language sql stable security definer set search_path = public
as $$ select exists (select 1 from staff where user_id = auth.uid() and role = 'super') $$;

-- guest form: server validates and creates the pass code ---------------------
create function public.submit_registration(p jsonb) returns jsonb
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
begin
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
revoke all on function public.submit_registration(jsonb) from public;
grant execute on function public.submit_registration(jsonb) to anon, authenticated;

-- row level security ---------------------------------------------------------
alter table public.events enable row level security;
alter table public.staff enable row level security;
alter table public.registrations enable row level security;
alter table public.entries enable row level security;
alter table public.devices enable row level security;
alter table public.suggestions enable row level security;

create policy staff_self on public.staff for select to authenticated using (user_id = auth.uid());
create policy events_read on public.events for select using (true);

-- Public can only submit through submit_registration() and add suggestions. They cannot read anything.
create policy suggestions_insert on public.suggestions for insert to anon, authenticated with check (true);
create policy suggestions_read on public.suggestions for select to authenticated using (is_super());

create policy reg_read on public.registrations for select to authenticated using (is_staff());
create policy reg_walkin_insert on public.registrations for insert to authenticated
  with check (is_staff() and source = 'walkin');
create policy reg_update_super on public.registrations for update to authenticated using (is_super()) with check (is_super());

create policy entries_read on public.entries for select to authenticated using (is_staff());
create policy entries_insert on public.entries for insert to authenticated with check (is_staff());

create policy devices_read on public.devices for select to authenticated using (is_staff());
create policy devices_write on public.devices for insert to authenticated with check (is_staff());
create policy devices_update on public.devices for update to authenticated using (is_staff()) with check (is_staff());

-- API access (least privilege) ------------------------------------------------
-- Needed because the project is created with "Grant API access to new tables automatically" OFF.
-- Row level security above still decides which rows each role can touch.
grant usage on schema public to anon, authenticated;
grant select on public.events to anon, authenticated;
grant select on public.staff to authenticated;
grant insert on public.suggestions to anon, authenticated;
grant select on public.suggestions to authenticated;
grant select, insert, update on public.registrations to authenticated;
grant select, insert on public.entries to authenticated;
grant select, insert, update on public.devices to authenticated;
-- Guests have no table access at all; they only call submit_registration() (granted above).
-- The Edge Function (send-whatsapp) runs as service_role, which also needs explicit grants in this setup.
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- To create staff: add the user under Authentication > Users, then run:
--   insert into staff (user_id, role) select id, 'super' from auth.users where email = 'you@example.com';
--   insert into staff (user_id, role) select id, 'gate'  from auth.users where email = 'gate1@example.com';
