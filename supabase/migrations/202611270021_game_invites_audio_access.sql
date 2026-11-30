begin;

-- Keep uploaded audio private; authorize the owner and explicitly authorize
-- authenticated Storage API reads used by signed URLs and resumable uploads.
grant select, insert, update, delete on storage.objects to authenticated;

drop policy if exists ambience_storage_owner_read on storage.objects;
create policy ambience_storage_owner_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'ambience-tracks'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists ambience_storage_owner_update on storage.objects;
create policy ambience_storage_owner_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'ambience-tracks'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'ambience-tracks'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create table if not exists public.game_invites (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  inviter_id uuid not null references auth.users(id) on delete cascade,
  invitee_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','rejected')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (inviter_id <> invitee_id)
);

create unique index if not exists game_invites_one_pending_per_room
  on public.game_invites(conversation_id, invitee_id) where status = 'pending';
create index if not exists game_invites_inbox
  on public.game_invites(invitee_id, created_at desc) where status = 'pending';

alter table public.game_invites enable row level security;
drop policy if exists game_invites_participant_read on public.game_invites;
create policy game_invites_participant_read on public.game_invites
  for select to authenticated
  using (inviter_id = (select auth.uid()) or invitee_id = (select auth.uid()));
grant select on public.game_invites to authenticated;

create or replace function public.send_game_invite(p_room_id uuid, p_peer_handle text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  peer uuid;
  saved public.game_invites;
  a uuid;
  b uuid;
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  if not public.is_member(p_room_id) or not exists (
    select 1 from public.conversations where id = p_room_id and hub_kind = 'lounge'
  ) then raise exception 'not_lounge_member'; end if;

  select id into peer from public.profiles
    where handle = ltrim(lower(trim(p_peer_handle)), '@') and id <> actor;
  if peer is null then raise exception 'unknown_handle'; end if;
  a := least(actor, peer);
  b := greatest(actor, peer);
  if not exists (
    select 1 from public.friendships
    where first_id = a and second_id = b and accepted
  ) then raise exception 'friend_required'; end if;

  insert into public.game_invites(conversation_id, inviter_id, invitee_id)
  values (p_room_id, actor, peer)
  on conflict (conversation_id, invitee_id) where status = 'pending'
  do update set inviter_id = excluded.inviter_id, created_at = now()
  returning * into saved;
  return to_jsonb(saved);
end;
$$;

create or replace function public.answer_game_invite(p_invite_id uuid, p_decision text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  saved public.game_invites;
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  if p_decision not in ('accepted','rejected') then raise exception 'invalid_decision'; end if;
  update public.game_invites
    set status = p_decision, responded_at = now()
    where id = p_invite_id and invitee_id = actor and status = 'pending'
    returning * into saved;
  if saved.id is null then raise exception 'invitation_unavailable'; end if;
  if p_decision = 'accepted' then
    insert into public.members(conversation_id, user_id)
      values (saved.conversation_id, actor) on conflict do nothing;
  end if;
  return to_jsonb(saved);
end;
$$;

create or replace function public.list_game_invites()
returns table(invite_id uuid, room_id uuid, room_title text, inviter_handle text,
              inviter_name text, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select i.id, i.conversation_id, c.title, p.handle, p.display_name, i.created_at
  from public.game_invites i
  join public.conversations c on c.id = i.conversation_id
  join public.profiles p on p.id = i.inviter_id
  where i.invitee_id = auth.uid() and i.status = 'pending'
  order by i.created_at desc;
$$;

revoke all on function public.send_game_invite(uuid,text),
  public.answer_game_invite(uuid,text), public.list_game_invites()
  from public, anon, authenticated;
grant execute on function public.send_game_invite(uuid,text),
  public.answer_game_invite(uuid,text), public.list_game_invites()
  to authenticated;

do $$ begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'game_invites'
  ) then
    alter publication supabase_realtime add table public.game_invites;
  end if;
end $$;

commit;
