-- Gymery · 2000 · one plan, a price agreed with each client; the login comes after Approve
--
-- 1. The founder saves a client with the deal (1/3/6/12 months or one-time, amount, paid by).
--    It waits in client_requests: no gym, no login yet.
-- 2. Approve calls the admin-create-gym function (unchanged). When it inserts the gym, the
--    trigger below finds the waiting request and, in the same transaction, sets the end date,
--    keeps the agreed fee, records the payment and marks the request approved.
-- 3. One-time = lifetime: subscription_end 2099-12-31.

-- ================================================================ 1. the agreed fee

alter table public.gyms
  add column fee_amount bigint check (fee_amount > 0),
  -- null with a fee = one-time
  add column fee_months int check (fee_months between 1 and 60);

update public.gyms g
   set fee_amount = p.amount,
       fee_months = least(60, greatest(1, round((p.period_to - p.period_from + 1) / 30.0)::int))
  from (select distinct on (gym_id) gym_id, amount, period_from, period_to
          from public.platform_payments order by gym_id, created_at desc) p
 where p.gym_id = g.id;

create or replace function public.subscription_period_end(p_from date, p_months int)
returns date
language sql
immutable
set search_path = ''
as $$
  select case when p_months is null then date '2099-12-31'
              else (p_from + make_interval(months => p_months))::date - 1 end
$$;
revoke execute on function public.subscription_period_end(date, int) from public, anon, authenticated;

-- ================================================================ 2. waiting clients

create table public.client_requests (
  id uuid primary key default gen_random_uuid(),
  gym_name text not null check (length(trim(gym_name)) between 2 and 80),
  slug text not null check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$'),
  city text,
  address text,
  gym_phone text,
  owner_name text not null check (length(trim(owner_name)) between 2 and 80),
  owner_email text not null check (owner_email = lower(trim(owner_email))),
  owner_phone text not null,
  fee_amount bigint not null check (fee_amount > 0),
  fee_months int check (fee_months between 1 and 60),
  method public.payment_method not null default 'cash',
  note text check (length(note) <= 200),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_gym_id uuid references public.gyms (id) on delete set null,
  decided_at timestamptz,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index client_requests_waiting_email on public.client_requests (owner_email)
  where status = 'pending';
create unique index client_requests_waiting_slug on public.client_requests (slug)
  where status = 'pending';

alter table public.client_requests enable row level security;
revoke all on public.client_requests from public, anon, authenticated;
grant select on public.client_requests to authenticated;
grant insert (gym_name, slug, city, address, gym_phone, owner_name, owner_email, owner_phone,
              fee_amount, fee_months, method, note) on public.client_requests to authenticated;
grant update (gym_name, city, address, gym_phone, owner_name, owner_email, owner_phone,
              fee_amount, fee_months, method, note, status) on public.client_requests to authenticated;
grant all on public.client_requests to service_role;

create policy requests_select on public.client_requests for select to authenticated
  using ((select public.is_super_admin()));
create policy requests_insert on public.client_requests for insert to authenticated
  with check ((select public.is_super_admin()) and status = 'pending');
-- "approved" is only ever set by the trigger, together with the gym and its payment
create policy requests_update on public.client_requests for update to authenticated
  using ((select public.is_super_admin()) and status <> 'approved')
  with check ((select public.is_super_admin()) and status <> 'approved');

create or replace function public.gym_from_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.client_requests;
  v_from date := public.today_pk(new.timezone);
  v_to date;
begin
  select q.* into r
    from public.client_requests q
    join auth.users u on lower(u.email) = q.owner_email
   where u.id = new.owner_id and q.slug = new.slug and q.status = 'pending'
     for update of q;
  if not found then
    return new;
  end if;

  v_to := public.subscription_period_end(v_from, r.fee_months);
  update public.gyms
     set subscription_end = v_to, fee_amount = r.fee_amount, fee_months = r.fee_months
   where id = new.id;
  insert into public.platform_payments (gym_id, amount, method, period_from, period_to, note, created_by)
  values (new.id, r.fee_amount, r.method, v_from, v_to, r.note, r.created_by);
  update public.client_requests
     set status = 'approved', created_gym_id = new.id, decided_at = now()
   where id = r.id;
  return new;
end
$$;
revoke execute on function public.gym_from_request() from public, anon, authenticated;
create trigger gym_from_request after insert on public.gyms
  for each row execute function public.gym_from_request();

-- admin-create-gym removes the new gym again when a later step fails: the client must go
-- back to waiting, so Approve can be pressed again.
create or replace function public.request_reopen()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.client_requests
     set status = 'pending', created_gym_id = null, decided_at = null
   where created_gym_id = old.id and decided_at > now() - interval '5 minutes';
  return old;
end
$$;
revoke execute on function public.request_reopen() from public, anon, authenticated;
create trigger request_reopen before delete on public.gyms
  for each row execute function public.request_reopen();

-- ================================================================ 3. next payments

-- Replaces admin_record_subscription: the founder picks months (null = one-time), the dates
-- follow. The new period starts after the current one, or today if that already ended.
drop function if exists public.admin_record_subscription(uuid, bigint, public.payment_method, date, date, text);

create or replace function public.admin_record_payment(
  p_gym_id uuid,
  p_amount bigint,
  p_method public.payment_method,
  p_months int default null,
  p_note text default null
)
returns public.gyms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_g public.gyms;
  v_today date;
  v_from date;
  v_to date;
begin
  perform public.require_super_admin();
  select * into v_g from public.gyms where id = p_gym_id for update;
  if not found then
    raise exception 'gym_not_found' using errcode = 'P0002';
  end if;
  if v_g.subscription_end >= date '2099-01-01' then
    raise exception 'already_lifetime' using errcode = '22023';
  end if;

  v_today := public.today_pk(v_g.timezone);
  v_from := greatest(v_g.subscription_end + 1, v_today);
  v_to := public.subscription_period_end(v_from, p_months);

  insert into public.platform_payments (gym_id, amount, method, period_from, period_to, note)
  values (p_gym_id, p_amount, p_method, v_from, v_to, nullif(trim(p_note), ''));

  update public.gyms
     set subscription_end = v_to, fee_amount = p_amount, fee_months = p_months,
         status = case when status = 'read_only' then 'active' else status end
   where id = p_gym_id
  returning * into v_g;

  perform public.admin_log_action(p_gym_id, 'record_payment',
    jsonb_build_object('amount', p_amount, 'months', p_months, 'period_to', v_to));
  return v_g;
end
$$;

-- ================================================================ 4. list and totals

drop function if exists public.admin_list_gyms();
create or replace function public.admin_list_gyms()
returns table (
  id uuid,
  name text,
  slug text,
  city text,
  address text,
  phone text,
  whatsapp_phone text,
  logo_url text,
  plan_tier public.plan_tier,
  subscription_end date,
  status public.gym_status,
  is_demo boolean,
  setup_done boolean,
  last_active_at timestamptz,
  created_at timestamptz,
  owner_id uuid,
  owner_name text,
  owner_email text,
  owner_phone text,
  owner_must_change_password boolean,
  members_count bigint,
  last_payment_at timestamptz,
  last_payment_amount bigint,
  fee_amount bigint,
  fee_months int
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_super_admin();
  return query
  select
    g.id, g.name, g.slug, g.city, g.address, g.phone, g.whatsapp_phone, g.logo_url,
    g.plan_tier, g.subscription_end, g.status, g.is_demo, g.setup_done,
    g.last_active_at, g.created_at,
    g.owner_id, p.full_name, u.email::text, p.phone, coalesce(p.must_change_password, false),
    (select count(*) from public.members m where m.gym_id = g.id and m.active),
    lp.created_at, lp.amount, g.fee_amount, g.fee_months
  from public.gyms g
  join auth.users u on u.id = g.owner_id
  left join public.profiles p on p.id = g.owner_id
  left join lateral (
    select pp.created_at, pp.amount
    from public.platform_payments pp
    where pp.gym_id = g.id
    order by pp.created_at desc
    limit 1
  ) lp on true
  -- the founder's own gym is not a customer
  where g.owner_id <> auth.uid()
  order by g.created_at desc;
end
$$;

create or replace function public.admin_platform_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public.today_pk();
  v_month_start date := date_trunc('month', v_today)::date;
begin
  perform public.require_super_admin();
  return jsonb_build_object(
    'gyms_total', (select count(*) from public.gyms where not is_demo and owner_id <> auth.uid()),
    'gyms_active', (select count(*) from public.gyms
                     where not is_demo and owner_id <> auth.uid() and status = 'active' and subscription_end >= v_today),
    'gyms_expiring', (select count(*) from public.gyms
                       where not is_demo and owner_id <> auth.uid() and status = 'active'
                         and subscription_end between v_today and v_today + 7),
    'gyms_read_only', (select count(*) from public.gyms
                        where not is_demo and owner_id <> auth.uid() and (status = 'read_only' or subscription_end < v_today)),
    'gyms_suspended', (select count(*) from public.gyms where not is_demo and owner_id <> auth.uid() and status = 'suspended'),
    'members_total', (select count(*) from public.members m
                       join public.gyms g on g.id = m.gym_id
                      where m.active and not g.is_demo and g.owner_id <> auth.uid()),
    'income_month', (select coalesce(sum(amount), 0) from public.platform_payments
                      where (created_at at time zone 'Asia/Karachi')::date >= v_month_start),
    -- monthly deals only: a one-time fee is not expected again
    'mrr', (select coalesce(sum(round(g.fee_amount::numeric / g.fee_months)::bigint), 0)
              from public.gyms g
             where not g.is_demo and g.owner_id <> auth.uid() and g.fee_months is not null
               and g.status = 'active' and g.subscription_end >= v_today)
  );
end
$$;

-- ================================================================ grants

revoke execute on function
  public.admin_list_gyms(),
  public.admin_record_payment(uuid, bigint, public.payment_method, int, text)
from public, anon;
grant execute on function
  public.admin_list_gyms(),
  public.admin_record_payment(uuid, bigint, public.payment_method, int, text)
to authenticated, service_role;
