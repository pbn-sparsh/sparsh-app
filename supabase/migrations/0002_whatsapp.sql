-- WhatsApp delivery tracking + public bucket for the QR pass PDFs.
alter table public.registrations
  add column if not exists wa_message_id text,
  add column if not exists wa_error text,
  add column if not exists wa_attempts int not null default 0,
  add column if not exists wa_updated_at timestamptz,
  add column if not exists pass_url text;

-- wa_status values: null (not tried), 'sending', 'sent', 'failed', 'skipped'.

-- Passes contain a name, chapter and QR, so file names are unguessable (random token) and the bucket is public-read only.
insert into storage.buckets (id, name, public) values ('passes', 'passes', true) on conflict (id) do nothing;
-- No policies on storage.objects for 'passes': only the Edge Function (service role) can write.
