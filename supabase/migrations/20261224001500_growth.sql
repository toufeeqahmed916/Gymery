-- Gymery · Phase 8: growth (CLAUDE.md §7.2.11–15, §7.4 phase 2, §8)
--
--   generate_lead_queue(gym)         lead follow-ups (day 1 / 3 / 7 or the set follow-up date)
--                                    + trial ending, added to the daily message queue
--   rpc_link_new_member(...)         after "Add member": referred_by + lead → joined
--   rpc_sell_pt(...)                 PT package sale = pt invoice (paid through Collect fee)
--   pt_sessions trigger              sessions_used always = number of session rows
--   insights(from, to)               Insights screen numbers (RLS applies)
--   trainer_stats(from, to)          members, PT revenue and commission per trainer
--   get_member_card(token)           + attendance this month, workout, diet, progress, PT left
--
-- Run once in the SQL Editor, then: notify pgrst, 'reload schema';

-- ================================================================ lead messages

create or replace function public.generate_lead_queue(p_gym_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  g record;
  v_today date;
  v_lang text;
  v_added int;
begin
  select * into g from public.gyms where id = p_gym_id;
  if not found or g.status <> 'active' then
    return 0;
  end if;
  v_today := public.today_pk(g.timezone);
  v_lang := case when g.settings ->> 'language' = 'ur' then 'ur' else 'en' end;

  with picks as (
    select l.id as lead_id, l.name, l.trial_end, 'lead_follow_up'::public.message_reason as reason
      from public.leads l
     where l.gym_id = p_gym_id and l.phone is not null and l.stage in ('new', 'contacted')
       and (l.next_follow_up = v_today
            or (l.next_follow_up is null
                and (v_today - (l.created_at at time zone g.timezone)::date) in (1, 3, 7)))
    union all
    select l.id, l.name, l.trial_end, 'trial_ending'
      from public.leads l
     where l.gym_id = p_gym_id and l.phone is not null and l.stage = 'trial'
       and l.trial_end = v_today
  )
  insert into public.message_queue (gym_id, lead_id, reason, template_key, text, due_date, created_by)
  select p_gym_id, pk.lead_id, pk.reason, pk.reason::text,
         public.render_message(
           coalesce(tl.body, te.body),
           jsonb_build_object(
             'member_name', pk.name,
             'gym_name', g.name,
             'end_date', coalesce(to_char(pk.trial_end, 'FMDD Mon YYYY'), ''),
             'payment_accounts', coalesce(nullif(g.settings ->> 'payment_accounts', ''), g.name))),
         v_today, null
    from picks pk
    left join public.message_templates tl
      on tl.gym_id = p_gym_id and tl.key = pk.reason::text and tl.language = v_lang
    left join public.message_templates te
      on te.gym_id = p_gym_id and te.key = pk.reason::text and te.language = 'en'
   where coalesce(tl.body, te.body) is not null
  on conflict do nothing;

  get diagnostics v_added = row_count;
  return v_added;
end
$$;

-- the cron job and the owner's "open Messages" now include leads
create or replace function public.generate_all_message_queues()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
begin
  for r in select g.id from public.gyms g where g.status = 'active' loop
    n := n + public.generate_message_queue(r.id) + public.generate_lead_queue(r.id);
  end loop;
  return n;
end
$$;

create or replace function public.rpc_generate_messages()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gym uuid := public.my_gym_id();
begin
  if v_gym is null or not public.gym_can_write(v_gym) then
    return 0;
  end if;
  return public.generate_message_queue(v_gym) + public.generate_lead_queue(v_gym);
end
$$;

-- ================================================================ referral + lead conversion

create or replace function public.rpc_link_new_member(
  p_member_id uuid,
  p_referred_by uuid default null,
  p_lead_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gym uuid := public.require_writable_gym();
begin
  if not exists (select 1 from public.members m where m.id = p_member_id and m.gym_id = v_gym) then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;

  if p_referred_by is not null then
    if p_referred_by = p_member_id or not exists (
      select 1 from public.members m where m.id = p_referred_by and m.gym_id = v_gym
    ) then
      raise exception 'referrer_not_found' using errcode = 'P0002';
    end if;
    update public.members set referred_by = p_referred_by,
                              source = coalesce(source, 'referral')
     where id = p_member_id;
  end if;

  if p_lead_id is not null then
    update public.leads
       set stage = 'joined', converted_member_id = p_member_id
     where id = p_lead_id and gym_id = v_gym;
    if not found then
      raise exception 'lead_not_found' using errcode = 'P0002';
    end if;
    -- a converted lead gets no more follow-ups
    update public.message_queue set status = 'skipped'
     where lead_id = p_lead_id and status = 'pending';
  end if;
end
$$;

-- ================================================================ PT

-- Sells a PT package: one 'pt' invoice (the member pays it through Collect fee,
-- partial payments included) + the pt_sales row. p_id is client-made (idempotent).
create or replace function public.rpc_sell_pt(
  p_id uuid,
  p_member_id uuid,
  p_package_id uuid,
  p_trainer_id uuid default null,
  p_price bigint default null,
  p_start_date date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gym uuid := public.require_writable_gym();
  v_pkg public.pt_packages;
  v_sale public.pt_sales;
  v_price bigint;
  v_start date;
  v_invoice uuid;
begin
  if p_id is null then
    raise exception 'sale_id_required' using errcode = '22023';
  end if;
  select s.* into v_sale from public.pt_sales s where s.id = p_id;
  if found then
    if v_sale.gym_id <> v_gym then
      raise exception 'sale_id_conflict' using errcode = '42501';
    end if;
    return jsonb_build_object('sale_id', v_sale.id, 'invoice_id', v_sale.invoice_id, 'replayed', true);
  end if;

  select p.* into v_pkg from public.pt_packages p where p.id = p_package_id and p.gym_id = v_gym;
  if not found then
    raise exception 'package_not_found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.members m where m.id = p_member_id and m.gym_id = v_gym) then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;
  if p_trainer_id is not null and not exists (
    select 1 from public.trainers t where t.id = p_trainer_id and t.gym_id = v_gym
  ) then
    raise exception 'trainer_not_found' using errcode = 'P0002';
  end if;

  v_price := coalesce(p_price, v_pkg.price);
  if v_price < 0 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  v_start := coalesce(p_start_date,
                      public.today_pk((select g.timezone from public.gyms g where g.id = v_gym)));

  if v_price > 0 then
    insert into public.invoices (gym_id, member_id, type, description, amount_due, due_date, balance)
    values (v_gym, p_member_id, 'pt', v_pkg.name, v_price, v_start, v_price)
    returning id into v_invoice;
  end if;

  insert into public.pt_sales (id, gym_id, member_id, package_id, trainer_id, invoice_id,
                               sessions_total, price, start_date, end_date)
  values (p_id, v_gym, p_member_id, v_pkg.id, p_trainer_id, v_invoice,
          v_pkg.sessions, v_price, v_start, v_start + v_pkg.validity_days - 1)
  returning * into v_sale;

  return jsonb_build_object('sale_id', v_sale.id, 'invoice_id', v_invoice, 'replayed', false);
end
$$;

-- sessions_used follows the session rows (insert = mark used, delete = undo).
-- The check (sessions_used <= sessions_total) stops a session past the package.
create or replace function public.pt_sessions_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale uuid := coalesce(new.pt_sale_id, old.pt_sale_id);
begin
  update public.pt_sales s
     set sessions_used = (select count(*) from public.pt_sessions x where x.pt_sale_id = v_sale)
   where s.id = v_sale;
  return null;
end
$$;

drop trigger if exists pt_sessions_count on public.pt_sessions;
create trigger pt_sessions_count
  after insert or delete on public.pt_sessions
  for each row execute function public.pt_sessions_count();

-- marking a session = insert, undo = delete (RLS keeps it to the owner's gym)
grant insert, delete on public.pt_sessions to authenticated;

-- the session's trainer defaults to the sale's trainer
create or replace function public.pt_sessions_defaults()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.trainer_id is null then
    select s.trainer_id into new.trainer_id from public.pt_sales s where s.id = new.pt_sale_id;
  end if;
  return new;
end
$$;

drop trigger if exists pt_sessions_defaults on public.pt_sessions;
create trigger pt_sessions_defaults
  before insert on public.pt_sessions
  for each row execute function public.pt_sessions_defaults();

-- ================================================================ insights (§7.2.12)

-- All numbers for one period [p_from, p_to] plus a comparison period (default: the
-- same-length period just before; the app passes "last month up to the same day").
-- security invoker: RLS decides what the caller may see (another gym → null).
create or replace function public.insights(
  p_from date,
  p_to date,
  p_gym_id uuid default null,
  p_prev_from date default null,
  p_prev_to date default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_gym uuid := coalesce(p_gym_id, public.my_gym_id());
  v_tz text;
  v_today date;
  v_len int := p_to - p_from + 1;
  v_prev_from date := coalesce(p_prev_from, p_from - (p_to - p_from + 1));
  v_prev_to date := coalesce(p_prev_to, p_from - 1);
  v_collected bigint;
  v_expenses bigint;
begin
  select g.timezone into v_tz from public.gyms g where g.id = v_gym;
  if not found or p_to < p_from or v_len > 400 or v_prev_to < v_prev_from
     or v_prev_to - v_prev_from > 400 then
    return null;
  end if;
  v_today := public.today_pk(v_tz);

  create temp table if not exists _ins_pay (d date, amount bigint, method text, member_id uuid,
                                            itype text, plan text, invoice_id uuid) on commit drop;
  truncate _ins_pay;
  insert into _ins_pay
  select (p.paid_at at time zone v_tz)::date, p.amount, p.method::text, p.member_id,
         coalesce(i.type::text, 'other'), pl.name, p.invoice_id
    from public.payments p
    left join public.invoices i on i.id = p.invoice_id
    left join public.memberships ms on ms.id = i.membership_id
    left join public.plans pl on pl.id = ms.plan_id
   where p.gym_id = v_gym and not p.voided
     and ((p.paid_at at time zone v_tz)::date between p_from and p_to
          or (p.paid_at at time zone v_tz)::date between v_prev_from and v_prev_to);

  select coalesce(sum(amount), 0) into v_collected from _ins_pay where d between p_from and p_to;
  select coalesce(sum(e.amount), 0) into v_expenses from public.expenses e
   where e.gym_id = v_gym and e.spent_on between p_from and p_to;

  return jsonb_build_object(
    'from', p_from, 'to', p_to, 'today', v_today,
    'collected', v_collected,
    'collected_prev', (select coalesce(sum(amount), 0) from _ins_pay
                        where d between v_prev_from and v_prev_to),
    'daily', coalesce((select jsonb_object_agg(d, s) from (
                select d, sum(amount) s from _ins_pay where d between p_from and p_to group by d) x),
              '{}'::jsonb),
    'daily_prev', coalesce((select jsonb_object_agg(d, s) from (
                select d, sum(amount) s from _ins_pay where d between v_prev_from and v_prev_to
                 group by d) x), '{}'::jsonb),
    'by_method', coalesce((select jsonb_object_agg(method, s) from (
                select method, sum(amount) s from _ins_pay where d between p_from and p_to
                 group by method) x), '{}'::jsonb),
    -- membership money by plan name; everything else by invoice type ("pt", "admission"…)
    'by_plan', coalesce((select jsonb_agg(jsonb_build_object('name', name, 'kind', kind, 'amount', s)
                                          order by s desc) from (
                select coalesce(plan, itype) as name,
                       case when plan is null then 'type' else 'plan' end as kind,
                       sum(amount) s
                  from _ins_pay where d between p_from and p_to
                 group by 1, 2) x), '[]'::jsonb),
    'paying_members', (select count(distinct member_id) from _ins_pay where d between p_from and p_to),
    'pt_revenue', (select coalesce(sum(amount), 0) from _ins_pay
                    where d between p_from and p_to and itype = 'pt'),
    'expenses', v_expenses,
    'expenses_prev', (select coalesce(sum(e.amount), 0) from public.expenses e
                       where e.gym_id = v_gym and e.spent_on between v_prev_from and v_prev_to),
    'expenses_by_category', coalesce((select jsonb_object_agg(category, s) from (
                select e.category::text as category, sum(e.amount) s from public.expenses e
                 where e.gym_id = v_gym and e.spent_on between p_from and p_to
                 group by 1) x), '{}'::jsonb),
    'profit', v_collected - v_expenses,
    'new_members', (select count(*) from public.members m
                     where m.gym_id = v_gym and m.join_date between p_from and p_to),
    'renewals', (select count(*) from public.memberships ms
                  where ms.gym_id = v_gym and ms.status <> 'cancelled'
                    and ms.start_date between p_from and p_to
                    and exists (select 1 from public.memberships o
                                 where o.member_id = ms.member_id and o.id <> ms.id
                                   and o.status <> 'cancelled' and o.start_date < ms.start_date)),
    -- memberships that ended in the period (and before today)
    'ended', (select count(*) from public.memberships ms
               where ms.gym_id = v_gym and ms.status <> 'cancelled'
                 and ms.end_date between p_from and least(p_to, v_today - 1)),
    'renewed', (select count(*) from public.memberships ms
                 where ms.gym_id = v_gym and ms.status <> 'cancelled'
                   and ms.end_date between p_from and least(p_to, v_today - 1)
                   and exists (select 1 from public.memberships o
                                where o.member_id = ms.member_id and o.status <> 'cancelled'
                                  and o.start_date > ms.start_date)),
    'churned', (select count(*) from public.members m
                 where m.gym_id = v_gym and m.active and m.status = 'expired'
                   and (select max(ms.end_date) from public.memberships ms
                         where ms.member_id = m.id and ms.status <> 'cancelled')
                       between p_from and p_to),
    'referrals', (select count(*) from public.members m
                   where m.gym_id = v_gym and m.referred_by is not null
                     and m.join_date between p_from and p_to),
    'leads', (select count(*) from public.leads l
               where l.gym_id = v_gym and (l.created_at at time zone v_tz)::date between p_from and p_to),
    'leads_joined', (select count(*) from public.leads l
                      where l.gym_id = v_gym and l.stage = 'joined'
                        and (l.created_at at time zone v_tz)::date between p_from and p_to),
    'status', jsonb_build_object(
      'active', (select count(*) from public.members m
                  where m.gym_id = v_gym and m.active and m.status = 'active'),
      'expiring', (select count(*) from public.members m
                    where m.gym_id = v_gym and m.active and m.status = 'expiring'),
      'expired', (select count(*) from public.members m
                   where m.gym_id = v_gym and m.active and m.status = 'expired'),
      'frozen', (select count(*) from public.members m
                  where m.gym_id = v_gym and m.active and m.status = 'frozen'))
  );
end
$$;

-- Members, PT revenue collected in the period and commission, per trainer.
create or replace function public.trainer_stats(p_from date, p_to date, p_gym_id uuid default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_gym uuid := coalesce(p_gym_id, public.my_gym_id());
  v_tz text;
begin
  select g.timezone into v_tz from public.gyms g where g.id = v_gym;
  if not found then
    return null;
  end if;
  return coalesce((
    select jsonb_object_agg(t.id, jsonb_build_object(
      'members', (select count(*) from public.members m
                   where m.trainer_id = t.id and m.active and m.status <> 'expired'),
      'pt_active', (select count(*) from public.pt_sales s
                     where s.trainer_id = t.id and s.sessions_used < s.sessions_total
                       and (s.end_date is null or s.end_date >= public.today_pk(v_tz))),
      'sessions', (select count(*) from public.pt_sessions x
                    where x.trainer_id = t.id
                      and (x.session_at at time zone v_tz)::date between p_from and p_to),
      'pt_revenue', r.amount,
      'commission', round(r.amount * t.commission_pct / 100)::bigint))
      from public.trainers t
      cross join lateral (
        select coalesce(sum(p.amount), 0)::bigint as amount
          from public.pt_sales s
          join public.payments p on p.invoice_id = s.invoice_id and not p.voided
         where s.trainer_id = t.id
           and (p.paid_at at time zone v_tz)::date between p_from and p_to) r
     where t.gym_id = v_gym), '{}'::jsonb);
end
$$;

-- ================================================================ member card phase 2 (§7.4)

-- Same safe fields as before plus: check-in dates this month, the member's active
-- workout and diet plan, last 12 measurements, PT packages with sessions left.
-- Still no phone, CNIC, health notes or other members.
create or replace function public.get_member_card(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m record;
  v_cm record;
  v_today date;
begin
  if p_token is null or length(p_token) < 24 then
    return null;
  end if;

  select m.id, m.full_name, m.photo_url, m.member_code, m.join_date, m.streak,
         m.last_checkin_date, g.id as gym_id, g.name as gym_name, g.logo_url, g.timings,
         g.weekly_off, g.whatsapp_phone, g.phone as gym_phone, g.timezone, g.address,
         g.city, g.receipt_footer, g.settings ->> 'payment_accounts' as payment_accounts
    into v_m
    from public.members m join public.gyms g on g.id = m.gym_id
   where m.card_token = p_token and m.active and g.status <> 'suspended';
  if not found then
    return null;
  end if;

  perform public.refresh_member_status(v_m.id);
  select * into v_cm from public.current_membership(v_m.id);
  v_today := public.today_pk(v_m.timezone);

  return jsonb_build_object(
    'gym', jsonb_build_object(
      'name', v_m.gym_name, 'logo_url', v_m.logo_url, 'timings', v_m.timings,
      'weekly_off', v_m.weekly_off, 'whatsapp_phone', coalesce(v_m.whatsapp_phone, v_m.gym_phone),
      'payment_accounts', v_m.payment_accounts, 'address', v_m.address, 'city', v_m.city,
      'timezone', v_m.timezone, 'receipt_footer', v_m.receipt_footer),
    'member', jsonb_build_object(
      'full_name', v_m.full_name, 'photo_url', v_m.photo_url, 'member_code', v_m.member_code,
      'join_date', v_m.join_date,
      'streak', (select m.streak from public.members m where m.id = v_m.id),
      'last_checkin_date', v_m.last_checkin_date,
      'status', (select m.status from public.members m where m.id = v_m.id)),
    'membership', case when v_cm.membership_id is null then null else jsonb_build_object(
      'plan_name', v_cm.plan_name, 'start_date', v_cm.start_date,
      'end_date', v_cm.end_date, 'days_left', v_cm.days_left,
      'total_days', (v_cm.end_date - v_cm.start_date + 1)) end,
    'dues', (select coalesce(sum(i.balance), 0) from public.invoices i where i.member_id = v_m.id),
    'receipts', coalesce((
      select jsonb_agg(r order by r.paid_at desc) from (
        select p.receipt_no, p.amount, p.method, p.paid_at,
               coalesce(pl.name, nullif(i.description, ''), i.type::text) as description,
               ms.end_date as valid_till
          from public.payments p
          left join public.invoices i on i.id = p.invoice_id
          left join public.memberships ms on ms.id = i.membership_id
          left join public.plans pl on pl.id = ms.plan_id
         where p.member_id = v_m.id and not p.voided
         order by p.paid_at desc limit 5) r), '[]'::jsonb),
    'today', v_today,
    'attendance', coalesce((
      select jsonb_agg(distinct c.checkin_date order by c.checkin_date)
        from public.checkins c
       where c.member_id = v_m.id and c.checkin_date >= date_trunc('month', v_today)::date), '[]'::jsonb),
    'workout', (select jsonb_build_object('name', w.name, 'days', w.days)
                  from public.workout_plans w
                 where w.member_id = v_m.id and w.active
                 order by w.updated_at desc limit 1),
    'diet', (select jsonb_build_object('name', d.name, 'calories', d.calories, 'protein', d.protein,
                                       'carbs', d.carbs, 'fat', d.fat, 'meals', d.meals)
               from public.diet_plans d
              where d.member_id = v_m.id and d.active
              order by d.updated_at desc limit 1),
    'progress', coalesce((
      select jsonb_agg(x order by x.measured_on) from (
        select ms.measured_on, ms.weight_kg, ms.body_fat, ms.waist
          from public.measurements ms where ms.member_id = v_m.id
         order by ms.measured_on desc limit 12) x), '[]'::jsonb),
    'pt', coalesce((
      select jsonb_agg(jsonb_build_object(
               'name', coalesce(pk.name, 'PT'), 'trainer', t.name,
               'sessions_total', s.sessions_total, 'sessions_used', s.sessions_used,
               'end_date', s.end_date) order by s.start_date desc)
        from public.pt_sales s
        left join public.pt_packages pk on pk.id = s.package_id
        left join public.trainers t on t.id = s.trainer_id
       where s.member_id = v_m.id and s.sessions_used < s.sessions_total
         and (s.end_date is null or s.end_date >= v_today)), '[]'::jsonb)
  );
end
$$;

-- ================================================================ grants

revoke execute on function
  public.generate_lead_queue(uuid), public.generate_all_message_queues(),
  public.rpc_generate_messages(), public.rpc_link_new_member(uuid, uuid, uuid),
  public.rpc_sell_pt(uuid, uuid, uuid, uuid, bigint, date),
  public.pt_sessions_count(), public.pt_sessions_defaults(),
  public.insights(date, date, uuid, date, date), public.trainer_stats(date, date, uuid),
  public.get_member_card(text)
from public, anon, authenticated;

grant execute on function
  public.rpc_generate_messages(), public.rpc_link_new_member(uuid, uuid, uuid),
  public.rpc_sell_pt(uuid, uuid, uuid, uuid, bigint, date),
  public.insights(date, date, uuid, date, date), public.trainer_stats(date, date, uuid)
to authenticated;

grant execute on function
  public.generate_lead_queue(uuid), public.generate_all_message_queues(),
  public.rpc_generate_messages(), public.rpc_link_new_member(uuid, uuid, uuid),
  public.rpc_sell_pt(uuid, uuid, uuid, uuid, bigint, date),
  public.insights(date, date, uuid, date, date), public.trainer_stats(date, date, uuid),
  public.get_member_card(text)
to service_role;
