-- Distinguish Firebase Android tokens, APNs alert tokens and PushKit VoIP tokens.
alter table public.native_push_devices
  add column if not exists token_type text not null default 'fcm'
  check (token_type in ('fcm','apns','apns_voip'));

create index if not exists native_push_devices_delivery
  on public.native_push_devices(user_id, platform, token_type, updated_at desc);

create or replace function public.register_native_push_device(
  p_token text, p_platform text, p_device_label text default ''
) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare actor uuid:=auth.uid(); kind text;
begin
  if actor is null then raise exception 'not_authenticated'; end if;
  if p_platform not in ('android','ios') then raise exception 'unsupported_platform'; end if;
  if p_token is null or length(p_token)<32 or length(p_token)>4096 then raise exception 'invalid_push_token'; end if;
  kind:=case when p_platform='android' then 'fcm' else 'apns' end;
  insert into public.native_push_devices(token,user_id,platform,device_label,token_type,updated_at)
  values(p_token,actor,p_platform,left(coalesce(p_device_label,''),180),kind,now())
  on conflict(token) do update set user_id=excluded.user_id,platform=excluded.platform,
    device_label=excluded.device_label,token_type=excluded.token_type,updated_at=now();
end $$;
revoke all on function public.register_native_push_device(text,text,text) from public,anon,authenticated;
grant execute on function public.register_native_push_device(text,text,text) to authenticated;

create or replace function public.register_native_push_device(
  p_token text, p_platform text, p_device_label text, p_token_type text
) returns void language plpgsql security definer set search_path=public,pg_temp as $$
declare actor uuid:=auth.uid();
begin
  if actor is null then raise exception 'not_authenticated'; end if;
  if p_platform not in ('android','ios') then raise exception 'unsupported_platform'; end if;
  if (p_platform='android' and p_token_type<>'fcm') or
     (p_platform='ios' and p_token_type not in ('apns','apns_voip')) then raise exception 'invalid_push_token_type'; end if;
  if p_token is null or length(p_token)<32 or length(p_token)>4096 then raise exception 'invalid_push_token'; end if;
  insert into public.native_push_devices(token,user_id,platform,device_label,token_type,updated_at)
  values(p_token,actor,p_platform,left(coalesce(p_device_label,''),180),p_token_type,now())
  on conflict(token) do update set user_id=excluded.user_id,platform=excluded.platform,
    device_label=excluded.device_label,token_type=excluded.token_type,updated_at=now();
end $$;
revoke all on function public.register_native_push_device(text,text,text,text) from public,anon,authenticated;
grant execute on function public.register_native_push_device(text,text,text,text) to authenticated;

-- Provider acceptance and device receipt/UI display are separate, auditable states.
create table if not exists public.native_call_delivery_events (
  id bigint generated always as identity primary key,
  call_id uuid not null references public.call_sessions(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  device_token_hash text not null,
  platform text not null check (platform in ('android','ios')),
  token_type text not null check (token_type in ('fcm','apns','apns_voip')),
  event_type text not null check (event_type in ('provider_accepted','provider_rejected','device_received','call_ui_shown','accepted','declined','expired','cancelled')),
  provider_code text,
  occurred_at timestamptz not null default now()
);
create index if not exists native_call_delivery_events_call on public.native_call_delivery_events(call_id,occurred_at desc);
alter table public.native_call_delivery_events enable row level security;
revoke all on public.native_call_delivery_events from public,anon,authenticated;
