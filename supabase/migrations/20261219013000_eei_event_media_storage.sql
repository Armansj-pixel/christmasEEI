-- Private event media bucket and event-scoped access.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'eei-event-media',
  'eei-event-media',
  false,
  52428800,
  array['video/mp4','video/webm','video/quicktime','audio/mpeg','audio/mp4','audio/wav','audio/ogg','audio/webm','image/jpeg','image/png','application/pdf']
)
on conflict (id) do nothing;

alter table public.eei_event_media_items
  add column if not exists storage_path text;

alter table public.eei_event_media_items
  drop constraint if exists eei_event_media_items_source_type_check;

alter table public.eei_event_media_items
  add constraint eei_event_media_items_source_type_check
  check (source_type in ('local_indexeddb','supabase_storage','https_url','youtube','vimeo'));

drop policy if exists "eei_media_storage_read" on storage.objects;
create policy "eei_media_storage_read" on storage.objects
for select to authenticated
using (
  bucket_id = 'eei-event-media'
  and private.eei_is_event_member(((storage.foldername(name))[1])::uuid)
);

drop policy if exists "eei_media_storage_insert" on storage.objects;
create policy "eei_media_storage_insert" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'eei-event-media'
  and private.eei_has_event_role(((storage.foldername(name))[1])::uuid, array['owner','admin','producer','operator'])
);

drop policy if exists "eei_media_storage_update" on storage.objects;
create policy "eei_media_storage_update" on storage.objects
for update to authenticated
using (
  bucket_id = 'eei-event-media'
  and private.eei_has_event_role(((storage.foldername(name))[1])::uuid, array['owner','admin','producer','operator'])
)
with check (
  bucket_id = 'eei-event-media'
  and private.eei_has_event_role(((storage.foldername(name))[1])::uuid, array['owner','admin','producer','operator'])
);

drop policy if exists "eei_media_storage_delete" on storage.objects;
create policy "eei_media_storage_delete" on storage.objects
for delete to authenticated
using (
  bucket_id = 'eei-event-media'
  and private.eei_has_event_role(((storage.foldername(name))[1])::uuid, array['owner','admin','producer','operator'])
);
