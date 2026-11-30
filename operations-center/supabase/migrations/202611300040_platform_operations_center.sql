create table if not exists public.platform_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  alert_email text,
  created_at timestamptz not null default now()
);

create table if not exists public.system_incidents (
  id uuid primary key default gen_random_uuid(),
  component text not null,
  status text not null check (status in ('open','resolved')),
  details text not null default '',
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index if not exists system_incidents_one_open_component
  on public.system_incidents(component) where status = 'open';

create table if not exists public.system_health_checks (
  id bigint generated always as identity primary key,
  component text not null,
  status text not null check (status in ('operational','outage')),
  details text not null default '',
  latency_ms integer,
  checked_at timestamptz not null default now()
);
create index if not exists system_health_checks_checked_at_idx on public.system_health_checks(checked_at desc);

create table if not exists public.client_diagnostics (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  area text not null,
  code text not null,
  message text not null,
  created_at timestamptz not null default now()
);
create index if not exists client_diagnostics_created_at_idx on public.client_diagnostics(created_at desc);

alter table public.platform_admins enable row level security;
alter table public.system_incidents enable row level security;
alter table public.system_health_checks enable row level security;
alter table public.client_diagnostics enable row level security;

create or replace function public.is_platform_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins a where a.user_id = (select auth.uid()))
$$;
revoke all on function public.is_platform_admin() from public;
grant execute on function public.is_platform_admin() to authenticated;

create policy "platform admins read admin roster" on public.platform_admins for select to authenticated using (public.is_platform_admin());
create policy "platform admins manage incidents" on public.system_incidents for all to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());
create policy "platform admins read health checks" on public.system_health_checks for select to authenticated using (public.is_platform_admin());
create policy "platform admins read diagnostics" on public.client_diagnostics for select to authenticated using (public.is_platform_admin());
create policy "authenticated users submit own diagnostics" on public.client_diagnostics for insert to authenticated with check (user_id = (select auth.uid()));
grant select on public.platform_admins, public.system_incidents, public.system_health_checks, public.client_diagnostics to authenticated;
grant insert on public.client_diagnostics to authenticated;

create or replace function public.admin_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_platform_admin() then raise exception 'admin access required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'open_incidents', (select count(*) from public.system_incidents where status = 'open'),
    'diagnostics_24h', (select count(*) from public.client_diagnostics where created_at > now() - interval '24 hours'),
    'latest_check', (select max(checked_at) from public.system_health_checks)
  );
end $$;
revoke all on function public.admin_overview() from public;
grant execute on function public.admin_overview() to authenticated;

create or replace function public.record_health_check(p_component text, p_status text, p_details text, p_latency_ms integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare incident_id uuid; created boolean := false;
begin
  if not public.is_platform_admin() then raise exception 'admin access required' using errcode = '42501'; end if;
  if p_component not in ('web','database','auth','storage','realtime') or p_status not in ('operational','outage') then
    raise exception 'invalid health check';
  end if;
  insert into public.system_health_checks(component,status,details,latency_ms)
  values (p_component,p_status,left(coalesce(p_details,''),300),greatest(0,least(coalesce(p_latency_ms,0),600000)));
  if p_status = 'outage' then
    insert into public.system_incidents(component,status,details) values(p_component,'open',left(coalesce(p_details,''),300))
    on conflict (component) where status = 'open' do update set details = excluded.details
    returning id, (xmax = 0) into incident_id, created;
  else
    update public.system_incidents set status='resolved',resolved_at=now()
      where component=p_component and status='open' returning id into incident_id;
  end if;
  return jsonb_build_object('incident_id',incident_id,'created_incident',created);
end $$;
revoke all on function public.record_health_check(text,text,text,integer) from public;
grant execute on function public.record_health_check(text,text,text,integer) to authenticated;

create or replace function public.report_client_diagnostic(p_area text,p_code text,p_message text)
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'authentication required' using errcode = '42501'; end if;
  if (select count(*) from public.client_diagnostics where user_id=uid and created_at>now()-interval '10 minutes') >= 10 then
    raise exception 'diagnostic rate limit reached';
  end if;
  insert into public.client_diagnostics(user_id,area,code,message)
  values(uid,left(coalesce(p_area,'app'),80),left(coalesce(p_code,'client_error'),100),left(coalesce(p_message,''),500));
end $$;
revoke all on function public.report_client_diagnostic(text,text,text) from public;
grant execute on function public.report_client_diagnostic(text,text,text) to authenticated;
