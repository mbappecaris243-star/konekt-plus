begin;

-- Rename a lounge through a narrowly scoped RPC; members cannot change titles.
create or replace function public.rename_lounge(p_room_id uuid, p_title text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare actor uuid := auth.uid();
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  if char_length(trim(coalesce(p_title, ''))) not between 1 and 80 then
    raise exception 'invalid_lounge_name';
  end if;

  update public.conversations
    set title = trim(p_title)
    where id = p_room_id
      and hub_kind = 'lounge'
      and owner_id = actor
      and public.is_member(id);
  if not found then raise exception 'not_lounge_owner'; end if;
end;
$$;

revoke all on function public.rename_lounge(uuid, text) from public, anon, authenticated;
grant execute on function public.rename_lounge(uuid, text) to authenticated;

-- Required for immediate title refresh in connected salon clients.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'conversations'
  ) then
    alter publication supabase_realtime add table public.conversations;
  end if;
end;
$$;

commit;
