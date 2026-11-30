begin;
alter table public.messages add column read_at timestamptz;
create function public.mark_conversation_read(room uuid) returns void language plpgsql security definer set search_path='' as $$
declare enabled boolean;
begin
 if not public.is_member(room) then raise exception 'not_a_member'; end if;
 select coalesce((preferences->'privacy'->>'readReceipts')::boolean,true) into enabled from public.profiles where id=auth.uid();
 if enabled then update public.messages set read_at=now() where conversation_id=room and sender_id<>auth.uid() and read_at is null; end if;
end; $$;
revoke all on function public.mark_conversation_read(uuid) from public,anon,authenticated;
grant execute on function public.mark_conversation_read(uuid) to authenticated;
commit;
