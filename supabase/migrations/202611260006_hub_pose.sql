begin;
alter table public.hub_positions add column pose text not null default 'walk' check(pose in ('walk','sit','sleep'));
create function public.update_hub_pose(room uuid,pose text) returns void language plpgsql security definer set search_path='' as $$
begin
 if pose not in ('walk','sit','sleep') or not public.is_member(room) or not exists(select 1 from public.conversations where id=room and hub_kind='lounge') then raise exception 'not_a_member'; end if;
 insert into public.hub_positions(room_id,user_id,x,y,pose) values(room,auth.uid(),49,54,pose)
 on conflict(room_id,user_id) do update set pose=excluded.pose,updated_at=now();
end; $$;
drop function public.hub_people(uuid);
create function public.hub_people(room uuid)
returns table(handle text,display_name text,photo text,online boolean,x real,y real,emote text,pose text)
language sql stable security definer set search_path='' as $$
 select p.handle,p.display_name,p.photo,coalesce(p.seen_at>now()-interval '75 seconds',false),h.x,h.y,
 case when h.updated_at>now()-interval '8 seconds' then h.emote end,coalesce(h.pose,'walk')
 from public.members m join public.profiles p on p.id=m.user_id
 left join public.hub_positions h on h.user_id=m.user_id and h.room_id=m.conversation_id
 where m.conversation_id=room and public.is_member(room)
 and exists(select 1 from public.conversations where id=room and hub_kind='lounge') order by p.id;
$$;
revoke execute on function public.update_hub_pose(uuid,text),public.hub_people(uuid) from public,anon,authenticated;
grant execute on function public.update_hub_pose(uuid,text),public.hub_people(uuid) to authenticated;
commit;
create or replace function public.update_hub_position(room uuid,px real,py real,reaction text default null)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_member(room) or not exists(select 1 from public.conversations where id=room and hub_kind='lounge') then raise exception 'not_a_member'; end if;
 insert into public.hub_positions(room_id,user_id,x,y,emote,pose) values(room,auth.uid(),px,py,reaction,'walk')
 on conflict(room_id,user_id) do update set x=excluded.x,y=excluded.y,emote=excluded.emote,pose='walk',updated_at=now();
end; $$;
