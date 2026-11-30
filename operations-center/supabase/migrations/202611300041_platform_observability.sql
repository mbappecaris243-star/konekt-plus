-- Aggregate operations metrics and admin controls for Konekt+.
-- Deliberately excludes credentials, message bodies, and per-user message histories.
begin;

create or replace function public.admin_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'admin access required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'open_incidents', (select count(*) from public.system_incidents where status = 'open'),
    'diagnostics_24h', (select count(*) from public.client_diagnostics where created_at > now() - interval '24 hours'),
    'latest_check', (select max(checked_at) from public.system_health_checks),
    'users_total', (select count(*) from auth.users),
    'users_new_7d', (select count(*) from auth.users where created_at > now() - interval '7 days'),
    'users_active_24h', (select count(*) from public.profiles where seen_at > now() - interval '24 hours'),
    'users_online_now', (select count(*) from public.profiles where seen_at > now() - interval '75 seconds'),
    'conversations_total', (select count(*) from public.conversations),
    'hubs_total', (select count(*) from public.conversations where hub_kind is not null),
    'lounges_total', (select count(*) from public.conversations where hub_kind = 'lounge'),
    'friendships_total', (select count(*) from public.friendships where accepted),
    'calls_active', (select count(*) from public.call_sessions where status = 'active'),
    'calls_24h', (select count(*) from public.call_sessions where created_at > now() - interval '24 hours'),
    'messages_24h', (select count(*) from public.messages where created_at > now() - interval '24 hours'),
    'stories_24h', (select count(*) from public.stories where created_at > now() - interval '24 hours'),
    'music_rooms_active', (select count(*) from public.ambience_sessions where is_playing)
  );
end $$;
revoke all on function public.admin_overview() from public;
grant execute on function public.admin_overview() to authenticated;

create or replace function public.admin_activity_series()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not public.is_platform_admin() then raise exception 'admin access required' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'day', d.day::date,
    'new_users', (select count(*) from auth.users u where u.created_at >= d.day and u.created_at < d.day + interval '1 day'),
    'messages', (select count(*) from public.messages m where m.created_at >= d.day and m.created_at < d.day + interval '1 day'),
    'stories', (select count(*) from public.stories s where s.created_at >= d.day and s.created_at < d.day + interval '1 day')
  ) order by d.day), '[]'::jsonb)
  into result
  from generate_series(date_trunc('day', now()) - interval '6 days', date_trunc('day', now()), interval '1 day') as d(day);
  return result;
end $$;
revoke all on function public.admin_activity_series() from public;
grant execute on function public.admin_activity_series() to authenticated;

create or replace function public.admin_new_accounts()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not public.is_platform_admin() then raise exception 'admin access required' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'handle',p.handle,'display_name',p.display_name,'created_at',u.created_at
  ) order by u.created_at desc),'[]'::jsonb)
  into result
  from (select id,created_at from auth.users where created_at>now()-interval '7 days' order by created_at desc limit 50) u
  left join public.profiles p on p.id=u.id;
  return result;
end $$;
revoke all on function public.admin_new_accounts() from public;
grant execute on function public.admin_new_accounts() to authenticated;

create or replace function public.admin_room_music()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not public.is_platform_admin() then raise exception 'admin access required' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'room_id', s.conversation_id,
    'room_title', c.title,
    'room_kind', coalesce(c.hub_kind, c.category),
    'track_id', t.id,
    'track_name', t.name,
    'host_id', s.host_id,
    'host_handle', p.handle,
    'host_name', coalesce(p.display_name, p.handle),
    'started_at', s.started_at,
    'updated_at', s.updated_at,
    'is_playing', s.is_playing
  ) order by s.updated_at desc), '[]'::jsonb)
  into result
  from public.ambience_sessions s
  join public.conversations c on c.id = s.conversation_id
  join public.ambience_tracks t on t.id = s.track_id
  join public.profiles p on p.id = s.host_id
  where s.is_playing;
  return result;
end $$;
revoke all on function public.admin_room_music() from public;
grant execute on function public.admin_room_music() to authenticated;

create table if not exists public.platform_admin_actions (
  id bigint generated always as identity primary key,
  admin_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.platform_admin_actions enable row level security;
drop policy if exists "platform admins read action log" on public.platform_admin_actions;
create policy "platform admins read action log" on public.platform_admin_actions for select to authenticated using (public.is_platform_admin());
grant select on public.platform_admin_actions to authenticated;

create table if not exists public.support_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  topic text not null check (char_length(topic) between 2 and 80),
  message text not null check (char_length(message) between 10 and 3000),
  status text not null default 'new' check (status in ('new','in_progress','resolved')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists support_requests_created_idx on public.support_requests(created_at desc);
alter table public.support_requests enable row level security;
drop policy if exists "platform admins read support requests" on public.support_requests;
create policy "platform admins read support requests" on public.support_requests for select to authenticated using (public.is_platform_admin());
grant select on public.support_requests to authenticated;

create or replace function public.submit_support_request(p_topic text, p_message text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); saved_id uuid;
begin
  if actor is null then raise exception 'authentication required' using errcode = '42501'; end if;
  if char_length(trim(coalesce(p_topic,''))) not between 2 and 80 then raise exception 'invalid_support_topic'; end if;
  if char_length(trim(coalesce(p_message,''))) not between 10 and 3000 then raise exception 'invalid_support_message'; end if;
  if (select count(*) from public.support_requests where user_id=actor and created_at>now()-interval '24 hours') >= 5 then raise exception 'support_rate_limit'; end if;
  insert into public.support_requests(user_id,topic,message)
  values(actor,left(trim(p_topic),80),left(trim(p_message),3000)) returning id into saved_id;
  return saved_id;
end $$;
revoke all on function public.submit_support_request(text,text) from public,anon;
grant execute on function public.submit_support_request(text,text) to authenticated;

create or replace function public.admin_support_requests()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not public.is_platform_admin() then raise exception 'admin access required' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',r.id,'user_id',r.user_id,'email',u.email,'handle',p.handle,'display_name',p.display_name,
    'topic',r.topic,'message',r.message,'status',r.status,'created_at',r.created_at,'updated_at',r.updated_at
  ) order by r.created_at desc),'[]'::jsonb)
  into result from public.support_requests r
  join auth.users u on u.id=r.user_id
  left join public.profiles p on p.id=r.user_id;
  return result;
end $$;
revoke all on function public.admin_support_requests() from public;
grant execute on function public.admin_support_requests() to authenticated;

create or replace function public.admin_update_support_request(p_request_id uuid,p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'admin access required' using errcode = '42501'; end if;
  if p_status not in ('new','in_progress','resolved') then raise exception 'invalid_support_status'; end if;
  update public.support_requests set status=p_status,updated_at=now() where id=p_request_id;
  if not found then raise exception 'support_request_not_found'; end if;
  insert into public.platform_admin_actions(admin_id,action,target_id,details)
  values(auth.uid(),'update_support_request',p_request_id,jsonb_build_object('status',p_status));
end $$;
revoke all on function public.admin_update_support_request(uuid,text) from public,anon;
grant execute on function public.admin_update_support_request(uuid,text) to authenticated;

create or replace function public.admin_recent_actions()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not public.is_platform_admin() then raise exception 'admin access required' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',a.id,'admin_id',a.admin_id,'admin_email',u.email,'action',a.action,
    'target_id',a.target_id,'details',a.details,'created_at',a.created_at
  ) order by a.created_at desc),'[]'::jsonb)
  into result from public.platform_admin_actions a
  left join auth.users u on u.id=a.admin_id;
  return result;
end $$;
revoke all on function public.admin_recent_actions() from public;
grant execute on function public.admin_recent_actions() to authenticated;

create or replace function public.admin_stop_room_music(p_room_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'admin access required' using errcode = '42501'; end if;
  update public.ambience_sessions
    set is_playing = false,
        position_seconds = case when started_at is null then position_seconds else greatest(position_seconds, extract(epoch from (now() - started_at))) end,
        started_at = null,
        updated_at = now()
    where conversation_id = p_room_id and is_playing;
  if not found then raise exception 'music_session_not_active'; end if;
  insert into public.platform_admin_actions(admin_id,action,target_id,details)
  values(auth.uid(),'stop_room_music',p_room_id,jsonb_build_object('source','operations_center'));
end $$;
revoke all on function public.admin_stop_room_music(uuid) from public;
grant execute on function public.admin_stop_room_music(uuid) to authenticated;

commit;
