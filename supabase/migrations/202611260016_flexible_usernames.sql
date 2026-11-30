begin;

-- Usernames may be any trimmed text up to 60 characters; uniqueness remains enforced.
alter table public.profiles drop constraint if exists profiles_handle_check;
alter table public.profiles add constraint profiles_handle_check
  check (char_length(trim(handle)) between 1 and 60);

create or replace function public.set_username(username text)
returns text
language plpgsql
security definer
set search_path=''
as $$
declare
  actor uuid := auth.uid();
  normalized text := lower(trim(username));
begin
  if actor is null then raise exception 'not_signed_in'; end if;
  if normalized is null or char_length(normalized) not between 1 and 60 then
    raise exception 'invalid_username';
  end if;
  update public.profiles set handle=normalized where id=actor;
  return normalized;
exception when unique_violation then
  raise exception 'username_taken';
end;
$$;

create or replace function public.bootstrap_profile()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare
  requested_handle text := lower(trim(coalesce(new.raw_user_meta_data->>'username','')));
  requested_name text := nullif(left(trim(new.raw_user_meta_data->>'display_name'),60),'');
  requested_avatar jsonb := new.raw_user_meta_data->'avatar';
  profile_preferences jsonb := '{}'::jsonb;
begin
  if requested_handle is null or char_length(requested_handle) not between 1 and 60 then
    requested_handle := 'k_' || left(replace(new.id::text,'-',''),22);
  end if;
  if jsonb_typeof(requested_avatar) = 'object' then
    profile_preferences := jsonb_build_object('avatar',requested_avatar);
  end if;
  insert into public.profiles(id,handle,display_name,preferences)
    values(new.id,requested_handle,requested_name,profile_preferences);
  insert into public.credit_entries(user_id,reference,delta)
    values(new.id,'welcome',200);
  return new;
end;
$$;

commit;
