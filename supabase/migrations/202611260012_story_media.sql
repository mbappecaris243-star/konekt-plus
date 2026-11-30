begin;
alter table public.stories add column media_path text check(media_path is null or length(media_path)<=300);
alter table public.stories drop constraint stories_check;
alter table public.stories add constraint stories_media_location_check check(
 (media_type='text' and media_data is null and media_path is null) or
 (media_type in ('image','video') and ((media_data is not null and media_path is null) or (media_data is null and media_path is not null))));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('story-files','story-files',false,26214400,array['image/jpeg','image/png','image/webp','video/mp4','video/webm'])
 on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create policy story_media_upload on storage.objects for insert to authenticated with check(bucket_id='story-files' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy story_media_view on storage.objects for select to authenticated using(bucket_id='story-files' and exists(select 1 from public.stories s where s.media_path=storage.objects.name and public.can_view_story(s.user_id)));
create policy story_media_delete on storage.objects for delete to authenticated using(bucket_id='story-files' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop function public.friend_stories();
create function public.friend_stories() returns table(id uuid,user_id uuid,body text,media_type text,media_data text,media_path text,created_at timestamptz,display_name text,handle text,photo text)
language sql stable security definer set search_path='' as $$
 select s.id,s.user_id,s.body,s.media_type,s.media_data,s.media_path,s.created_at,p.display_name,p.handle,p.photo
 from public.stories s join public.profiles p on p.id=s.user_id
 where s.expires_at>now() and public.can_view_story(s.user_id) order by s.created_at desc;
$$;
revoke all on function public.friend_stories() from public,anon,authenticated;
grant execute on function public.friend_stories() to authenticated;
commit;
