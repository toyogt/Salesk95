-- Run once in the Supabase SQL editor before enabling attendance photo uploads.
-- The bucket is public because the current attendance UI stores durable public URLs.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'attendance_photos',
  'attendance_photos',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "attendance users upload own photos" on storage.objects;
create policy "attendance users upload own photos"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'attendance_photos'
  and (storage.foldername(name))[1] = auth.uid()::text
);

drop policy if exists "attendance users read own photos" on storage.objects;
create policy "attendance users read own photos"
on storage.objects for select
to authenticated
using (
  bucket_id = 'attendance_photos'
  and (storage.foldername(name))[1] = auth.uid()::text
);
