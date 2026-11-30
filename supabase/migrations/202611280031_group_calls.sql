begin;

create table if not exists public.call_sessions (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  host_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check(kind in ('voice','video')),
  status text not null default 'active' check(status in ('active','ended')),
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
create index if not exists call_sessions_active_room on public.call_sessions(conversation_id,created_at desc) where status='active';

create table if not exists public.call_session_participants (
  call_id uuid not null references public.call_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  invited_by uuid not null references auth.users(id) on delete cascade,
  status text not null check(status in ('invited','joined','declined','left')),
  created_at timestamptz not null default now(),
  joined_at timestamptz,
  primary key(call_id,user_id)
);
create index if not exists call_participants_user_pending on public.call_session_participants(user_id,created_at desc) where status='invited';
alter table public.call_sessions enable row level security;
alter table public.call_session_participants enable row level security;
revoke all on public.call_sessions,public.call_session_participants from public,anon,authenticated;
grant select on public.call_sessions,public.call_session_participants to authenticated;
create policy call_sessions_member_read on public.call_sessions for select to authenticated using(
  exists(select 1 from public.call_session_participants p where p.call_id=id and p.user_id=(select auth.uid()))
);
create policy call_participant_self_read on public.call_session_participants for select to authenticated using(user_id=(select auth.uid()));

create or replace function public.create_call_session(p_room_id uuid,p_kind text)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); call_key uuid; member_count integer;
begin
 if actor is null or not public.is_member(p_room_id) then raise exception 'not_a_member'; end if;
 if p_kind not in ('voice','video') then raise exception 'invalid_call_kind'; end if;
 select count(*) into member_count from public.members where conversation_id=p_room_id;
 if member_count<2 then raise exception 'meeting_needs_two_people'; end if;
 if member_count>8 then raise exception 'meeting_limit'; end if;
 insert into public.call_sessions(conversation_id,host_id,kind) values(p_room_id,actor,p_kind) returning id into call_key;
 insert into public.call_session_participants(call_id,user_id,invited_by,status,joined_at)
 select call_key,user_id,actor,case when user_id=actor then 'joined' else 'invited' end,case when user_id=actor then now() end
 from public.members where conversation_id=p_room_id;
 return call_key;
end; $$;

create or replace function public.invite_call_participant(p_call_id uuid,p_handle text)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); target uuid; room uuid; result uuid;
begin
 select conversation_id into room from public.call_sessions where id=p_call_id and status='active';
 if room is null or not exists(select 1 from public.call_session_participants where call_id=p_call_id and user_id=actor and status='joined') then raise exception 'call_unavailable'; end if;
 select id into target from public.profiles where handle=ltrim(lower(trim(p_handle)),'@') and id<>actor;
 if target is null then raise exception 'unknown_handle'; end if;
 if not exists(select 1 from public.members where conversation_id=room and user_id=target) and not exists(select 1 from public.friendships where accepted and first_id=least(actor,target) and second_id=greatest(actor,target)) then raise exception 'friend_required'; end if;
 if (select count(*) from public.call_session_participants where call_id=p_call_id and status in ('invited','joined'))>=8 then raise exception 'meeting_limit'; end if;
 insert into public.call_session_participants(call_id,user_id,invited_by,status) values(p_call_id,target,actor,'invited')
 on conflict(call_id,user_id) do update set invited_by=actor,status='invited',created_at=now(),joined_at=null
 where public.call_session_participants.status in ('declined','left');
 if not found and not exists(select 1 from public.call_session_participants where call_id=p_call_id and user_id=target and status='invited') then raise exception 'participant_already_joined'; end if;
 return target;
end; $$;

drop function if exists public.respond_call_invite(uuid,boolean);
create function public.respond_call_invite(p_call_id uuid,p_accept boolean)
returns table(room_id uuid,kind text,room_title text,hub_kind text) language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); invite_status text;
begin
 update public.call_session_participants p set status=case when p_accept then 'joined' else 'declined' end,joined_at=case when p_accept then now() else null end
 from public.call_sessions s where p.call_id=p_call_id and p.user_id=actor and p.status='invited' and s.id=p.call_id and s.status='active';
 if not found then raise exception 'call_invite_unavailable'; end if;
 return query select s.conversation_id,s.kind,c.title,c.hub_kind from public.call_sessions s join public.conversations c on c.id=s.conversation_id where s.id=p_call_id;
end; $$;

drop function if exists public.list_my_call_invites();
create function public.list_my_call_invites()
returns table(call_id uuid,room_id uuid,room_title text,kind text,host_name text,host_handle text,created_at timestamptz,hub_kind text)
language sql stable security definer set search_path='' as $$
 select s.id,s.conversation_id,c.title,s.kind,coalesce(p.display_name,p.handle),p.handle,s.created_at,c.hub_kind
 from public.call_session_participants mine join public.call_sessions s on s.id=mine.call_id
 join public.conversations c on c.id=s.conversation_id join public.profiles p on p.id=s.host_id
 where mine.user_id=auth.uid() and mine.status='invited' and s.status='active' and s.created_at>now()-interval '2 minutes'
 order by s.created_at desc limit 10;
$$;

create or replace function public.end_call_session(p_call_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); owner uuid;
begin
 select host_id into owner from public.call_sessions where id=p_call_id and status='active';
 if owner is null then return; end if;
 if actor=owner then update public.call_sessions set status='ended',ended_at=now() where id=p_call_id;
 else update public.call_session_participants set status='left' where call_id=p_call_id and user_id=actor and status='joined'; end if;
end; $$;

create or replace function public.can_signal_call(topic text) returns boolean language plpgsql stable security definer set search_path='' as $$
declare entity_id uuid;
begin
 if topic not like 'konekt-call:%' then return false; end if;
 begin entity_id:=split_part(topic,':',2)::uuid; exception when others then return false; end;
 return public.is_member(entity_id) or exists(
   select 1 from public.call_sessions s join public.call_session_participants p on p.call_id=s.id
   where s.id=entity_id and s.status='active' and p.user_id=(select auth.uid()) and p.status in ('invited','joined')
 );
end; $$;

revoke all on function public.create_call_session(uuid,text),public.invite_call_participant(uuid,text),public.respond_call_invite(uuid,boolean),public.list_my_call_invites(),public.end_call_session(uuid) from public,anon,authenticated;
grant execute on function public.create_call_session(uuid,text),public.invite_call_participant(uuid,text),public.respond_call_invite(uuid,boolean),public.list_my_call_invites(),public.end_call_session(uuid) to authenticated;

do $$ begin
 if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='call_session_participants') then
   alter publication supabase_realtime add table public.call_session_participants;
 end if;
end $$;

notify pgrst, 'reload schema';

commit;
