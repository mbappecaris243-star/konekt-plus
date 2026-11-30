begin;
alter table public.profiles add column display_name text check (char_length(trim(display_name)) between 1 and 60);
alter table public.conversations add column direct_first uuid references public.profiles on delete cascade,
  add column direct_second uuid references public.profiles on delete cascade,
  add constraint direct_pair check ((direct_first is null and direct_second is null) or
    (direct_first is not null and direct_second is not null and direct_first < direct_second));
create unique index unique_direct_room on public.conversations(direct_first,direct_second,category) where direct_first is not null;

create or replace function public.bootstrap_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.profiles(id,handle,display_name)
    values(new.id,'k_' || left(replace(new.id::text,'-',''),22),nullif(left(trim(new.raw_user_meta_data->>'display_name'),60),''));
  insert into public.credit_entries(user_id,reference,delta) values(new.id,'welcome',200);
  return new;
end; $$;
update public.profiles p set display_name=nullif(left(trim(u.raw_user_meta_data->>'display_name'),60),'')
  from auth.users u where u.id=p.id and p.display_name is null;

create function public.set_display_name(label text) returns void language plpgsql security definer set search_path='' as $$
begin
  if auth.uid() is null or label is null or char_length(trim(label)) not between 1 and 60 then raise exception 'invalid_display_name'; end if;
  update public.profiles set display_name=trim(label) where id=auth.uid();
end; $$;

create function public.find_people(term text) returns table(handle text,display_name text)
language sql stable security definer set search_path='' as $$
  select p.handle,p.display_name from public.profiles p
  where auth.uid() is not null and p.id<>auth.uid() and char_length(trim(term)) between 2 and 60
    and (p.handle=lower(trim(term)) or strpos(lower(p.display_name),lower(trim(term)))>0)
  order by (p.handle=lower(trim(term))) desc,(lower(p.display_name)=lower(trim(term))) desc,p.display_name nulls last,p.handle
  limit 20;
$$;
create function public.open_direct(peer_handle text,kind text) returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); peer uuid; room uuid; a uuid; b uuid;
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  select id into peer from public.profiles where handle=lower(trim(peer_handle)) and id<>actor;
  if peer is null then raise exception 'unknown_handle'; end if;
  a:=least(actor,peer); b:=greatest(actor,peer);
  insert into public.conversations(title,category,direct_first,direct_second) values('Discussion',kind,a,b)
    on conflict(direct_first,direct_second,category) where direct_first is not null do nothing returning id into room;
  if room is null then
    select id into room from public.conversations where direct_first=a and direct_second=b and category=kind;
  else
    insert into public.members values(room,actor),(room,peer);
  end if;
  return room;
end; $$;
create function public.direct_people() returns table(room_id uuid,handle text,display_name text)
language sql stable security definer set search_path='' as $$
  select c.id,p.handle,p.display_name from public.conversations c
  join public.profiles p on p.id=case when c.direct_first=auth.uid() then c.direct_second else c.direct_first end
  where auth.uid() in (c.direct_first,c.direct_second) and public.is_member(c.id);
$$;
revoke execute on function public.set_display_name(text),public.find_people(text),public.open_direct(text,text),public.direct_people() from public,anon,authenticated;
grant execute on function public.set_display_name(text),public.find_people(text),public.open_direct(text,text),public.direct_people() to authenticated;
commit;

