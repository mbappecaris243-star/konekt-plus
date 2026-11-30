begin;

alter table public.messages
  add column if not exists message_type text not null default 'text';
alter table public.messages
  drop constraint if exists messages_message_type_check;
alter table public.messages
  add constraint messages_message_type_check check(message_type in ('text','missed_call'));

create or replace function public.record_missed_call(p_room_id uuid,p_call_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
  actor uuid:=auth.uid();
  author_name text;
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  if p_call_id is null then raise exception 'invalid_call_id'; end if;
  if not public.is_member(p_room_id) then raise exception 'not_a_member'; end if;
  if not exists(
    select 1 from public.conversations c
    where c.id=p_room_id and c.direct_first is not null
      and actor in (c.direct_first,c.direct_second)
  ) then raise exception 'direct_conversation_required'; end if;
  select coalesce(display_name,handle) into author_name from public.profiles where id=actor;
  insert into public.messages(id,conversation_id,sender_id,sender_name,body,cost,message_type)
    values(p_call_id,p_room_id,actor,coalesce(author_name,'Konekt+'),'Appel manqué',0,'missed_call')
    on conflict (id) do nothing;
end;
$$;

revoke all on function public.record_missed_call(uuid,uuid) from public,anon,authenticated;
grant execute on function public.record_missed_call(uuid,uuid) to authenticated;

commit;
