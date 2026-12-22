-- Gymery · 0800 · super admin panel (CLAUDE.md §7.3)
--
-- The /admin panel reads through these definer functions because it needs data
-- the client can never select directly (owner emails live in auth.users).
-- Every function starts with require_super_admin(); owners and anon get nothing.

-- ================================================================ gyms list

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
  order by g.created_at desc;
end
$$;

-- ================================================================ edit gym

create or replace function public.admin_update_gym(
  p_gym_id uuid,
  p_name text,
  p_slug text,
  p_city text,
  p_address text,
  p_phone text,
  p_whatsapp_phone text,
  p_plan_tier public.plan_tier,
  p_subscription_end date,
  p_owner_name text,
  p_owner_phone text
)
returns public.gyms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_g public.gyms;
begin
  perform public.require_super_admin();

  update public.gyms g
     set name = trim(p_name),
         slug = lower(trim(p_slug)),
         city = nullif(trim(p_city), ''),
         address = nullif(trim(p_address), ''),
         phone = nullif(trim(p_phone), ''),
         whatsapp_phone = nullif(trim(p_whatsapp_phone), ''),
         plan_tier = p_plan_tier,
         subscription_end = p_subscription_end,
         -- moving the end date forward re-opens a gym that went read-only
         status = case
           when g.status = 'read_only' and p_subscription_end >= public.today_pk(g.timezone)
             then 'active'::public.gym_status
           else g.status
         end
   where g.id = p_gym_id
  returning * into v_g;

  if not found then
    raise exception 'gym_not_found' using errcode = 'P0002';
  end if;

  update public.profiles
     set full_name = nullif(trim(p_owner_name), ''),
         phone = nullif(trim(p_owner_phone), '')
   where id = v_g.owner_id;

  perform public.admin_log_action(p_gym_id, 'update_gym',
    jsonb_build_object('plan_tier', p_plan_tier, 'subscription_end', p_subscription_end));
  return v_g;
end
$$;

-- ================================================================ platform dashboard

-- MRR: each platform payment whose period covers today, spread over its months.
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
    'gyms_total', (select count(*) from public.gyms where not is_demo),
    'gyms_active', (select count(*) from public.gyms
                     where not is_demo and status = 'active' and subscription_end >= v_today),
    'gyms_expiring', (select count(*) from public.gyms
                       where not is_demo and status = 'active'
                         and subscription_end between v_today and v_today + 7),
    'gyms_read_only', (select count(*) from public.gyms
                        where not is_demo and (status = 'read_only' or subscription_end < v_today)),
    'gyms_suspended', (select count(*) from public.gyms where not is_demo and status = 'suspended'),
    'members_total', (select count(*) from public.members m
                       join public.gyms g on g.id = m.gym_id
                      where m.active and not g.is_demo),
    'income_month', (select coalesce(sum(amount), 0) from public.platform_payments
                      where (created_at at time zone 'Asia/Karachi')::date >= v_month_start),
    'mrr', (select coalesce(sum(
               pp.amount / greatest(1, round((pp.period_to - pp.period_from + 1) / 30.0))::bigint
             ), 0)
              from public.platform_payments pp
             where v_today between pp.period_from and pp.period_to)
  );
end
$$;

-- Subscription payments of one gym, newest first.
create or replace function public.admin_gym_payments(p_gym_id uuid)
returns setof public.platform_payments
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_super_admin();
  return query
  select * from public.platform_payments where gym_id = p_gym_id order by created_at desc;
end
$$;

-- ================================================================ export

-- Full JSON export of one gym (CLAUDE.md §4 "Export all data").
create or replace function public.admin_export_gym(p_gym_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_out jsonb;
  v_rows jsonb;
  v_table text;
begin
  perform public.require_super_admin();

  select jsonb_build_object('exported_at', now(), 'gym', to_jsonb(g))
    into v_out
    from public.gyms g where g.id = p_gym_id;
  if v_out is null then
    raise exception 'gym_not_found' using errcode = 'P0002';
  end if;

  foreach v_table in array array[
    'trainers', 'plans', 'members', 'memberships', 'freezes', 'invoices', 'payments',
    'receipt_counters', 'checkins', 'leads', 'message_templates', 'message_queue',
    'pt_packages', 'pt_sales', 'pt_sessions', 'workout_plans', 'diet_plans',
    'measurements', 'expenses', 'platform_payments'
  ] loop
    execute format(
      'select coalesce(jsonb_agg(to_jsonb(t)), ''[]''::jsonb) from public.%I t where t.gym_id = $1',
      v_table
    ) into v_rows using p_gym_id;
    v_out := v_out || jsonb_build_object(v_table, v_rows);
  end loop;

  perform public.admin_log_action(p_gym_id, 'export_gym', '{}'::jsonb);
  return v_out;
end
$$;

-- ================================================================ storage: logos

-- The founder uploads the gym logo when creating the gym (logos/<gym_id>/...).
create policy gymery_admin_logo_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'logos' and (select public.is_super_admin()));
create policy gymery_admin_logo_update on storage.objects for update to authenticated
  using (bucket_id = 'logos' and (select public.is_super_admin()));
create policy gymery_admin_logo_delete on storage.objects for delete to authenticated
  using (bucket_id = 'logos' and (select public.is_super_admin()));

-- ================================================================ grants

revoke execute on function
  public.admin_list_gyms(),
  public.admin_update_gym(uuid, text, text, text, text, text, text, public.plan_tier, date, text, text),
  public.admin_platform_stats(),
  public.admin_gym_payments(uuid),
  public.admin_export_gym(uuid)
from public, anon;

grant execute on function
  public.admin_list_gyms(),
  public.admin_update_gym(uuid, text, text, text, text, text, text, public.plan_tier, date, text, text),
  public.admin_platform_stats(),
  public.admin_gym_payments(uuid),
  public.admin_export_gym(uuid)
to authenticated, service_role;
