begin;
create function public.presence_is_visible(owner_id uuid) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((select preferences->'privacy'->>'onlineVisibility' from public.profiles where id=owner_id),'everyone')='everyone' or
 (coalesce((select preferences->'privacy'->>'onlineVisibility' from public.profiles where id=owner_id),'everyone')='friends' and exists(select 1 from public.friendships f where f.accepted and f.first_id=least(owner_id,auth.uid()) and f.second_id=greatest(owner_id,auth.uid())));
$$;
revoke all on function public.presence_is_visible(uuid) from public,anon,authenticated;
grant execute on function public.presence_is_visible(uuid) to authenticated;
create or replace function public.find_people(term text)
returns table(handle text,display_name text,photo text,online boolean,relationship text) language sql stable security definer set search_path='' as $$
 select p.handle,p.display_name,p.photo,coalesce(p.seen_at>now()-interval '75 seconds' and public.presence_is_visible(p.id),false),
 case when f.accepted then 'friend' when f.requester=auth.uid() then 'sent' when f.requester=p.id then 'received' else 'none' end
 from public.profiles p left join public.friendships f on f.first_id=least(p.id,auth.uid()) and f.second_id=greatest(p.id,auth.uid())
 where auth.uid() is not null and p.id<>auth.uid() and char_length(trim(term)) between 2 and 61
 and (p.handle=ltrim(lower(trim(term)),'@') or (left(trim(term),1)<>'@' and strpos(lower(coalesce(p.display_name,'')),lower(trim(term)))>0))
 order by (p.handle=ltrim(lower(trim(term)),'@')) desc,p.display_name nulls last,p.handle limit 20;
$$;
create or replace function public.social_contacts()
returns table(handle text,display_name text,photo text,online boolean,relationship text,category text) language sql stable security definer set search_path='' as $$
 select p.handle,p.display_name,p.photo,coalesce(p.seen_at>now()-interval '75 seconds' and public.presence_is_visible(p.id),false),
 case when f.accepted then 'friend' when f.requester=auth.uid() then 'sent' else 'received' end,
 case when f.first_id=auth.uid() then f.first_category else f.second_category end
 from public.friendships f join public.profiles p on p.id=case when f.first_id=auth.uid() then f.second_id else f.first_id end
 where auth.uid() in (f.first_id,f.second_id) order by p.display_name nulls last,p.handle;
$$;
create or replace function public.direct_people() returns table(room_id uuid,handle text,display_name text,photo text,online boolean)
language sql stable security definer set search_path='' as $$
 select c.id,p.handle,p.display_name,p.photo,coalesce(p.seen_at>now()-interval '75 seconds' and public.presence_is_visible(p.id),false)
 from public.conversations c join public.profiles p on p.id=case when c.direct_first=auth.uid() then c.direct_second else c.direct_first end
 where auth.uid() in (c.direct_first,c.direct_second) and public.is_member(c.id);
$$;
commit;
drop function public.hub_people(uuid);
create function public.hub_people(room uuid)
returns table(handle text,display_name text,photo text,online boolean,x real,y real,emote text,pose text,location text)
language sql stable security definer set search_path='' as $$
 select p.handle,p.display_name,p.photo,coalesce(p.seen_at>now()-interval '75 seconds' and public.presence_is_visible(p.id),false),h.x,h.y,
 case when h.updated_at>now()-interval '8 seconds' then h.emote end,coalesce(h.pose,'walk'),coalesce(h.location,'apartment')
 from public.members m join public.profiles p on p.id=m.user_id left join public.hub_positions h on h.user_id=m.user_id and h.room_id=m.conversation_id
 where m.conversation_id=room and public.is_member(room) and exists(select 1 from public.conversations where id=room and hub_kind='lounge') order by p.id;
$$;
revoke execute on function public.hub_people(uuid) from public,anon,authenticated;
grant execute on function public.hub_people(uuid) to authenticated;
