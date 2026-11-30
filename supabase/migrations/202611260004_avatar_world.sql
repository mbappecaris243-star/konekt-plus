begin;
alter table public.profiles drop constraint profiles_preferences_check;
alter table public.profiles add constraint profiles_preferences_check check(octet_length(preferences::text)<=570000);

drop function public.hub_people(uuid);
create function public.hub_people(room uuid)
returns table(handle text,display_name text,online boolean,x real,y real,emote text,avatar jsonb)
language sql stable security definer set search_path='' as $$
 select p.handle,p.display_name,coalesce(p.seen_at>now()-interval '75 seconds',false),h.x,h.y,
 case when h.updated_at>now()-interval '8 seconds' then h.emote end,
 case when jsonb_typeof(p.preferences->'avatar')='object' then p.preferences->'avatar' else null end
 from public.members m join public.profiles p on p.id=m.user_id
 left join public.hub_positions h on h.user_id=m.user_id and h.room_id=m.conversation_id
 where m.conversation_id=room and public.is_member(room)
 and exists(select 1 from public.conversations where id=room and hub_kind='lounge')
 order by p.id;
$$;
revoke execute on function public.hub_people(uuid) from public,anon,authenticated;
grant execute on function public.hub_people(uuid) to authenticated;
commit;

