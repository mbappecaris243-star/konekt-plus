begin;

-- A 1:1 conversation always rings only its other participant. Group and Hub
-- meetings continue to invite their room members.
create or replace function public.create_call_session(p_room_id uuid,p_kind text)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid();
 call_key uuid;
 member_count integer;
 joined_count integer;
 direct_first_id uuid;
 direct_second_id uuid;
 peer_id uuid;
begin
 if actor is null or not public.is_member(p_room_id) then raise exception 'not_a_member'; end if;
 if p_kind is null or p_kind not in ('voice','video') then raise exception 'invalid_call_kind'; end if;

 select c.direct_first,c.direct_second into direct_first_id,direct_second_id
 from public.conversations c where c.id=p_room_id;

 insert into public.call_sessions(conversation_id,host_id,kind)
 values(p_room_id,actor,p_kind) returning id into call_key;

 if direct_first_id is not null and direct_second_id is not null then
   if actor=direct_first_id then peer_id:=direct_second_id;
   elsif actor=direct_second_id then peer_id:=direct_first_id;
   else raise exception 'not_a_direct_participant'; end if;

   insert into public.call_session_participants(call_id,user_id,invited_by,status,joined_at)
   values
     (call_key,actor,actor,'joined',now()),
     (call_key,peer_id,actor,'invited',null);
 else
   select count(*) into member_count from public.members where conversation_id=p_room_id;
   if member_count<2 then raise exception 'meeting_needs_two_people'; end if;
   insert into public.call_session_participants(call_id,user_id,invited_by,status,joined_at)
   select call_key,user_id,actor,case when user_id=actor then 'joined' else 'invited' end,case when user_id=actor then now() end
   from public.members where conversation_id=p_room_id;
 end if;

 return call_key;
end; $$;

create or replace function public.respond_call_invite(p_call_id uuid,p_accept boolean)
returns table(room_id uuid,kind text,room_title text,hub_kind text) language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); joined_count integer;
begin
 if p_accept then
   select count(*) into joined_count from public.call_session_participants
   where call_id=p_call_id and status='joined';
   if joined_count>=8 then raise exception 'meeting_limit'; end if;
 end if;
 update public.call_session_participants p set status=case when p_accept then 'joined' else 'declined' end,joined_at=case when p_accept then now() else null end
 from public.call_sessions s where p.call_id=p_call_id and p.user_id=actor and p.status='invited' and s.id=p.call_id and s.status='active';
 if not found then raise exception 'call_invite_unavailable'; end if;
 return query select s.conversation_id,s.kind,c.title,c.hub_kind from public.call_sessions s join public.conversations c on c.id=s.conversation_id where s.id=p_call_id;
end; $$;

create or replace function public.invite_call_participant(p_call_id uuid,p_handle text)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); target uuid; room uuid; joined_count integer;
begin
 select conversation_id into room from public.call_sessions where id=p_call_id and status='active';
 if room is null or not exists(select 1 from public.call_session_participants where call_id=p_call_id and user_id=actor and status='joined') then raise exception 'call_unavailable'; end if;
 select id into target from public.profiles where handle=ltrim(lower(trim(p_handle)),'@') and id<>actor;
 if target is null then raise exception 'unknown_handle'; end if;
 if not exists(select 1 from public.members where conversation_id=room and user_id=target) and not exists(select 1 from public.friendships where accepted and first_id=least(actor,target) and second_id=greatest(actor,target)) then raise exception 'friend_required'; end if;
 select count(*) into joined_count from public.call_session_participants where call_id=p_call_id and status='joined';
 if joined_count>=8 then raise exception 'meeting_limit'; end if;
 insert into public.call_session_participants(call_id,user_id,invited_by,status) values(p_call_id,target,actor,'invited')
 on conflict(call_id,user_id) do update set invited_by=actor,status='invited',created_at=now(),joined_at=null
 where public.call_session_participants.status in ('declined','left');
 if not found and not exists(select 1 from public.call_session_participants where call_id=p_call_id and user_id=target and status='invited') then raise exception 'participant_already_joined'; end if;
 return target;
end; $$;

create or replace function public.list_my_call_invites()
returns table(call_id uuid,room_id uuid,room_title text,kind text,host_name text,host_handle text,created_at timestamptz,hub_kind text)
language sql stable security definer set search_path='' as $$
 select s.id,s.conversation_id,c.title,s.kind,coalesce(p.display_name,p.handle),p.handle,s.created_at,c.hub_kind
 from public.call_session_participants mine join public.call_sessions s on s.id=mine.call_id
 join public.conversations c on c.id=s.conversation_id join public.profiles p on p.id=s.host_id
 where mine.user_id=auth.uid() and mine.status='invited' and s.status='active' and s.created_at>now()-interval '2 minutes'
 order by s.created_at desc;
$$;

notify pgrst, 'reload schema';
commit;
