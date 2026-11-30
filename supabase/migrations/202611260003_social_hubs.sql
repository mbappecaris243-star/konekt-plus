
begin;
alter table public.profiles add column photo text check(length(photo)<=110000);
alter table public.profiles add column preferences jsonb not null default '{}' check(octet_length(preferences::text)<=320000);
alter table public.profiles add column seen_at timestamptz;
alter table public.conversations add column hub_kind text check(hub_kind in ('work','lounge'));
create table public.friendships(
  first_id uuid references public.profiles on delete cascade,
  second_id uuid references public.profiles on delete cascade,
  requester uuid not null references public.profiles on delete cascade,
  accepted boolean not null default false,
  first_category text check(first_category in ('personal','work')),
  second_category text check(second_category in ('personal','work')),
  primary key(first_id,second_id),
  check(first_id<second_id and requester in (first_id,second_id))
);
alter table public.friendships enable row level security;
revoke all on public.friendships from public,anon,authenticated;
create table public.hub_positions(
  room_id uuid references public.conversations on delete cascade,
  user_id uuid references public.profiles on delete cascade,
  x real not null check(x between 5 and 95),
  y real not null check(y between 10 and 78),
  emote text check(emote in ('👋','💬','✨')),
  updated_at timestamptz not null default now(),
  primary key(room_id,user_id)
);
alter table public.hub_positions enable row level security;
revoke all on public.hub_positions from public,anon,authenticated;

drop function public.find_people(text);
create function public.find_people(term text)
returns table(handle text,display_name text,photo text,online boolean,relationship text)
language sql stable security definer set search_path='' as $$
 select p.handle,p.display_name,p.photo,coalesce(p.seen_at>now()-interval '75 seconds',false),
 case when f.accepted then 'friend' when f.requester=auth.uid() then 'sent' when f.requester=p.id then 'received' else 'none' end
 from public.profiles p left join public.friendships f
 on f.first_id=least(p.id,auth.uid()) and f.second_id=greatest(p.id,auth.uid())
 where auth.uid() is not null and p.id<>auth.uid() and char_length(trim(term)) between 2 and 61
 and (p.handle=ltrim(lower(trim(term)),'@') or (left(trim(term),1)<>'@' and strpos(lower(p.display_name),lower(trim(term)))>0))
 order by (p.handle=ltrim(lower(trim(term)),'@')) desc,p.display_name nulls last,p.handle limit 20;
$$;
create function public.social_contacts()
returns table(handle text,display_name text,photo text,online boolean,relationship text,category text)
language sql stable security definer set search_path='' as $$
 select p.handle,p.display_name,p.photo,coalesce(p.seen_at>now()-interval '75 seconds',false),
 case when f.accepted then 'friend' when f.requester=auth.uid() then 'sent' else 'received' end,
 case when f.first_id=auth.uid() then f.first_category else f.second_category end
 from public.friendships f join public.profiles p on p.id=case when f.first_id=auth.uid() then f.second_id else f.first_id end
 where auth.uid() in (f.first_id,f.second_id)
 order by p.display_name nulls last,p.handle;
$$;
create function public.friend_action(peer_handle text,action text,kind text default null)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); peer uuid; a uuid; b uuid;
begin
 select p.id into peer from public.profiles p where p.handle=ltrim(lower(trim(peer_handle)),'@') and p.id<>actor;
 if actor is null or peer is null then raise exception 'unknown_handle'; end if;
 a:=least(actor,peer); b:=greatest(actor,peer);
 if action='invite' then
  insert into public.friendships(first_id,second_id,requester) values(a,b,actor) on conflict do nothing;
 elsif action='accept' then
  update public.friendships set accepted=true where first_id=a and second_id=b and requester=peer and not accepted;
  if not found then raise exception 'invitation_unavailable'; end if;
 elsif action='classify' and kind in ('personal','work') then
  update public.friendships set first_category=case when actor=a then kind else first_category end,
    second_category=case when actor=b then kind else second_category end
    where first_id=a and second_id=b and accepted;
  if not found then raise exception 'friend_required'; end if;
 else raise exception 'invalid_action';
 end if;
end; $$;
create function public.update_appearance(picture text, settings jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'not_signed_in'; end if;
 if picture is not null and picture !~ '^data:image/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$' then raise exception 'invalid_photo'; end if;
 if jsonb_typeof(settings) is distinct from 'object' then raise exception 'invalid_settings'; end if;
 update public.profiles set photo=picture,preferences=settings where id=auth.uid();
end; $$;
create function public.touch_presence() returns void language sql security definer set search_path='' as $$
 update public.profiles set seen_at=now() where id=auth.uid() and (seen_at is null or seen_at<now()-interval '20 seconds');
$$;
create function public.create_hub(label text,mode text,handles text[])
returns uuid language plpgsql security definer set search_path='' as $$
declare room uuid;
begin
 if mode is null or mode not in ('work','lounge') then raise exception 'invalid_hub_mode'; end if;
 room:=public.open_conversation(label,case when mode='work' then 'work' else 'personal' end,handles);
 update public.conversations set hub_kind=mode where id=room;
 return room;
end; $$;
create function public.update_hub_position(room uuid,px real,py real,reaction text default null)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_member(room) or not exists(select 1 from public.conversations where id=room and hub_kind='lounge') then raise exception 'not_a_member'; end if;
 insert into public.hub_positions(room_id,user_id,x,y,emote) values(room,auth.uid(),px,py,reaction)
 on conflict(room_id,user_id) do update set x=excluded.x,y=excluded.y,emote=excluded.emote,updated_at=now();
end; $$;
create function public.hub_people(room uuid)
returns table(handle text,display_name text,photo text,online boolean,x real,y real,emote text)
language sql stable security definer set search_path='' as $$
 select p.handle,p.display_name,p.photo,coalesce(p.seen_at>now()-interval '75 seconds',false),h.x,h.y,
 case when h.updated_at>now()-interval '8 seconds' then h.emote end
 from public.members m join public.profiles p on p.id=m.user_id
 left join public.hub_positions h on h.user_id=m.user_id and h.room_id=m.conversation_id
 where m.conversation_id=room and public.is_member(room)
 and exists(select 1 from public.conversations where id=room and hub_kind='lounge')
 order by p.id;
$$;


drop function public.direct_people();
create function public.direct_people() returns table(room_id uuid,handle text,display_name text,photo text,online boolean)
language sql stable security definer set search_path='' as $$
 select c.id,p.handle,p.display_name,p.photo,coalesce(p.seen_at>now()-interval '75 seconds',false)
 from public.conversations c join public.profiles p on p.id=case when c.direct_first=auth.uid() then c.direct_second else c.direct_first end
 where auth.uid() in (c.direct_first,c.direct_second) and public.is_member(c.id);
$$;
revoke execute on function public.direct_people() from public,anon,authenticated;
grant execute on function public.direct_people() to authenticated;
create or replace function public.open_direct(peer_handle text,kind text) returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); peer uuid; room uuid; a uuid; b uuid;
begin
 if actor is null then raise exception 'not_signed_in'; end if;
 if kind is null or kind not in ('personal','work') then raise exception 'invalid_category'; end if;
 select id into peer from public.profiles where handle=ltrim(lower(trim(peer_handle)),'@') and id<>actor;
 if peer is null then raise exception 'unknown_handle'; end if;
 a:=least(actor,peer); b:=greatest(actor,peer);
 perform pg_advisory_xact_lock(hashtextextended(a::text||b::text,0));
 select id into room from public.conversations where direct_first=a and direct_second=b
 order by (category=kind) desc,created_at,id limit 1;
 if room is null then
  insert into public.conversations(title,category,direct_first,direct_second) values('Discussion',kind,a,b) returning id into room;
  insert into public.members values(room,actor),(room,peer);
 end if;
 return room;
end; $$;
revoke execute on function public.find_people(text),public.social_contacts(),public.friend_action(text,text,text),public.update_appearance(text,jsonb),public.touch_presence(),public.create_hub(text,text,text[]),public.update_hub_position(uuid,real,real,text),public.hub_people(uuid) from public,anon,authenticated;
grant execute on function public.find_people(text),public.social_contacts(),public.friend_action(text,text,text),public.update_appearance(text,jsonb),public.touch_presence(),public.create_hub(text,text,text[]),public.update_hub_position(uuid,real,real,text),public.hub_people(uuid) to authenticated;
commit;

