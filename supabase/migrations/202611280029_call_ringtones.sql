begin;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values(
  'call-ringtones','call-ringtones',false,15728640,
  array['audio/mpeg','audio/mp3','audio/wav','audio/x-wav','audio/ogg','audio/aac','audio/mp4','audio/webm']::text[]
)
on conflict(id) do update set
  public=false,
  file_size_limit=excluded.file_size_limit,
  allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists call_ringtones_owner_read on storage.objects;
create policy call_ringtones_owner_read on storage.objects
  for select to authenticated
  using(bucket_id='call-ringtones' and (storage.foldername(name))[1]=(select auth.uid())::text);

drop policy if exists call_ringtones_owner_upload on storage.objects;
create policy call_ringtones_owner_upload on storage.objects
  for insert to authenticated
  with check(bucket_id='call-ringtones' and (storage.foldername(name))[1]=(select auth.uid())::text);

drop policy if exists call_ringtones_owner_update on storage.objects;
create policy call_ringtones_owner_update on storage.objects
  for update to authenticated
  using(bucket_id='call-ringtones' and (storage.foldername(name))[1]=(select auth.uid())::text)
  with check(bucket_id='call-ringtones' and (storage.foldername(name))[1]=(select auth.uid())::text);

drop policy if exists call_ringtones_owner_delete on storage.objects;
create policy call_ringtones_owner_delete on storage.objects
  for delete to authenticated
  using(bucket_id='call-ringtones' and (storage.foldername(name))[1]=(select auth.uid())::text);

commit;
