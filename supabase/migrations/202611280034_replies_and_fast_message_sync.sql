begin;

alter table public.messages
  add column if not exists reply_to uuid references public.messages(id) on delete set null;
create index if not exists messages_reply_to_idx on public.messages(reply_to) where reply_to is not null;

-- Preserve the existing send_message RPC for old clients. Replying clients use
-- this authenticated wrapper; it validates the quoted row belongs to the room.
create or replace function public.send_message_with_reply(
  message_id uuid,
  room uuid,
  content text,
  queued_offline boolean,
  attachment text,
  filename text,
  reply_to_message uuid
) returns public.messages
language plpgsql security definer set search_path='' as $$
declare sent public.messages;
begin
  if reply_to_message is not null and not exists(
    select 1 from public.messages m where m.id=reply_to_message and m.conversation_id=room
  ) then raise exception 'reply_message_unavailable'; end if;

  sent:=public.send_message(message_id,room,content,queued_offline,attachment,filename);
  update public.messages m set reply_to=reply_to_message
    where m.id=message_id and m.conversation_id=room
    returning m.* into sent;
  return sent;
end; $$;

revoke all on function public.send_message_with_reply(uuid,uuid,text,boolean,text,text,uuid) from public,anon,authenticated;
grant execute on function public.send_message_with_reply(uuid,uuid,text,boolean,text,text,uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
