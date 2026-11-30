begin;

-- Keep the missed call type and its voice/video kind on one idempotent row.
alter table public.messages add column if not exists call_kind text;
alter table public.messages drop constraint if exists messages_call_kind_check;
alter table public.messages add constraint messages_call_kind_check
  check(call_kind is null or call_kind in ('voice','video'));

do $$ begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='call_sessions') then
    alter publication supabase_realtime add table public.call_sessions;
  end if;
end $$;

create or replace function public.append_missed_call_event()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if old.status='active' and new.status='ended'
    and exists(select 1 from public.call_session_participants p where p.call_id=new.id and p.user_id<>new.host_id)
    and not exists(select 1 from public.call_session_participants p where p.call_id=new.id and p.user_id<>new.host_id and p.joined_at is not null)
  then
    insert into public.messages(id,conversation_id,sender_id,sender_name,body,cost,message_type,call_kind)
    select new.id,new.conversation_id,new.host_id,coalesce(profile.display_name,profile.handle,'Konekt+'),
      case when new.kind='video' then 'Appel vidéo manqué' else 'Appel vocal manqué' end,
      0,'missed_call',new.kind
    from public.profiles profile where profile.id=new.host_id
    on conflict(id) do nothing;
  end if;
  return new;
end; $$;

drop trigger if exists call_session_missed_event on public.call_sessions;
create trigger call_session_missed_event after update of status on public.call_sessions
  for each row execute function public.append_missed_call_event();

-- Host cancellation records once via the trigger; accepted calls never become missed.
create or replace function public.record_missed_call(p_room_id uuid,p_call_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); call_host uuid; call_room uuid;
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  select host_id,conversation_id into call_host,call_room from public.call_sessions where id=p_call_id;
  if call_host is null or call_host<>actor or call_room<>p_room_id then raise exception 'call_unavailable'; end if;
  perform public.end_call_session(p_call_id);
end; $$;
revoke all on function public.record_missed_call(uuid,uuid) from public,anon,authenticated;
grant execute on function public.record_missed_call(uuid,uuid) to authenticated;

-- If every invite was declined, close the call immediately. The trigger writes the event.
create or replace function public.respond_call_invite(p_call_id uuid,p_accept boolean)
returns table(room_id uuid,kind text,room_title text,hub_kind text) language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); joined_count integer;
begin
  if p_accept then
    select count(*) into joined_count from public.call_session_participants
      where call_id=p_call_id and status='joined';
    if joined_count>=8 then raise exception 'meeting_limit'; end if;
  end if;
  update public.call_session_participants p
    set status=case when p_accept then 'joined' else 'declined' end,
        joined_at=case when p_accept then now() else null end
    from public.call_sessions s
    where p.call_id=p_call_id and p.user_id=actor and p.status='invited'
      and s.id=p.call_id and s.status='active';
  if not found then raise exception 'call_invite_unavailable'; end if;
  if not p_accept and not exists(select 1 from public.call_session_participants where call_id=p_call_id and status='invited')
    and not exists(select 1 from public.call_session_participants p join public.call_sessions s on s.id=p.call_id
      where p.call_id=p_call_id and p.user_id<>s.host_id and p.joined_at is not null)
  then update public.call_sessions set status='ended',ended_at=now() where id=p_call_id and status='active'; end if;
  return query select s.conversation_id,s.kind,c.title,c.hub_kind
    from public.call_sessions s join public.conversations c on c.id=s.conversation_id where s.id=p_call_id;
end; $$;

create or replace function public.expire_unanswered_calls()
returns integer language plpgsql security definer set search_path='' as $$
declare expired_count integer;
begin
  update public.call_sessions s set status='ended',ended_at=now()
    where s.status='active' and s.created_at<=now()-interval '60 seconds'
      and exists(select 1 from public.call_session_participants p where p.call_id=s.id and p.user_id<>s.host_id)
      and not exists(select 1 from public.call_session_participants p where p.call_id=s.id and p.user_id<>s.host_id and p.joined_at is not null);
  get diagnostics expired_count=row_count;
  return expired_count;
end; $$;
revoke all on function public.expire_unanswered_calls() from public,anon,authenticated;

-- Polling also expires stale calls when pg_cron is unavailable or not enabled.
create or replace function public.list_my_call_invites()
returns table(call_id uuid,room_id uuid,room_title text,kind text,host_name text,host_handle text,created_at timestamptz,hub_kind text)
language plpgsql security definer set search_path='' as $$
begin
  perform public.expire_unanswered_calls();
  return query
    select s.id,s.conversation_id,c.title,s.kind,coalesce(p.display_name,p.handle),p.handle,s.created_at,c.hub_kind
    from public.call_session_participants mine join public.call_sessions s on s.id=mine.call_id
    join public.conversations c on c.id=s.conversation_id join public.profiles p on p.id=s.host_id
    where mine.user_id=auth.uid() and mine.status='invited' and s.status='active'
    order by s.created_at desc limit 10;
end; $$;

-- Add a database timer where Supabase exposes pg_cron; client polling remains the fallback.
do $$
declare existing_job bigint;
begin
  if exists(select 1 from pg_available_extensions where name='pg_cron') then
    begin execute 'create extension if not exists pg_cron'; exception when others then null; end;
  end if;
  if exists(select 1 from pg_extension where extname='pg_cron') then
    execute 'select jobid from cron.job where jobname=$1' into existing_job using 'konekt-expire-unanswered-calls';
    if existing_job is not null then execute 'select cron.unschedule($1)' using existing_job; end if;
    execute 'select cron.schedule($1,$2,$3)' into existing_job
      using 'konekt-expire-unanswered-calls','* * * * *','select public.expire_unanswered_calls()';
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
