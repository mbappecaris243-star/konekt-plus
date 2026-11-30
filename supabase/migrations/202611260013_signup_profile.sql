begin;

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
  if requested_handle !~ '^[a-z0-9_]{9,16}$' then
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
