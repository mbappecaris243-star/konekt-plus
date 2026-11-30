begin;
create function public.can_signal_call(topic text) returns boolean language plpgsql stable security definer set search_path='' as $$
declare room_id uuid;
begin
 if topic not like 'konekt-call:%' then return false; end if;
 begin room_id:=split_part(topic,':',2)::uuid; exception when others then return false; end;
 return public.is_member(room_id);
end; $$;
revoke all on function public.can_signal_call(text) from public,anon,authenticated;
grant execute on function public.can_signal_call(text) to authenticated;
grant select,insert on realtime.messages to authenticated;
create policy konekt_call_members_read on realtime.messages for select to authenticated using(public.can_signal_call(realtime.topic()));
create policy konekt_call_members_send on realtime.messages for insert to authenticated with check(public.can_signal_call(realtime.topic()));
commit;
