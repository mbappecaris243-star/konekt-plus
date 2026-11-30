-- ===== 202611260001_konekt.sql =====

begin;
create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  handle text not null unique check (handle ~ '^[a-z0-9_]{3,24}$'),
  credits integer not null default 200 check (credits >= 0)
);
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 80),
  category text not null check (category in ('personal','work')),
  created_at timestamptz not null default now()
);
create table public.members (
  conversation_id uuid references public.conversations on delete cascade,
  user_id uuid references public.profiles on delete cascade,
  primary key (conversation_id,user_id)
);
create table public.messages (
  id uuid primary key,
  conversation_id uuid not null references public.conversations on delete cascade,
  sender_id uuid not null references public.profiles on delete cascade,
  sender_name text not null,
  body text not null default '' check (char_length(body) <= 4000),
  file_path text,
  file_name text,
  cost integer not null check (cost in (0,10)),
  created_at timestamptz not null default now(),
  unique (conversation_id,id),
  check (length(trim(body)) > 0 or file_path is not null)
);
create index messages_conversation_time on public.messages(conversation_id,created_at);
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  message_id uuid not null unique,
  title text not null,
  due_on date not null,
  done boolean not null default false,
  foreign key (conversation_id,message_id) references public.messages(conversation_id,id) on delete cascade
);
create table public.credit_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  reference text not null,
  delta integer not null check (delta <> 0),
  created_at timestamptz not null default now(),
  unique(user_id,reference)
);
create function public.bootstrap_profile() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles(id,handle) values(new.id,'k_' || left(replace(new.id::text,'-',''),22));
  insert into public.credit_entries(user_id,reference,delta) values(new.id,'welcome',200);
  return new;
end; $$;
create trigger konekt_user_created after insert on auth.users for each row execute function public.bootstrap_profile();
insert into public.profiles(id,handle) select id,'k_' || left(replace(id::text,'-',''),22) from auth.users on conflict do nothing;
insert into public.credit_entries(user_id,reference,delta) select id,'welcome',200 from public.profiles on conflict do nothing;
create function public.is_member(room uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.members where conversation_id=room and user_id=(select auth.uid()));
$$;
create function public.open_conversation(label text, kind text, handles text[]) returns uuid language plpgsql security definer set search_path = '' as $$
declare room uuid; peer uuid; requested text; actor uuid := auth.uid();
begin
  if actor is null or coalesce(cardinality(handles),0) not between 1 and 20 then raise exception 'invalid_members'; end if;
  insert into public.conversations(title,category) values(trim(label),kind) returning id into room;
  insert into public.members values(room,actor);
  foreach requested in array handles loop
    select id into peer from public.profiles where handle=lower(trim(requested)) and id<>actor;
    if peer is null then raise exception 'unknown_handle'; end if;
    insert into public.members values(room,peer) on conflict do nothing;
  end loop;
  return room;
end; $$;
create function public.send_message(message_id uuid, room uuid, content text, queued_offline boolean, attachment text default null, filename text default null)
returns public.messages language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); author public.profiles; sent public.messages; price integer := case when queued_offline then 10 else 0 end;
begin
  if not public.is_member(room) then raise exception 'not_a_member'; end if;
  select * into author from public.profiles where id=actor for update;
  select * into sent from public.messages where id=message_id;
  if found then
    if sent.sender_id<>actor or sent.conversation_id<>room then raise exception 'invalid_message_id'; end if;
    return sent;
  end if;
  if attachment is not null then
    if attachment <> room::text || '/' || actor::text || '/' || message_id::text
      or not exists(select 1 from storage.objects where bucket_id='chat-files' and name=attachment)
      or nullif(trim(filename),'') is null or length(filename)>255 then raise exception 'invalid_attachment'; end if;
  end if;
  if price>0 then
    if author.credits<price then raise exception 'insufficient_credits'; end if;
    update public.profiles set credits=credits-price where id=actor;
    insert into public.credit_entries(user_id,reference,delta) values(actor,message_id::text,-price);
  end if;
  insert into public.messages(id,conversation_id,sender_id,sender_name,body,file_path,file_name,cost)
  values(message_id,room,actor,author.handle,trim(coalesce(content,'')),attachment,filename,price) returning * into sent;
  return sent;
end; $$;
create function public.make_task(source_message uuid, deadline date) returns public.tasks language plpgsql security definer set search_path='' as $$
declare source public.messages; result public.tasks;
begin
  select * into source from public.messages where id=source_message;
  if source.id is null or not public.is_member(source.conversation_id) then raise exception 'not_a_member'; end if;
  insert into public.tasks(conversation_id,message_id,title,due_on)
  values(source.conversation_id,source.id,left(coalesce(nullif(source.body,''),source.file_name),180),deadline)
  on conflict(message_id) do nothing returning * into result;
  if result.id is null then select * into result from public.tasks where message_id=source_message; end if;
  return result;
end; $$;
create function public.set_task_done(task_id uuid, completed boolean) returns void language plpgsql security definer set search_path='' as $$
begin
  update public.tasks set done=completed where id=task_id and public.is_member(conversation_id);
  if not found then raise exception 'task_unavailable'; end if;
end; $$;
-- Called by a future verified payment webhook after amount, currency and settlement checks.
create function public.apply_confirmed_recharge(account_id uuid, payment_id text, pack integer) returns void language plpgsql security definer set search_path='' as $$
begin
  if pack is null or pack not in (500,2000) or nullif(trim(payment_id),'') is null then raise exception 'invalid_payment'; end if;
  perform 1 from public.profiles where id=account_id for update;
  insert into public.credit_entries(user_id,reference,delta) values(account_id,'recharge:'||payment_id,pack) on conflict do nothing;
  if found then update public.profiles set credits=credits+pack where id=account_id; end if;
end; $$;
create unique index credit_payment_once on public.credit_entries(reference) where reference like 'recharge:%';

alter table public.profiles enable row level security;
alter table public.conversations enable row level security;
alter table public.members enable row level security;
alter table public.messages enable row level security;
alter table public.tasks enable row level security;
alter table public.credit_entries enable row level security;
create policy own_profile on public.profiles for select to authenticated using (id=(select auth.uid()));
create policy room_members on public.conversations for select to authenticated using (public.is_member(id));
create policy own_memberships on public.members for select to authenticated using (user_id=(select auth.uid()));
create policy room_messages on public.messages for select to authenticated using (public.is_member(conversation_id));
create policy room_tasks on public.tasks for select to authenticated using (public.is_member(conversation_id));
create policy own_credits on public.credit_entries for select to authenticated using (user_id=(select auth.uid()));
revoke all on public.profiles,public.conversations,public.members,public.messages,public.tasks,public.credit_entries from public,anon,authenticated;
grant select on public.profiles,public.conversations,public.members,public.messages,public.tasks,public.credit_entries to authenticated;
revoke execute on function public.bootstrap_profile(),public.is_member(uuid),public.open_conversation(text,text,text[]),public.send_message(uuid,uuid,text,boolean,text,text),public.make_task(uuid,date),public.set_task_done(uuid,boolean),public.apply_confirmed_recharge(uuid,text,integer) from public,anon,authenticated;
grant execute on function public.is_member(uuid),public.open_conversation(text,text,text[]),public.send_message(uuid,uuid,text,boolean,text,text),public.make_task(uuid,date),public.set_task_done(uuid,boolean) to authenticated;
grant execute on function public.apply_confirmed_recharge(uuid,text,integer) to service_role;

insert into storage.buckets(id,name,public) values('chat-files','chat-files',false);
create policy member_upload on storage.objects for insert to authenticated with check (
  bucket_id='chat-files' and (storage.foldername(name))[2]=(select auth.uid())::text
  and public.is_member(case when (storage.foldername(name))[1] ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    then (storage.foldername(name))[1]::uuid end)
);
create policy member_download on storage.objects for select to authenticated using (
  bucket_id='chat-files' and exists(select 1 from public.messages where file_path=storage.objects.name and public.is_member(conversation_id))
);
alter publication supabase_realtime add table public.profiles,public.members,public.messages,public.tasks,public.credit_entries;
commit;


-- ===== 202611260002_people.sql =====
begin;
alter table public.profiles add column display_name text check (char_length(trim(display_name)) between 1 and 60);
alter table public.conversations add column direct_first uuid references public.profiles on delete cascade,
  add column direct_second uuid references public.profiles on delete cascade,
  add constraint direct_pair check ((direct_first is null and direct_second is null) or
    (direct_first is not null and direct_second is not null and direct_first < direct_second));
create unique index unique_direct_room on public.conversations(direct_first,direct_second,category) where direct_first is not null;

create or replace function public.bootstrap_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.profiles(id,handle,display_name)
    values(new.id,'k_' || left(replace(new.id::text,'-',''),22),nullif(left(trim(new.raw_user_meta_data->>'display_name'),60),''));
  insert into public.credit_entries(user_id,reference,delta) values(new.id,'welcome',200);
  return new;
end; $$;
update public.profiles p set display_name=nullif(left(trim(u.raw_user_meta_data->>'display_name'),60),'')
  from auth.users u where u.id=p.id and p.display_name is null;

create function public.set_display_name(label text) returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or label is null or char_length(trim(label)) not between 1 and 60 then raise exception 'invalid_display_name'; end if;
  update public.profiles set display_name=trim(label) where id=auth.uid();
end; $$;

create function public.find_people(term text) returns table(handle text,display_name text)
language sql stable security definer set search_path='' as $$
  select p.handle,p.display_name from public.profiles p
  where auth.uid() is not null and p.id<>auth.uid() and char_length(trim(term)) between 2 and 60
    and (p.handle=lower(trim(term)) or strpos(lower(p.display_name),lower(trim(term)))>0)
  order by (p.handle=lower(trim(term))) desc,(lower(p.display_name)=lower(trim(term))) desc,p.display_name nulls last,p.handle
  limit 20;
$$;
create function public.open_direct(peer_handle text,kind text) returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); peer uuid; room uuid; a uuid; b uuid;
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  select id into peer from public.profiles where handle=lower(trim(peer_handle)) and id<>actor;
  if peer is null then raise exception 'unknown_handle'; end if;
  a:=least(actor,peer); b:=greatest(actor,peer);
  insert into public.conversations(title,category,direct_first,direct_second) values('Discussion',kind,a,b)
    on conflict(direct_first,direct_second,category) where direct_first is not null do nothing returning id into room;
  if room is null then
    select id into room from public.conversations where direct_first=a and direct_second=b and category=kind;
  else
    insert into public.members values(room,actor),(room,peer);
  end if;
  return room;
end; $$;
create function public.direct_people() returns table(room_id uuid,handle text,display_name text)
language sql stable security definer set search_path='' as $$
  select c.id,p.handle,p.display_name from public.conversations c
  join public.profiles p on p.id=case when c.direct_first=auth.uid() then c.direct_second else c.direct_first end
  where auth.uid() in (c.direct_first,c.direct_second) and public.is_member(c.id);
$$;
revoke execute on function public.set_display_name(text),public.find_people(text),public.open_direct(text,text),public.direct_people() from public,anon,authenticated;
grant execute on function public.set_display_name(text),public.find_people(text),public.open_direct(text,text),public.direct_people() to authenticated;
commit;


-- ===== 202611260003_social_hubs.sql =====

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


-- ===== 202611260004_avatar_world.sql =====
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


-- ===== 202611260005_stories.sql =====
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


-- ===== 202611260006_hub_pose.sql =====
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

-- ===== 202611260007_locations_username.sql =====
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

-- ===== 202611260008_message_removal.sql =====
begin;
create table public.hidden_messages(user_id uuid not null default auth.uid() references public.profiles on delete cascade,message_id uuid not null references public.messages on delete cascade,primary key(user_id,message_id));
create table public.hidden_conversations(user_id uuid not null default auth.uid() references public.profiles on delete cascade,conversation_id uuid not null references public.conversations on delete cascade,primary key(user_id,conversation_id));
alter table public.hidden_messages enable row level security;
alter table public.hidden_conversations enable row level security;
revoke all on public.hidden_messages,public.hidden_conversations from public,anon,authenticated;
grant select on public.hidden_messages,public.hidden_conversations to authenticated;
create policy own_hidden_messages on public.hidden_messages for select to authenticated using(user_id=(select auth.uid()));
create policy own_hidden_conversations on public.hidden_conversations for select to authenticated using(user_id=(select auth.uid()));
create function public.hide_message(message uuid) returns void language plpgsql security definer set search_path='' as $$
declare room uuid;
begin select conversation_id into room from public.messages where id=message;
 if room is null or not public.is_member(room) then raise exception 'message_unavailable'; end if;
 insert into public.hidden_messages(user_id,message_id) values(auth.uid(),message) on conflict do nothing;
end; $$;
create function public.delete_message_everyone(message uuid) returns void language plpgsql security definer set search_path='' as $$
declare author uuid; room uuid;
begin select sender_id,conversation_id into author,room from public.messages where id=message for update;
 if room is null or author<>auth.uid() or not public.is_member(room) then raise exception 'delete_forbidden'; end if;
 delete from public.messages where id=message;
end; $$;
create function public.hide_conversation(room uuid) returns void language plpgsql security definer set search_path='' as $$
begin if not public.is_member(room) then raise exception 'conversation_unavailable'; end if;
 insert into public.hidden_conversations(user_id,conversation_id) values(auth.uid(),room) on conflict do nothing;
end; $$;
revoke execute on function public.hide_message(uuid),public.delete_message_everyone(uuid),public.hide_conversation(uuid) from public,anon,authenticated;
grant execute on function public.hide_message(uuid),public.delete_message_everyone(uuid),public.hide_conversation(uuid) to authenticated;
commit;

-- ===== 202611260009_presence_privacy.sql =====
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

-- ===== 202611260010_voice_signaling.sql =====
begin;
create function public.can_signal_call(topic text) returns boolean language plpgsql stable security definer set search_path='' as $$
declare room_id uuid;
begin
 if topic not like 'konekt-call:%' then return false; end if;
 begin room_id:=split_part(topic,':',2)::uuid; exception when others then return false; end;
 return public.is_member(room_id);
end; $$;
revoke all on function public.can_signal_call(text) from public,anon,authenticated;
grant execute on function public.can_signal_call(text) to authenticated;
grant select,insert on realtime.messages to authenticated;
create policy konekt_call_members_read on realtime.messages for select to authenticated using(public.can_signal_call(realtime.topic()));
create policy konekt_call_members_send on realtime.messages for insert to authenticated with check(public.can_signal_call(realtime.topic()));
commit;

-- ===== 202611260011_read_receipts.sql =====
begin;
alter table public.messages add column read_at timestamptz;
create function public.mark_conversation_read(room uuid) returns void language plpgsql security definer set search_path='' as $$
declare enabled boolean;
begin
 if not public.is_member(room) then raise exception 'not_a_member'; end if;
 select coalesce((preferences->'privacy'->>'readReceipts')::boolean,true) into enabled from public.profiles where id=auth.uid();
 if enabled then update public.messages set read_at=now() where conversation_id=room and sender_id<>auth.uid() and read_at is null; end if;
end; $$;
revoke all on function public.mark_conversation_read(uuid) from public,anon,authenticated;
grant execute on function public.mark_conversation_read(uuid) to authenticated;
commit;

-- ===== 202611260012_story_media.sql =====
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

-- ===== 202611260013_signup_profile.sql =====
begin;

create or replace function public.bootstrap_profile()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare
  requested_handle text := lower(trim(coalesce(new.raw_user_meta_data->>'username','')));
  requested_name text := nullif(left(trim(new.raw_user_meta_data->>'display_name'),60),'');
  requested_avatar jsonb := new.raw_user_meta_data->'avatar';
  profile_preferences jsonb := '{}'::jsonb;
begin
  if requested_handle !~ '^[a-z0-9_]{9,16}$' then
    requested_handle := 'k_' || left(replace(new.id::text,'-',''),22);
  end if;
  if jsonb_typeof(requested_avatar) = 'object' then
    profile_preferences := jsonb_build_object('avatar',requested_avatar);
  end if;
  insert into public.profiles(id,handle,display_name,preferences)
    values(new.id,requested_handle,requested_name,profile_preferences);
  insert into public.credit_entries(user_id,reference,delta)
    values(new.id,'welcome',200);
  return new;
end;
$$;

commit;

-- ===== 202611260014_story_media_50mb.sql =====
begin;
update storage.buckets set file_size_limit=52428800 where id='story-files';
commit;

-- ===== 202611260015_story_views.sql =====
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

-- ===== 202611260016_flexible_usernames.sql =====
begin;

-- Usernames may be any trimmed text up to 60 characters; uniqueness remains enforced.
alter table public.profiles drop constraint if exists profiles_handle_check;
alter table public.profiles add constraint profiles_handle_check
  check (char_length(trim(handle)) between 1 and 60);

create or replace function public.set_username(username text)
returns text
language plpgsql
security definer
set search_path=''
as $$
declare
  actor uuid := auth.uid();
  normalized text := lower(trim(username));
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  if normalized is null or char_length(normalized) not between 1 and 60 then
    raise exception 'invalid_username';
  end if;
  update public.profiles set handle=normalized where id=actor;
  return normalized;
exception when unique_violation then
  raise exception 'username_taken';
end;
$$;

create or replace function public.bootstrap_profile()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare
  requested_handle text := lower(trim(coalesce(new.raw_user_meta_data->>'username','')));
  requested_name text := nullif(left(trim(new.raw_user_meta_data->>'display_name'),60),'');
  requested_avatar jsonb := new.raw_user_meta_data->'avatar';
  profile_preferences jsonb := '{}'::jsonb;
begin
  if requested_handle is null or char_length(requested_handle) not between 1 and 60 then
    requested_handle := 'k_' || left(replace(new.id::text,'-',''),22);
  end if;
  if jsonb_typeof(requested_avatar) = 'object' then
    profile_preferences := jsonb_build_object('avatar',requested_avatar);
  end if;
  insert into public.profiles(id,handle,display_name,preferences)
    values(new.id,requested_handle,requested_name,profile_preferences);
  insert into public.credit_entries(user_id,reference,delta)
    values(new.id,'welcome',200);
  return new;
end;
$$;

commit;

begin;

alter table public.conversations
  add column if not exists owner_id uuid references public.profiles(id) on delete set null;

create or replace function public.create_hub(label text, mode text, handles text[])
returns uuid language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  room uuid;
  peers text[] := coalesce(handles, array[]::text[]);
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  if mode not in ('work','lounge') then raise exception 'invalid_hub_mode'; end if;
  if char_length(trim(coalesce(label,''))) not between 1 and 80 then raise exception 'invalid_hub_name'; end if;

  if cardinality(peers)=0 then
    if mode<>'lounge' then raise exception 'invalid_members'; end if;
    insert into public.conversations(title,category,hub_kind,owner_id)
      values(trim(label),'personal','lounge',actor) returning id into room;
    insert into public.members(conversation_id,user_id) values(room,actor);
    return room;
  end if;

  room := public.open_conversation(label,case when mode='work' then 'work' else 'personal' end,peers);
  update public.conversations set hub_kind=mode,owner_id=actor where id=room;
  return room;
end;
$$;

create or replace function public.ensure_personal_hub()
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid(); room uuid;
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text || ':personal-hub',0));
  select c.id into room
    from public.conversations c
    where c.owner_id=actor and c.hub_kind='lounge' and c.title='Salon Konekt+'
    order by c.created_at,c.id limit 1;
  if room is null then
    insert into public.conversations(title,category,hub_kind,owner_id)
      values('Salon Konekt+','personal','lounge',actor) returning id into room;
    insert into public.members(conversation_id,user_id) values(room,actor);
  end if;
  return room;
end;
$$;

revoke all on function public.ensure_personal_hub() from public,anon,authenticated;
grant execute on function public.ensure_personal_hub() to authenticated;

commit;

-- Migration 017: personal salons for new and existing accounts.

