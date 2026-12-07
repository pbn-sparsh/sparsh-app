-- Record where and by whom each entry was made, and who is on each gate phone.
-- Run BEFORE deploying the app version that sends these columns.
alter table public.entries add column if not exists gate_name text, add column if not exists by_name text;
alter table public.devices add column if not exists user_name text;
