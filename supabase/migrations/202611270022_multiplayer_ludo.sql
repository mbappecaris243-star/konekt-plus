begin;

create table if not exists public.ludo_games (
  conversation_id uuid primary key references public.conversations(id) on delete cascade,
  host_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'playing' check(status in ('playing','finished')),
  player_ids uuid[] not null,
  player_count integer not null check(player_count between 2 and 4),
  game_state jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.ludo_games enable row level security;
drop policy if exists ludo_games_member_read on public.ludo_games;
create policy ludo_games_member_read on public.ludo_games
  for select to authenticated using(public.is_member(conversation_id));
grant select on public.ludo_games to authenticated;

create or replace function public.list_ludo_room_invites(p_room_id uuid)
returns table(handle text,display_name text,status text,invite_id uuid,user_id uuid)
language sql stable security definer set search_path='' as $$
  select p.handle,p.display_name,i.status,i.id,i.invitee_id
  from public.game_invites i join public.profiles p on p.id=i.invitee_id
  where i.conversation_id=p_room_id and i.inviter_id=auth.uid() and public.is_member(p_room_id)
    and i.status in ('pending','accepted') order by i.created_at;
$$;

create or replace function public.start_ludo_game(p_room_id uuid,p_player_count integer)
returns public.ludo_games language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); ids uuid[]; saved public.ludo_games;
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  if p_player_count not between 2 and 4 then raise exception 'invalid_player_count'; end if;
  if not public.is_member(p_room_id) or not exists(select 1 from public.conversations where id=p_room_id and hub_kind='lounge') then raise exception 'not_lounge_member'; end if;
  if exists(select 1 from public.ludo_games where conversation_id=p_room_id and host_id<>actor and status='playing') then raise exception 'game_already_running'; end if;
  select array[actor]::uuid[] || coalesce(array_agg(i.invitee_id order by i.responded_at,i.created_at),array[]::uuid[])
    into ids from public.game_invites i
    where i.conversation_id=p_room_id and i.inviter_id=actor and i.status='accepted';
  ids:=ids[1:least(coalesce(array_length(ids,1),1),p_player_count)];
  if coalesce(array_length(ids,1),0)<2 then raise exception 'need_one_ready_friend'; end if;
  insert into public.ludo_games(conversation_id,host_id,status,player_ids,player_count,game_state,updated_at)
  values(p_room_id,actor,'playing',ids,array_length(ids,1),jsonb_build_object(
    'tokens',jsonb_build_array(jsonb_build_array(-1,-1,-1,-1),jsonb_build_array(-1,-1,-1,-1),jsonb_build_array(-1,-1,-1,-1),jsonb_build_array(-1,-1,-1,-1)),
    'turn',0,'die',null,'winner',-1,'status','À toi de jouer. Lance le dé.'
  ),now())
  on conflict(conversation_id) do update set host_id=excluded.host_id,status='playing',player_ids=excluded.player_ids,
    player_count=excluded.player_count,game_state=excluded.game_state,updated_at=now()
  returning * into saved;
  return saved;
end; $$;

create or replace function public.update_ludo_game(p_room_id uuid,p_expected timestamptz,p_game_state jsonb)
returns public.ludo_games language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); current_game public.ludo_games; seat integer; saved public.ludo_games;
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  select * into current_game from public.ludo_games where conversation_id=p_room_id for update;
  if current_game.conversation_id is null or current_game.status<>'playing' then raise exception 'game_unavailable'; end if;
  seat:=array_position(current_game.player_ids,actor)-1;
  if seat<0 or seat is null then raise exception 'not_game_player'; end if;
  if coalesce((current_game.game_state->>'turn')::integer,-1)<>seat then raise exception 'not_your_turn'; end if;
  if current_game.updated_at<>p_expected then raise exception 'game_state_changed'; end if;
  if jsonb_typeof(p_game_state)<>'object' or jsonb_typeof(p_game_state->'tokens')<>'array' then raise exception 'invalid_game_state'; end if;
  update public.ludo_games set game_state=p_game_state,updated_at=now(),status=case when coalesce((p_game_state->>'winner')::integer,-1)>=0 then 'finished' else 'playing' end
    where conversation_id=p_room_id returning * into saved;
  return saved;
end; $$;

revoke all on function public.list_ludo_room_invites(uuid),public.start_ludo_game(uuid,integer),public.update_ludo_game(uuid,timestamptz,jsonb) from public,anon,authenticated;
grant execute on function public.list_ludo_room_invites(uuid),public.start_ludo_game(uuid,integer),public.update_ludo_game(uuid,timestamptz,jsonb) to authenticated;

do $$ begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='ludo_games') then
    alter publication supabase_realtime add table public.ludo_games;
  end if;
end $$;

commit;
