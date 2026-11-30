begin;
alter table public.hub_positions add column location text not null default 'apartment' check(location in ('apartment','garden'));
create function public.set_hub_location(room uuid,place text) returns void language plpgsql security definer set search_path='' as $$
declare px real; py real;
begin
 if place not in ('apartment','garden') or not public.is_member(room) or not exists(select 1 from public.conversations where id=room and hub_kind='lounge') then raise exception 'not_a_member'; end if;
 select x,y into px,py from public.hub_positions where room_id=room and user_id=auth.uid();
 insert into public.hub_positions(room_id,user_id,x,y,location) values(room,auth.uid(),coalesce(px,49),coalesce(py,54),place)
 on conflict(room_id,user_id) do update set location=excluded.location,updated_at=now();
end; $$;
drop function public.hub_people(uuid);
create function public.hub_people(room uuid)
returns table(handle text,display_name text,photo text,online boolean,x real,y real,emote text,pose text,location text)
language sql stable security definer set search_path='' as $$
 select p.handle,p.display_name,p.photo,coalesce(p.seen_at>now()-interval '75 seconds',false),h.x,h.y,
 case when h.updated_at>now()-interval '8 seconds' then h.emote end,coalesce(h.pose,'walk'),coalesce(h.location,'apartment')
 from public.members m join public.profiles p on p.id=m.user_id
 left join public.hub_positions h on h.user_id=m.user_id and h.room_id=m.conversation_id
 where m.conversation_id=room and public.is_member(room) and exists(select 1 from public.conversations where id=room and hub_kind='lounge') order by p.id;
$$;
create or replace function public.set_username(username text) returns text language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); normalized text:=lower(trim(username));
begin
 if actor is null then raise exception 'not_signed_in'; end if;
 if normalized !~ '^[a-z0-9_]{3,24}$' then raise exception 'invalid_username'; end if;
 update public.profiles set handle=normalized where id=actor;
 return normalized;
exception when unique_violation then raise exception 'username_taken';
end; $$;
create or replace function public.can_view_story(owner_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select owner_id=auth.uid() or coalesce((select preferences->'privacy'->>'storyAudience' from public.profiles where id=owner_id),'friends')='everyone' or
 (coalesce((select preferences->'privacy'->>'storyAudience' from public.profiles where id=owner_id),'friends')='friends' and exists(select 1 from public.friendships f where f.accepted and f.first_id=least(owner_id,auth.uid()) and f.second_id=greatest(owner_id,auth.uid())));
$$;
revoke execute on function public.set_hub_location(uuid,text),public.hub_people(uuid),public.set_username(text),public.can_view_story(uuid) from public,anon,authenticated;
grant execute on function public.set_hub_location(uuid,text),public.hub_people(uuid),public.set_username(text),public.can_view_story(uuid) to authenticated;
commit;
