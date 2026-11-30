-- Private device tokens for native Android/iOS push registration.
create table public.native_push_devices (
  token text primary key check (length(token) between 32 and 4096),
  user_id uuid not null references public.profiles(id) on delete cascade,
  platform text not null check (platform in ('android','ios')),
  device_label text not null default '',
  updated_at timestamptz not null default now()
);
create index native_push_devices_user_id on public.native_push_devices(user_id);
alter table public.native_push_devices enable row level security;
revoke all on public.native_push_devices from public,anon,authenticated;

create or replace function public.register_native_push_device(p_token text,p_platform text,p_device_label text default '')
returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare actor uuid:=auth.uid();
begin
  if actor is null then raise exception 'not_authenticated'; end if;
  if p_platform not in ('android','ios') then raise exception 'unsupported_platform'; end if;
  if p_token is null or length(p_token)<32 or length(p_token)>4096 then raise exception 'invalid_push_token'; end if;
  insert into public.native_push_devices(token,user_id,platform,device_label,updated_at)
  values(p_token,actor,p_platform,left(coalesce(p_device_label,''),180),now())
  on conflict(token) do update set user_id=excluded.user_id,platform=excluded.platform,device_label=excluded.device_label,updated_at=now();
end $$;
revoke all on function public.register_native_push_device(text,text,text) from public,anon,authenticated;
grant execute on function public.register_native_push_device(text,text,text) to authenticated;

create or replace function public.remove_native_push_device(p_token text)
returns void language sql security definer set search_path=public,pg_temp as $$
  delete from public.native_push_devices where token=p_token and user_id=auth.uid();
$$;
revoke all on function public.remove_native_push_device(text) from public,anon,authenticated;
grant execute on function public.remove_native_push_device(text) to authenticated;
