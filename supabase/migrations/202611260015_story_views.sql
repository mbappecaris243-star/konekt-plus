begin;

create table public.story_views(
  story_id uuid not null references public.stories(id) on delete cascade,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  viewed_at timestamptz not null default now(),
  primary key(story_id,viewer_id)
);
alter table public.story_views enable row level security;
revoke all on public.story_views from public,anon,authenticated;

create or replace function public.record_story_view(target_story uuid) returns bigint
language plpgsql security definer set search_path='' as $$
declare owner_id uuid; total bigint;
begin
 if auth.uid() is null then raise exception 'not_authenticated'; end if;
 select s.user_id into owner_id from public.stories s where s.id=target_story and s.expires_at>now();
 if owner_id is null or (owner_id<>auth.uid() and not public.can_view_story(owner_id)) then raise exception 'story_unavailable'; end if;
 if owner_id<>auth.uid() then
  insert into public.story_views(story_id,viewer_id) values(target_story,auth.uid()) on conflict(story_id,viewer_id) do nothing;
 end if;
 select count(*) into total from public.story_views v where v.story_id=target_story;
 return total;
end
$$;
revoke all on function public.record_story_view(uuid) from public,anon,authenticated;
grant execute on function public.record_story_view(uuid) to authenticated;

create or replace function public.story_view_counts() returns table(story_id uuid,views bigint)
language sql stable security definer set search_path='' as $$
 select s.id,count(v.viewer_id)::bigint
 from public.stories s left join public.story_views v on v.story_id=s.id
 where s.user_id=auth.uid() and s.expires_at>now()
 group by s.id;
$$;
revoke all on function public.story_view_counts() from public,anon,authenticated;
grant execute on function public.story_view_counts() to authenticated;

commit;
