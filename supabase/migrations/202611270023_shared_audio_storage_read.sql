begin;

-- Private playlist metadata is visible only to its owner, except while the
-- track is actively being shared in a room the requesting user belongs to.
grant select on public.ambience_tracks to authenticated;
drop policy if exists ambience_tracks_read on public.ambience_tracks;
create policy ambience_tracks_read on public.ambience_tracks
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or exists (
      select 1
      from public.ambience_sessions s
      where s.track_id = ambience_tracks.id
        and public.is_member(s.conversation_id)
    )
  );

-- A signed URL is minted through storage.objects SELECT. Allow the owner and
-- authenticated members of a room where this exact track is the live session.
grant select on storage.objects to authenticated;
drop policy if exists ambience_storage_owner_read on storage.objects;
create policy ambience_storage_owner_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'ambience-tracks'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists ambience_storage_room_read on storage.objects;
create policy ambience_storage_room_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'ambience-tracks'
    and exists (
      select 1
      from public.ambience_tracks t
      join public.ambience_sessions s on s.track_id = t.id
      where t.storage_path = storage.objects.name
        and public.is_member(s.conversation_id)
    )
  );

commit;
