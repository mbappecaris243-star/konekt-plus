begin;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('ambience-tracks','ambience-tracks',false,52428800,
  array['audio/mpeg','audio/mp3','audio/mp4','audio/x-m4a','audio/wav','audio/x-wav','audio/ogg','audio/aac','audio/webm'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create table if not exists public.ambience_tracks(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  place text not null check(place in('Salon','Jardin','Appartement','Jeu')),
  name text not null,
  mime_type text not null,
  size_bytes bigint not null default 0,
  storage_path text not null unique,
  source_key text,
  created_at timestamptz not null default now(),
  unique(user_id,source_key)
);
alter table public.ambience_tracks enable row level security;

create table if not exists public.ambience_sessions(
  conversation_id uuid primary key references public.conversations(id) on delete cascade,
  track_id uuid not null references public.ambience_tracks(id) on delete cascade,
  host_id uuid not null references auth.users(id) on delete cascade,
  is_playing boolean not null default true,
  position_seconds double precision not null default 0,
  started_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.ambience_sessions enable row level security;
drop policy if exists ambience_sessions_read on public.ambience_sessions;
create policy ambience_sessions_read on public.ambience_sessions for select to authenticated using(public.is_member(conversation_id));
grant select on public.ambience_sessions to authenticated;

drop policy if exists ambience_tracks_read on public.ambience_tracks;
create policy ambience_tracks_read on public.ambience_tracks for select to authenticated using(
  user_id=(select auth.uid()) or exists(
    select 1 from public.ambience_sessions s where s.track_id=id and public.is_member(s.conversation_id)
  )
);
drop policy if exists ambience_tracks_insert on public.ambience_tracks;
create policy ambience_tracks_insert on public.ambience_tracks for insert to authenticated with check(user_id=(select auth.uid()));
drop policy if exists ambience_tracks_delete on public.ambience_tracks;
create policy ambience_tracks_delete on public.ambience_tracks for delete to authenticated using(user_id=(select auth.uid()));
grant select,insert,delete on public.ambience_tracks to authenticated;

create or replace function public.set_room_ambience(room_id uuid,track uuid,playing boolean,p_position_seconds double precision)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); saved public.ambience_sessions;
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  if not public.is_member(room_id) then raise exception 'not_room_member'; end if;
  if not exists(select 1 from public.ambience_tracks t where t.id=track and t.user_id=actor) then raise exception 'track_not_owned'; end if;
  insert into public.ambience_sessions(conversation_id,track_id,host_id,is_playing,position_seconds,started_at,updated_at)
  values(room_id,track,actor,playing,greatest(coalesce(p_position_seconds,0),0),case when playing then now()-make_interval(secs=>greatest(coalesce(p_position_seconds,0),0)) else null end,now())
  on conflict(conversation_id) do update set track_id=excluded.track_id,host_id=excluded.host_id,is_playing=excluded.is_playing,
    position_seconds=excluded.position_seconds,started_at=excluded.started_at,updated_at=now()
  returning * into saved;
  return to_jsonb(saved);
end; $$;

create or replace function public.update_room_ambience(room_id uuid,playing boolean,p_position_seconds double precision)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); saved public.ambience_sessions;
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  update public.ambience_sessions set is_playing=playing,position_seconds=greatest(coalesce(p_position_seconds,0),0),
    started_at=case when playing then now()-make_interval(secs=>greatest(coalesce(p_position_seconds,0),0)) else null end,updated_at=now()
  where conversation_id=room_id and host_id=actor returning * into saved;
  if saved.conversation_id is null then raise exception 'not_ambience_host'; end if;
  return to_jsonb(saved);
end; $$;

create or replace function public.stop_room_ambience(room_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); removed uuid;
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  delete from public.ambience_sessions where conversation_id=room_id and host_id=actor returning conversation_id into removed;
  if removed is null then raise exception 'not_ambience_host'; end if;
end; $$;

revoke all on function public.set_room_ambience(uuid,uuid,boolean,double precision),public.update_room_ambience(uuid,boolean,double precision),public.stop_room_ambience(uuid) from public,anon,authenticated;
grant execute on function public.set_room_ambience(uuid,uuid,boolean,double precision),public.update_room_ambience(uuid,boolean,double precision),public.stop_room_ambience(uuid) to authenticated;

drop policy if exists ambience_storage_owner_upload on storage.objects;
create policy ambience_storage_owner_upload on storage.objects for insert to authenticated with check(bucket_id='ambience-tracks' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists ambience_storage_owner_delete on storage.objects;
create policy ambience_storage_owner_delete on storage.objects for delete to authenticated using(bucket_id='ambience-tracks' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists ambience_storage_room_read on storage.objects;
create policy ambience_storage_room_read on storage.objects for select to authenticated using(
  bucket_id='ambience-tracks' and exists(
    select 1 from public.ambience_tracks t where t.storage_path=name and
      (t.user_id=(select auth.uid()) or exists(select 1 from public.ambience_sessions s where s.track_id=t.id and public.is_member(s.conversation_id)))
  )
);

create or replace function public.can_listen_ambience(topic text)
returns boolean language plpgsql stable security definer set search_path='' as $$
declare room_id uuid;
begin
  if topic not like 'konekt-ambience:%' then return false; end if;
  begin room_id:=split_part(topic,':',2)::uuid; exception when others then return false; end;
  return public.is_member(room_id);
end; $$;
revoke all on function public.can_listen_ambience(text) from public,anon,authenticated;
grant execute on function public.can_listen_ambience(text) to authenticated;
grant select on realtime.messages to authenticated;
drop policy if exists konekt_ambience_room_read on realtime.messages;
create policy konekt_ambience_room_read on realtime.messages for select to authenticated using(public.can_listen_ambience(realtime.topic()));

do $$ begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='ambience_sessions') then
    alter publication supabase_realtime add table public.ambience_sessions;
  end if;
end $$;

commit;
