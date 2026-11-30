begin;

alter table public.conversations
  add column if not exists photo text
  constraint conversations_photo_format check (
    photo is null or (
      left(photo, 23) = 'data:image/jpeg;base64,'
      and length(photo) <= 125000
    )
  );

create or replace function public.update_lounge_settings(
  p_room_id uuid,
  p_title text,
  p_photo text
) returns void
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
  if p_photo is not null and (
    left(p_photo, 23) <> 'data:image/jpeg;base64,'
    or length(p_photo) > 125000
  ) then raise exception 'invalid_lounge_photo'; end if;

  update public.conversations
    set title = trim(p_title), photo = p_photo
    where id = p_room_id
      and hub_kind = 'lounge'
      and owner_id = actor
      and public.is_member(id);
  if not found then raise exception 'not_lounge_owner'; end if;
end;
$$;

revoke all on function public.update_lounge_settings(uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.update_lounge_settings(uuid, text, text)
  to authenticated;

commit;
