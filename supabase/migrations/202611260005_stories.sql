begin;
create table public.stories(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  body text check(body is null or char_length(body)<=500),
  media_type text not null check(media_type in ('text','image','video')),
  media_data text check(media_data is null or length(media_data)<=240000),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now()+interval '24 hours'),
  check((media_type='text' and media_data is null) or (media_type in ('image','video') and media_data like 'data:%;base64,%')),
  check(nullif(trim(coalesce(body,'')),'') is not null or media_data is not null)
);
create index stories_expiry on public.stories(expires_at desc);
alter table public.stories enable row level security;
revoke all on public.stories from public,anon;
grant select,insert,delete on public.stories to authenticated;
create policy story_read_friends on public.stories for select to authenticated using(
 user_id=(select auth.uid()) or exists(select 1 from public.friendships f where f.accepted and f.first_id=least(user_id,(select auth.uid())) and f.second_id=greatest(user_id,(select auth.uid())))
);
create policy story_add_self on public.stories for insert to authenticated with check(user_id=(select auth.uid()) and expires_at<=now()+interval '24 hours 1 minute' and expires_at>now());
create policy story_remove_self on public.stories for delete to authenticated using(user_id=(select auth.uid()));
create function public.friend_stories() returns table(id uuid,user_id uuid,body text,media_type text,media_data text,created_at timestamptz,display_name text,handle text,photo text)
language sql stable security definer set search_path='' as $$
 select s.id,s.user_id,s.body,s.media_type,s.media_data,s.created_at,p.display_name,p.handle,p.photo
 from public.stories s join public.profiles p on p.id=s.user_id
 where s.expires_at>now() and (s.user_id=auth.uid() or exists(select 1 from public.friendships f where f.accepted and f.first_id=least(s.user_id,auth.uid()) and f.second_id=greatest(s.user_id,auth.uid())))
 order by s.created_at desc;
$$;
revoke all on function public.friend_stories() from public,anon,authenticated;
grant execute on function public.friend_stories() to authenticated;
commit;

create or replace function public.can_view_story(owner_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select owner_id=auth.uid() or exists(select 1 from public.friendships f where f.accepted and f.first_id=least(owner_id,auth.uid()) and f.second_id=greatest(owner_id,auth.uid()));
$$;
revoke all on function public.can_view_story(uuid) from public,anon,authenticated;
grant execute on function public.can_view_story(uuid) to authenticated;
drop policy story_read_friends on public.stories;
create policy story_read_friends on public.stories for select to authenticated using(public.can_view_story(user_id));
do $$ begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='stories') then
  execute 'alter publication supabase_realtime add table public.stories';
 end if;
end $$;

