-- Gymery · 1900 · the founder's own gym; no more looking into owners' gyms
--
-- 1. "Open app" in /admin opens a gym that belongs to the founder (made on first use).
-- 2. The super admin can no longer read or change the data inside other gyms: no members,
--    payments, check-ins, photos or messages. The admin panel keeps working because it only
--    uses the admin_* functions (gym name, owner contact, member count, subscription).
-- 3. Support mode and the admin's full export of a gym are removed.

-- ================================================================ 1. own gym

create or replace function public.admin_open_own_gym()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  perform public.require_super_admin();

  select id into v_id from public.gyms where owner_id = v_uid;
  if v_id is not null then
    return v_id;
  end if;

  insert into public.gyms (owner_id, name, slug, receipt_prefix, subscription_end, setup_done)
  values (v_uid, 'My Gym', 'my-gym-' || left(replace(v_uid::text, '-', ''), 12),
          public.gen_receipt_prefix('My Gym'), date '2099-12-31', true)
  on conflict (owner_id) do nothing
  returning id into v_id;

  -- a second click at the same moment: the first one made it
  if v_id is null then
    select id into v_id from public.gyms where owner_id = v_uid;
    return v_id;
  end if;

  perform public.seed_gym_defaults(v_id);
  return v_id;
end
$$;

-- ================================================================ 2. own gym only

create or replace function public.can_read_gym(p_gym_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_gym_id = public.my_gym_id(), false)
$$;

create or replace function public.can_write_gym(p_gym_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_gym_id = public.my_gym_id() and public.gym_can_write(p_gym_id), false)
$$;

drop policy if exists gym_self_select on public.gyms;
create policy gym_self_select on public.gyms for select to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists profile_select on public.profiles;
create policy profile_select on public.profiles for select to authenticated
  using (id = (select auth.uid()));

-- Photos, payment screenshots and bills: own gym only. Logos are public anyway, and the
-- founder still uploads them for new gyms.
drop policy if exists gymery_read_own on storage.objects;
create policy gymery_read_own on storage.objects for select to authenticated
  using (
    (
      bucket_id in ('logos', 'member-photos', 'payment-proofs', 'expense-receipts')
      and (storage.foldername(name))[1] = (select public.my_gym_id())::text
    )
    or (bucket_id = 'logos' and (select public.is_super_admin()))
  );

-- The panel used to write gyms.logo_url directly. gyms_logo_own_gym still checks the address.
create or replace function public.admin_set_gym_logo(p_gym_id uuid, p_logo_url text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_super_admin();
  update public.gyms set logo_url = p_logo_url where id = p_gym_id;
  if not found then
    raise exception 'gym_not_found' using errcode = 'P0002';
  end if;
  perform public.admin_log_action(p_gym_id, 'set_logo', '{}'::jsonb);
end
$$;

-- ================================================================ 3. removed

drop function if exists public.admin_support_view(uuid);
drop function if exists public.admin_export_gym(uuid);

-- ================================================================ 4. lists and totals without the founder's gym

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
  last_payment_amount bigint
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
    lp.created_at, lp.amount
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
    'mrr', (select coalesce(sum(
               lp.amount / greatest(1, round((lp.period_to - lp.period_from + 1) / 30.0))::bigint
             ), 0)
              from public.gyms g
              join lateral (
                select pp.amount, pp.period_from, pp.period_to
                  from public.platform_payments pp
                 where pp.gym_id = g.id
                 order by pp.created_at desc
                 limit 1
              ) lp on true
             where not g.is_demo and g.owner_id <> auth.uid() and g.status = 'active' and g.subscription_end >= v_today)
  );
end
$$;

-- ================================================================ grants

revoke execute on function
  public.admin_open_own_gym(), public.admin_set_gym_logo(uuid, text)
from public, anon;
grant execute on function
  public.admin_open_own_gym(), public.admin_set_gym_logo(uuid, text)
to authenticated, service_role;
