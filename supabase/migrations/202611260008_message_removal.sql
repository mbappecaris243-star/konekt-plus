begin;
create table public.hidden_messages(user_id uuid not null default auth.uid() references public.profiles on delete cascade,message_id uuid not null references public.messages on delete cascade,primary key(user_id,message_id));
create table public.hidden_conversations(user_id uuid not null default auth.uid() references public.profiles on delete cascade,conversation_id uuid not null references public.conversations on delete cascade,primary key(user_id,conversation_id));
alter table public.hidden_messages enable row level security;
alter table public.hidden_conversations enable row level security;
revoke all on public.hidden_messages,public.hidden_conversations from public,anon,authenticated;
grant select on public.hidden_messages,public.hidden_conversations to authenticated;
create policy own_hidden_messages on public.hidden_messages for select to authenticated using(user_id=(select auth.uid()));
create policy own_hidden_conversations on public.hidden_conversations for select to authenticated using(user_id=(select auth.uid()));
create function public.hide_message(message uuid) returns void language plpgsql security definer set search_path='' as $$
declare room uuid;
begin select conversation_id into room from public.messages where id=message;
 if room is null or not public.is_member(room) then raise exception 'message_unavailable'; end if;
 insert into public.hidden_messages(user_id,message_id) values(auth.uid(),message) on conflict do nothing;
end; $$;
create function public.delete_message_everyone(message uuid) returns void language plpgsql security definer set search_path='' as $$
declare author uuid; room uuid;
begin select sender_id,conversation_id into author,room from public.messages where id=message for update;
 if room is null or author<>auth.uid() or not public.is_member(room) then raise exception 'delete_forbidden'; end if;
 delete from public.messages where id=message;
end; $$;
create function public.hide_conversation(room uuid) returns void language plpgsql security definer set search_path='' as $$
begin if not public.is_member(room) then raise exception 'conversation_unavailable'; end if;
 insert into public.hidden_conversations(user_id,conversation_id) values(auth.uid(),room) on conflict do nothing;
end; $$;
revoke execute on function public.hide_message(uuid),public.delete_message_everyone(uuid),public.hide_conversation(uuid) from public,anon,authenticated;
grant execute on function public.hide_message(uuid),public.delete_message_everyone(uuid),public.hide_conversation(uuid) to authenticated;
commit;
