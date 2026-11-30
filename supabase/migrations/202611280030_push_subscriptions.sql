begin;

create table if not exists public.push_subscriptions (
  endpoint text primary key check (length(endpoint) between 1 and 2048),
  user_id uuid not null references auth.users(id) on delete cascade,
  subscription jsonb not null check (jsonb_typeof(subscription) = 'object'),
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_id on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions to authenticated;
drop policy if exists push_subscriptions_self on public.push_subscriptions;
create policy push_subscriptions_self on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create or replace function public.register_push_subscription(p_endpoint text, p_subscription jsonb, p_user_agent text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid();
begin
  if actor is null or nullif(trim(p_endpoint),'') is null or length(p_endpoint)>2048 or coalesce(jsonb_typeof(p_subscription)<>'object',true) then
    raise exception 'invalid_push_subscription';
  end if;
  -- One browser endpoint belongs to only the currently authenticated account.
  delete from public.push_subscriptions where endpoint=p_endpoint and user_id<>actor;
  insert into public.push_subscriptions(endpoint,user_id,subscription,user_agent,updated_at)
  values(p_endpoint,actor,p_subscription,left(p_user_agent,500),now())
  on conflict(endpoint) do update set subscription=excluded.subscription,user_agent=excluded.user_agent,updated_at=now()
    where public.push_subscriptions.user_id=actor;
end; $$;
revoke all on function public.register_push_subscription(text,jsonb,text) from public,anon,authenticated;
grant execute on function public.register_push_subscription(text,jsonb,text) to authenticated;

commit;
