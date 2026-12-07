-- Super admin can correct or delete a registration.

-- 1) Mark edited rows so gate phones re-download only those. WhatsApp status changes do not count.
alter table public.registrations add column if not exists updated_at timestamptz;
create or replace function public.touch_updated_at() returns trigger language plpgsql
as $$ begin new.updated_at := now(); return new; end $$;
drop trigger if exists registrations_touch on public.registrations;
create trigger registrations_touch
  before update of full_name, phone, chapter_id, company, attending, adults, kids, jain, special
  on public.registrations for each row execute function public.touch_updated_at();

-- 2) Delete. Entry records are kept, and the link to registrations is removed on purpose:
--    a gate phone may upload a scan after the registration was deleted, and that must not block its sync.
alter table public.entries drop constraint if exists entries_reg_id_fkey;
grant delete on public.registrations to authenticated;
drop policy if exists reg_delete_super on public.registrations;
create policy reg_delete_super on public.registrations for delete to authenticated using (public.is_super());
