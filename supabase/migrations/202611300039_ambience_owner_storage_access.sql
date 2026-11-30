begin;

-- Sign private audio URLs only when the signed-in user owns the playlist row
-- that references this exact object path. This also supports legacy paths that
-- do not use the user's UUID as their first folder segment.
grant select on public.ambience_tracks to authenticated;
grant select on storage.objects to authenticated;

drop policy if exists ambience_storage_owner_read on storage.objects;
create policy ambience_storage_owner_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'ambience-tracks'
    and exists (
      select 1
      from public.ambience_tracks t
      where t.storage_path = storage.objects.name
        and t.user_id = (select auth.uid())
    )
  );

commit;
