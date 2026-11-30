begin;

alter table public.conversations
  add column if not exists decoration jsonb not null default '{"theme":"classic","owned":["theme_classic"],"items":[]}'::jsonb;

create or replace function public.invite_hub_friend(room uuid, peer_handle text)
returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); peer uuid; a uuid; b uuid;
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  select id into peer from public.profiles where handle=ltrim(lower(trim(peer_handle)),'@') and id<>actor;
  if peer is null then raise exception 'unknown_handle'; end if;
  if not exists(select 1 from public.conversations where id=room and owner_id=actor and hub_kind='lounge') then raise exception 'not_hub_owner'; end if;
  a:=least(actor,peer); b:=greatest(actor,peer);
  if not exists(select 1 from public.friendships where first_id=a and second_id=b and accepted) then raise exception 'friend_required'; end if;
  insert into public.members(conversation_id,user_id) values(room,peer) on conflict do nothing;
end;
$$;

create or replace function public.purchase_hub_decoration(room uuid, item_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); owner uuid; current_decoration jsonb; item_cost integer; account public.profiles;
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  if item_code not in ('theme_classic','theme_lagoon','theme_sunset','theme_garden','plant_pack','neon_sign') then raise exception 'invalid_decoration'; end if;
  select owner_id,decoration into owner,current_decoration from public.conversations where id=room and hub_kind='lounge' for update;
  if owner is distinct from actor then raise exception 'not_hub_owner'; end if;
  current_decoration:=coalesce(current_decoration,'{"theme":"classic","owned":["theme_classic"],"items":[]}'::jsonb);
  if coalesce(current_decoration->'owned','[]'::jsonb) ? item_code then return current_decoration; end if;
  item_cost:=case item_code when 'theme_classic' then 0 when 'theme_lagoon' then 150 when 'theme_sunset' then 150 when 'theme_garden' then 150 when 'plant_pack' then 100 else 120 end;
  select * into account from public.profiles where id=actor for update;
  if account.credits<item_cost then raise exception 'insufficient_credits'; end if;
  if item_cost>0 then
    update public.profiles set credits=credits-item_cost where id=actor;
    insert into public.credit_entries(user_id,reference,delta)
      values(actor,'hubdecor:'||room::text||':'||item_code,-item_cost);
  end if;
  current_decoration:=jsonb_set(current_decoration,'{owned}',coalesce(current_decoration->'owned','[]'::jsonb)||to_jsonb(item_code),true);
  if item_code like 'theme_%' then current_decoration:=jsonb_set(current_decoration,'{theme}',to_jsonb(replace(item_code,'theme_','')),true);
  else current_decoration:=jsonb_set(current_decoration,'{items}',coalesce(current_decoration->'items','[]'::jsonb)||to_jsonb(item_code),true); end if;
  update public.conversations set decoration=current_decoration where id=room;
  return current_decoration;
end;
$$;

create or replace function public.set_hub_decoration(room uuid, item_code text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); owner uuid; current_decoration jsonb;
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  select owner_id,decoration into owner,current_decoration from public.conversations where id=room and hub_kind='lounge' for update;
  if owner is distinct from actor then raise exception 'not_hub_owner'; end if;
  current_decoration:=coalesce(current_decoration,'{"theme":"classic","owned":["theme_classic"],"items":[]}'::jsonb);
  if item_code is null or item_code not in ('theme_classic','theme_lagoon','theme_sunset','theme_garden','plant_pack','neon_sign')
    or not (coalesce(current_decoration->'owned','[]'::jsonb) ? item_code) then raise exception 'decoration_not_owned'; end if;
  if item_code like 'theme_%' then current_decoration:=jsonb_set(current_decoration,'{theme}',to_jsonb(replace(item_code,'theme_','')),true); end if;
  update public.conversations set decoration=current_decoration where id=room;
  return current_decoration;
end;
$$;

revoke all on function public.invite_hub_friend(uuid,text),public.purchase_hub_decoration(uuid,text),public.set_hub_decoration(uuid,text) from public,anon,authenticated;
grant execute on function public.invite_hub_friend(uuid,text),public.purchase_hub_decoration(uuid,text),public.set_hub_decoration(uuid,text) to authenticated;

commit;
