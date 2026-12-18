create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  device_hash text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  active boolean not null default true,
  expired_at timestamptz
);

create index push_active_subscription_ids on public.push_subscriptions (id) where active;

create table public.push_notifications (
  id uuid primary key,
  event_key text unique,
  title text not null check (char_length(title) between 1 and 100),
  body text not null check (char_length(body) between 1 and 320),
  url text,
  image text,
  icon text,
  actions jsonb not null default '[]',
  status text not null default 'draft' check (status in ('draft', 'scheduled', 'sending', 'sent', 'partial', 'failed', 'cancelled')),
  target_subscription_id uuid,
  created_at timestamptz not null default now(),
  scheduled_at timestamptz,
  started_at timestamptz,
  sent_at timestamptz,
  recipients integer not null default 0,
  accepted integer not null default 0,
  failed integer not null default 0,
  expired integer not null default 0,
  unknown integer not null default 0,
  cursor_id uuid,
  lease_id uuid,
  lease_until timestamptz,
  in_flight integer not null default 0
);

create index push_notifications_due on public.push_notifications (scheduled_at)
  where status in ('scheduled', 'sending');

create table public.push_rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null default 1,
  primary key (bucket, window_start)
);

alter table public.push_subscriptions enable row level security;
alter table public.push_notifications enable row level security;
alter table public.push_rate_limits enable row level security;
revoke all on public.push_subscriptions, public.push_notifications, public.push_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions, public.push_notifications, public.push_rate_limits to service_role;

create function public.take_push_quota(p_bucket text, p_limit integer, p_minutes integer)
returns boolean language plpgsql set search_path = '' as $$
declare
  bucket_start timestamptz := date_bin(make_interval(mins => p_minutes), now(), '2000-01-01 UTC'::timestamptz);
  hit_count integer;
begin
  insert into public.push_rate_limits as limits (bucket, window_start)
  values (p_bucket, bucket_start)
  on conflict (bucket, window_start) do update set hits = limits.hits + 1
    where limits.hits < p_limit
  returning hits into hit_count;
  return hit_count is not null;
end;
$$;

create function public.take_push_registration_quota(p_device text)
returns void language plpgsql set search_path = '' as $$
begin
  if not public.take_push_quota('registration', 2000, 60) then
    raise exception using errcode = 'P0029', message = 'Web Push registration limit';
  end if;
  if not public.take_push_quota('device:' || p_device, 12, 60) then
    raise exception using errcode = 'P0029', message = 'Web Push device limit';
  end if;
end;
$$;

create function public.register_push_device(p_device text, p_endpoint text, p_p256dh text, p_auth text)
returns uuid language plpgsql set search_path = '' as $$
declare
  subscription_id uuid;
begin
  insert into public.push_subscriptions (device_hash, endpoint, p256dh, auth)
  values (p_device, p_endpoint, p_p256dh, p_auth)
  on conflict (device_hash) do update
    set endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth = excluded.auth,
        active = true, expired_at = null, updated_at = clock_timestamp()
    where push_subscriptions.endpoint <> excluded.endpoint
       or (push_subscriptions.expired_at is null and push_subscriptions.auth = excluded.auth and push_subscriptions.p256dh = excluded.p256dh)
  returning id into subscription_id;
  if subscription_id is null and exists (
    select 1 from public.push_subscriptions where device_hash = p_device and endpoint = p_endpoint
      and auth = p_auth and p256dh = p_p256dh and expired_at is not null
  ) then
    raise exception using errcode = 'P0010', message = 'Expired Web Push subscription';
  end if;
  return subscription_id;
exception when unique_violation then
  if exists (
    select 1 from public.push_subscriptions where endpoint = p_endpoint
      and auth = p_auth and p256dh = p_p256dh and expired_at is not null
  ) then
    raise exception using errcode = 'P0010', message = 'Expired Web Push subscription';
  end if;
  -- Clearing local storage can be recovered with both Web Push keys.
  update public.push_subscriptions
    set device_hash = p_device, active = true, expired_at = null, updated_at = clock_timestamp()
    where endpoint = p_endpoint and auth = p_auth and p256dh = p_p256dh and expired_at is null
    returning id into subscription_id;
  if subscription_id is null and exists (
    select 1 from public.push_subscriptions where device_hash = p_device and endpoint = p_endpoint
      and auth = p_auth and p256dh = p_p256dh and expired_at is not null
  ) then
    raise exception using errcode = 'P0010', message = 'Expired Web Push subscription';
  end if;
  return subscription_id;
end;
$$;

create function public.push_subscription_counts()
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('total', count(*), 'active', count(*) filter (where active),
    'expired', count(*) filter (where expired_at is not null),
    'sent', (select count(*) from public.push_notifications where accepted > 0))
  from public.push_subscriptions;
$$;

create function public.claim_push_batch(p_id uuid default null)
returns jsonb language plpgsql set search_path = '' as $$
declare
  job public.push_notifications%rowtype;
  batch_id uuid := gen_random_uuid();
  batch jsonb;
  batch_count integer;
  last_id uuid;
begin
  select * into job from public.push_notifications n
    where n.status in ('scheduled', 'sending') and n.scheduled_at <= now()
      and (n.lease_until is null or n.lease_until <= now())
      and (p_id is null or n.id = p_id)
    order by n.scheduled_at, n.id limit 1 for update skip locked;
  if not found then return null; end if;

  job.started_at := coalesce(job.started_at, now());
  job.unknown := job.unknown + job.in_flight;

  with candidates as (
    select s.id, s.endpoint, s.p256dh, s.auth, s.updated_at
    from public.push_subscriptions s
    where s.active and s.created_at <= job.started_at
      and (job.target_subscription_id is null or s.id = job.target_subscription_id)
      and (job.cursor_id is null or s.id > job.cursor_id)
    order by s.id limit 30
  )
  select jsonb_agg(to_jsonb(c) order by c.id), count(*), (array_agg(c.id order by c.id desc))[1]
    into batch, batch_count, last_id from candidates c;

  if batch_count = 0 then
    update public.push_notifications
      set status = case
            when job.recipients = 0 or job.accepted = 0 then 'failed'
            when job.failed + job.unknown > 0 then 'partial'
            else 'sent' end,
          started_at = job.started_at, sent_at = clock_timestamp(),
          lease_id = null, lease_until = null, in_flight = 0, unknown = job.unknown
      where id = job.id;
    return jsonb_build_object('done', true, 'id', job.id);
  end if;

  -- An interrupted batch is reported as unknown, never resent.
  update public.push_notifications
    set status = 'sending', started_at = job.started_at, cursor_id = last_id,
        lease_id = batch_id, lease_until = now() + interval '2 minutes',
        recipients = recipients + batch_count, in_flight = batch_count, unknown = job.unknown
    where id = job.id;

  return jsonb_build_object('job', to_jsonb(job), 'batch', batch, 'lease', batch_id);
end;
$$;

create function public.complete_push_batch(p_id uuid, p_lease uuid, p_accepted integer, p_failed integer, p_expired integer)
returns boolean language sql set search_path = '' as $$
  with completed as (
    update public.push_notifications
      set accepted = accepted + p_accepted, failed = failed + p_failed, expired = expired + p_expired,
          lease_id = null, lease_until = null, in_flight = 0,
          sent_at = case when in_flight < 30 then clock_timestamp() else sent_at end,
          status = case
            when in_flight = 30 then status
            when accepted + p_accepted = 0 then 'failed'
            when failed + p_failed + unknown > 0 then 'partial'
            else 'sent' end
      where id = p_id and lease_id = p_lease and p_accepted + p_failed = in_flight
      returning id
  )
  select exists (select 1 from completed);
$$;

revoke execute on function public.take_push_quota(text, integer, integer), public.take_push_registration_quota(text),
  public.register_push_device(text, text, text, text), public.push_subscription_counts(),
  public.claim_push_batch(uuid), public.complete_push_batch(uuid, uuid, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.take_push_quota(text, integer, integer), public.take_push_registration_quota(text),
  public.register_push_device(text, text, text, text), public.push_subscription_counts(),
  public.claim_push_batch(uuid), public.complete_push_batch(uuid, uuid, integer, integer, integer)
  to service_role;
