-- High-quality member photos (1600px) for the committee to download.
-- Private bucket: the public can only add the photo of a registration made in the last hour, once.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 2097152, '{image/jpeg}')
on conflict (id) do nothing;

create or replace function public.photo_upload_allowed(object_name text) returns boolean
language sql stable security definer set search_path = public
as $$ select exists (select 1 from registrations where id::text || '.jpg' = object_name and created_at > now() - interval '1 hour') $$;
revoke all on function public.photo_upload_allowed(text) from public;
grant execute on function public.photo_upload_allowed(text) to anon, authenticated;

drop policy if exists photos_insert on storage.objects;
create policy photos_insert on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'photos' and public.photo_upload_allowed(name));
drop policy if exists photos_super_read on storage.objects;
create policy photos_super_read on storage.objects for select to authenticated
  using (bucket_id = 'photos' and public.is_super());
drop policy if exists photos_super_delete on storage.objects;
create policy photos_super_delete on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and public.is_super());
