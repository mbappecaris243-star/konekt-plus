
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

