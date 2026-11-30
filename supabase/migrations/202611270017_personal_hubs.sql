begin;

alter table public.conversations
  add column if not exists owner_id uuid references public.profiles(id) on delete set null;

create or replace function public.create_hub(label text, mode text, handles text[])
returns uuid language plpgsql security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  room uuid;
  peers text[] := coalesce(handles, array[]::text[]);
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  if mode not in ('work','lounge') then raise exception 'invalid_hub_mode'; end if;
  if char_length(trim(coalesce(label,''))) not between 1 and 80 then raise exception 'invalid_hub_name'; end if;

  if cardinality(peers)=0 then
    if mode<>'lounge' then raise exception 'invalid_members'; end if;
    insert into public.conversations(title,category,hub_kind,owner_id)
      values(trim(label),'personal','lounge',actor) returning id into room;
    insert into public.members(conversation_id,user_id) values(room,actor);
    return room;
  end if;

  room := public.open_conversation(label,case when mode='work' then 'work' else 'personal' end,peers);
  update public.conversations set hub_kind=mode,owner_id=actor where id=room;
  return room;
end;
$$;

create or replace function public.ensure_personal_hub()
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid := auth.uid(); room uuid;
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text || ':personal-hub',0));
  select c.id into room
    from public.conversations c
    where c.owner_id=actor and c.hub_kind='lounge' and c.title='Salon Konekt+'
    order by c.created_at,c.id limit 1;
  if room is null then
    insert into public.conversations(title,category,hub_kind,owner_id)
      values('Salon Konekt+','personal','lounge',actor) returning id into room;
    insert into public.members(conversation_id,user_id) values(room,actor);
  end if;
  return room;
end;
$$;

revoke all on function public.ensure_personal_hub() from public,anon,authenticated;
grant execute on function public.ensure_personal_hub() to authenticated;

commit;

