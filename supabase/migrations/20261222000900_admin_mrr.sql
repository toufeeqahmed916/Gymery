-- Gymery · 0900 · platform MRR from each gym's latest payment
--
-- 0800 counted only payments whose period covers today, so a gym that pays
-- ahead (next period starts later) showed MRR 0. Now: for every non-demo gym
-- that is active and not past its end date, take its latest platform payment
-- and spread it over that payment's months.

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
             where not g.is_demo and g.status = 'active' and g.subscription_end >= v_today)
  );
end
$$;
