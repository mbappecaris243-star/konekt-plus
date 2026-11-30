begin;

create table if not exists public.story_likes(
  story_id uuid not null references public.stories(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(story_id,user_id)
);
alter table public.stories add column if not exists story_style text not null default 'midnight';
alter table public.stories drop constraint if exists stories_story_style_check;
alter table public.stories add constraint stories_story_style_check check(story_style in ('midnight','sunset','lagoon','rose','paper'));
create index if not exists story_likes_user_created on public.story_likes(user_id,created_at desc);
alter table public.story_likes enable row level security;
revoke all on public.story_likes from public,anon;
grant select on public.story_likes to authenticated;
drop policy if exists story_like_read_own_or_owner on public.story_likes;
create policy story_like_read_own_or_owner on public.story_likes for select to authenticated using(
  user_id=(select auth.uid()) or exists(select 1 from public.stories s where s.id=story_id and s.user_id=(select auth.uid()))
);
grant select on public.story_views to authenticated;
drop policy if exists story_view_read_owner_or_self on public.story_views;
create policy story_view_read_owner_or_self on public.story_views for select to authenticated using(
  viewer_id=(select auth.uid()) or exists(select 1 from public.stories s where s.id=story_id and s.user_id=(select auth.uid()))
);

create or replace function public.story_interaction_state(target_stories uuid[])
returns table(story_id uuid,viewed_by_me boolean,liked_by_me boolean)
language sql stable security definer set search_path='' as $$
  select s.id,
    exists(select 1 from public.story_views v where v.story_id=s.id and v.viewer_id=auth.uid()),
    exists(select 1 from public.story_likes l where l.story_id=s.id and l.user_id=auth.uid())
  from public.stories s
  where s.id=any(coalesce(target_stories,'{}'::uuid[])) and s.expires_at>now()
    and (s.user_id=auth.uid() or public.can_view_story(s.user_id));
$$;
revoke all on function public.story_interaction_state(uuid[]) from public,anon,authenticated;
grant execute on function public.story_interaction_state(uuid[]) to authenticated;

create or replace function public.toggle_story_like(target_story uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare owner_id uuid; liked boolean;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select s.user_id into owner_id from public.stories s where s.id=target_story and s.expires_at>now();
  if owner_id is null or owner_id=auth.uid() or not public.can_view_story(owner_id) then raise exception 'story_unavailable'; end if;
  if exists(select 1 from public.story_likes l where l.story_id=target_story and l.user_id=auth.uid()) then
    delete from public.story_likes where story_id=target_story and user_id=auth.uid();
    liked:=false;
  else
    insert into public.story_likes(story_id,user_id) values(target_story,auth.uid()) on conflict do nothing;
    liked:=true;
  end if;
  return liked;
end
$$;
revoke all on function public.toggle_story_like(uuid) from public,anon,authenticated;
grant execute on function public.toggle_story_like(uuid) to authenticated;

create or replace function public.story_activity(target_story uuid)
returns table(activity text,user_id uuid,display_name text,handle text,photo text,occurred_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
declare owner_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select s.user_id into owner_id from public.stories s where s.id=target_story and s.expires_at>now();
  if owner_id is null or owner_id<>auth.uid() then raise exception 'story_unavailable'; end if;
  return query
    select 'view'::text,v.viewer_id,p.display_name,p.handle,p.photo,v.viewed_at
      from public.story_views v join public.profiles p on p.id=v.viewer_id where v.story_id=target_story
    union all
    select 'like'::text,l.user_id,p.display_name,p.handle,p.photo,l.created_at
      from public.story_likes l join public.profiles p on p.id=l.user_id where l.story_id=target_story
    order by 6 desc;
end
$$;
revoke all on function public.story_activity(uuid) from public,anon,authenticated;
grant execute on function public.story_activity(uuid) to authenticated;

do $$ begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime')
     and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='story_likes') then
    execute 'alter publication supabase_realtime add table public.story_likes';
  end if;
  if exists(select 1 from pg_publication where pubname='supabase_realtime')
     and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='story_views') then
    execute 'alter publication supabase_realtime add table public.story_views';
  end if;
end $$;

drop function if exists public.friend_stories();
create function public.friend_stories() returns table(id uuid,user_id uuid,body text,media_type text,media_data text,media_path text,story_style text,created_at timestamptz,display_name text,handle text,photo text)
language sql stable security definer set search_path='' as $$
  select s.id,s.user_id,s.body,s.media_type,s.media_data,s.media_path,s.story_style,s.created_at,p.display_name,p.handle,p.photo
  from public.stories s join public.profiles p on p.id=s.user_id
  where s.expires_at>now() and (s.user_id=auth.uid() or public.can_view_story(s.user_id))
  order by s.created_at desc;
$$;
revoke all on function public.friend_stories() from public,anon,authenticated;
grant execute on function public.friend_stories() to authenticated;

commit;
