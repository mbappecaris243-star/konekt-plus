begin;

create table if not exists public.conversation_reads (
  user_id uuid not null references public.profiles(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (user_id, conversation_id)
);
-- Existing conversations start as read so rollout does not flood the inbox
-- with messages from before unread tracking was enabled.
insert into public.conversation_reads(user_id, conversation_id, last_read_at)
  select user_id, conversation_id, now() from public.members
  on conflict (user_id, conversation_id) do nothing;

create or replace function public.initialize_conversation_read_marker()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.conversation_reads(user_id, conversation_id, last_read_at)
    values(new.user_id, new.conversation_id, clock_timestamp())
    on conflict (user_id, conversation_id) do nothing;
  return new;
end;
$$;
drop trigger if exists initialize_conversation_read_marker on public.members;
create trigger initialize_conversation_read_marker
  after insert on public.members
  for each row execute function public.initialize_conversation_read_marker();
revoke all on function public.initialize_conversation_read_marker() from public, anon, authenticated;
alter table public.conversation_reads enable row level security;
revoke all on public.conversation_reads from public, anon, authenticated;
grant select on public.conversation_reads to authenticated;
drop policy if exists own_conversation_reads on public.conversation_reads;
create policy own_conversation_reads on public.conversation_reads
  for select to authenticated
  using (user_id = (select auth.uid()) and public.is_member(conversation_id));

create or replace function public.mark_conversation_read(room uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); receipts_enabled boolean;
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  if not public.is_member(room) then raise exception 'not_a_member'; end if;

  insert into public.conversation_reads(user_id, conversation_id, last_read_at)
    values(actor, room, clock_timestamp())
    on conflict (user_id, conversation_id)
    do update set last_read_at = excluded.last_read_at;

  select coalesce((preferences->'privacy'->>'readReceipts')::boolean, true)
    into receipts_enabled from public.profiles where id = actor;
  if receipts_enabled then
    update public.messages set read_at = now()
      where conversation_id = room and sender_id <> actor and read_at is null;
  end if;
end;
$$;

revoke all on function public.mark_conversation_read(uuid) from public, anon, authenticated;
grant execute on function public.mark_conversation_read(uuid) to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'conversation_reads'
  ) then
    alter publication supabase_realtime add table public.conversation_reads;
  end if;
end;
$$;

commit;
