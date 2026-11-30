-- Shared, real-time message reactions and one pinned message per conversation.
-- Bookmarks are private to the authenticated user.
create table public.message_reactions (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  emoji text not null check (length(emoji) between 1 and 16),
  created_at timestamptz not null default now(),
  primary key (message_id,user_id,emoji)
);

create table public.message_bookmarks (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (message_id,user_id)
);

create table public.pinned_messages (
  conversation_id uuid primary key references public.conversations(id) on delete cascade,
  message_id uuid not null unique references public.messages(id) on delete cascade,
  pinned_by uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.message_reactions enable row level security;
alter table public.message_bookmarks enable row level security;
alter table public.pinned_messages enable row level security;

revoke all on public.message_reactions,public.message_bookmarks,public.pinned_messages from public,anon,authenticated;
grant select,insert,delete on public.message_reactions to authenticated;
grant select,insert,delete on public.message_bookmarks to authenticated;
grant select,insert,update,delete on public.pinned_messages to authenticated;

create policy message_reactions_read on public.message_reactions for select to authenticated
  using (exists(select 1 from public.messages m where m.id=message_reactions.message_id and public.is_member(m.conversation_id)));
create policy message_reactions_insert on public.message_reactions for insert to authenticated
  with check (user_id=(select auth.uid()) and exists(select 1 from public.messages m where m.id=message_reactions.message_id and public.is_member(m.conversation_id)));
create policy message_reactions_delete on public.message_reactions for delete to authenticated
  using (user_id=(select auth.uid()) and exists(select 1 from public.messages m where m.id=message_reactions.message_id and public.is_member(m.conversation_id)));

create policy message_bookmarks_read on public.message_bookmarks for select to authenticated
  using (user_id=(select auth.uid()) and exists(select 1 from public.messages m where m.id=message_bookmarks.message_id and public.is_member(m.conversation_id)));
create policy message_bookmarks_insert on public.message_bookmarks for insert to authenticated
  with check (user_id=(select auth.uid()) and exists(select 1 from public.messages m where m.id=message_bookmarks.message_id and public.is_member(m.conversation_id)));
create policy message_bookmarks_delete on public.message_bookmarks for delete to authenticated
  using (user_id=(select auth.uid()));

create policy pinned_messages_read on public.pinned_messages for select to authenticated
  using (public.is_member(conversation_id));
create policy pinned_messages_insert on public.pinned_messages for insert to authenticated
  with check (pinned_by=(select auth.uid()) and public.is_member(conversation_id)
    and exists(select 1 from public.messages m where m.id=pinned_messages.message_id and m.conversation_id=pinned_messages.conversation_id));
create policy pinned_messages_update on public.pinned_messages for update to authenticated
  using (public.is_member(conversation_id))
  with check (pinned_by=(select auth.uid()) and public.is_member(conversation_id)
    and exists(select 1 from public.messages m where m.id=pinned_messages.message_id and m.conversation_id=pinned_messages.conversation_id));
create policy pinned_messages_delete on public.pinned_messages for delete to authenticated
  using (public.is_member(conversation_id));

alter publication supabase_realtime add table public.message_reactions,public.message_bookmarks,public.pinned_messages;
