-- Gymery · 2200 · fixed fee dates and "will pay later"
--
-- 1. A month is a calendar month: 26 Dec – 25 Jan, the same date every month (not 30 days).
-- 2. Paying late does not move the date: the new month continues from the old end date, for
--    up to 30 days late. After that the member had left, so it starts on the day they return.
--    The owner can always choose another start date.
-- 3. members.pay_by = "I will pay on 1 Jan": check-in works until that day, reminders wait
--    for it, and paying clears it.
-- 4. Late members are reminded 1, 3 and 7 days after the end date (was: day 1 only).
--
-- Memberships already saved keep their dates.

-- ================================================================ 1. dates

-- Last day of a plan. 30 days = 1 month, 365 = 12 months, anything else is counted in days.
-- 31 Jan + 1 month has no 31 Feb: it ends on the last day of February, so no day is lost.
-- Same rules as src/lib/cycle.ts.
create or replace function public.plan_end(p_start date, p_days int)
returns date
language sql
immutable
set search_path = ''
as $$
  select case
    when m.n is null then p_start + p_days - 1
    when extract(day from e.d) < extract(day from p_start) then e.d
    else e.d - 1
  end
  from (select case when p_days % 365 = 0 then p_days / 365 * 12
                    when p_days % 30 = 0 then p_days / 30 end as n) m
  cross join lateral (select (p_start + make_interval(months => coalesce(m.n, 0)))::date as d) e
$$;

-- First day of the next plan.
create or replace function public.next_cycle_start(p_last_end date, p_days int, p_today date)
returns date
language sql
immutable
set search_path = ''
as $$
  select case
    when p_last_end is null then p_today
    when p_last_end >= p_today then p_last_end + 1
    when p_today - p_last_end <= 30 and public.plan_end(p_last_end + 1, p_days) >= p_today
      then p_last_end + 1
    else p_today
  end
$$;
revoke execute on function public.plan_end(date, int), public.next_cycle_start(date, int, date)
  from public, anon, authenticated;

-- ================================================================ 2. will pay later

alter table public.members add column pay_by date;

create or replace function public.rpc_set_pay_by(p_member_id uuid, p_date date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gym uuid := public.require_writable_gym();
  v_today date;
begin
  select public.today_pk(g.timezone) into v_today from public.gyms g where g.id = v_gym;
  if p_date is not null and (p_date < v_today or p_date > v_today + 31) then
    raise exception 'invalid_pay_by' using errcode = '22023';
  end if;
  update public.members set pay_by = p_date
   where id = p_member_id and gym_id = v_gym and active;
  if not found then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;
  if p_date > v_today then
    update public.message_queue set status = 'skipped'
     where member_id = p_member_id and status = 'pending'
       and reason in ('overdue', 'due_fee', 'win_back');
  end if;
end
$$;
revoke execute on function public.rpc_set_pay_by(uuid, date) from public, anon;
grant execute on function public.rpc_set_pay_by(uuid, date) to authenticated, service_role;

create or replace view public.v_member_status
with (security_invoker = true)
as
select
  m.id, m.gym_id, m.member_code, m.full_name, m.phone, m.photo_url, m.gender,
  m.status, m.is_inactive, m.streak, m.last_checkin_at, m.join_date, m.trainer_id, m.active,
  cm.membership_id, cm.plan_name, cm.start_date, cm.end_date, cm.days_left,
  coalesce(d.balance, 0)::bigint as dues,
  m.card_token, m.pay_by
from public.members m
left join lateral public.current_membership(m.id) cm on true
left join lateral (
  select sum(i.balance) as balance from public.invoices i where i.member_id = m.id
) d on true;

-- ================================================================ 3. renew, collect, change plan

create or replace function public.rpc_add_membership(
  p_member_id uuid,
  p_plan_id uuid,
  p_start_date date default null,
  p_price bigint default null,
  p_discount bigint default 0,
  p_discount_reason text default null,
  p_admission_fee bigint default 0,
  p_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gym uuid := public.require_writable_gym();
  v_tz text;
  v_today date;
  v_plan record;
  v_last_end date;
  v_start date;
  v_price bigint;
  v_ms_id uuid;
  v_inv uuid;
  v_adm uuid;
  v_existing record;
begin
  if p_id is not null then
    select ms.* into v_existing from public.memberships ms where ms.id = p_id and ms.gym_id = v_gym;
    if found then
      return jsonb_build_object(
        'membership_id', v_existing.id, 'start_date', v_existing.start_date,
        'end_date', v_existing.end_date, 'invoice_id',
        (select i.id from public.invoices i where i.membership_id = v_existing.id and i.type = 'membership' limit 1),
        'replayed', true);
    end if;
  end if;

  select g.timezone into v_tz from public.gyms g where g.id = v_gym;
  v_today := public.today_pk(v_tz);

  if not exists (select 1 from public.members m where m.id = p_member_id and m.gym_id = v_gym and m.active) then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;
  select p.* into v_plan from public.plans p where p.id = p_plan_id and p.gym_id = v_gym;
  if not found then
    raise exception 'plan_not_found' using errcode = 'P0002';
  end if;

  select max(ms.end_date) into v_last_end
    from public.memberships ms
   where ms.member_id = p_member_id and ms.status <> 'cancelled';

  v_start := coalesce(
    p_start_date,
    public.next_cycle_start(v_last_end, v_plan.duration_days, v_today)
  );
  v_price := coalesce(p_price, v_plan.price);

  insert into public.memberships (id, gym_id, member_id, plan_id, start_date, end_date, price, discount, discount_reason)
  values (coalesce(p_id, gen_random_uuid()), v_gym, p_member_id, p_plan_id, v_start,
          public.plan_end(v_start, v_plan.duration_days), v_price, coalesce(p_discount, 0), nullif(trim(p_discount_reason), ''))
  returning id into v_ms_id;

  if v_price - coalesce(p_discount, 0) > 0 then
    insert into public.invoices (gym_id, member_id, membership_id, type, description, amount_due, due_date, balance)
    values (v_gym, p_member_id, v_ms_id, 'membership', v_plan.name,
            v_price - coalesce(p_discount, 0), v_start, 0)
    returning id into v_inv;
  end if;

  if coalesce(p_admission_fee, 0) > 0 then
    insert into public.invoices (gym_id, member_id, type, description, amount_due, due_date, balance)
    values (v_gym, p_member_id, 'admission', 'Admission', p_admission_fee, v_today, 0)
    returning id into v_adm;
  end if;

  perform public.refresh_member_status(p_member_id);
  -- "please renew" messages still waiting for today are out of date
  update public.message_queue q set status = 'skipped'
   where q.member_id = p_member_id and q.status = 'pending'
     and q.reason in ('renewal', 'overdue', 'win_back');

  return jsonb_build_object(
    'membership_id', v_ms_id, 'invoice_id', v_inv, 'admission_invoice_id', v_adm,
    'start_date', v_start, 'end_date', public.plan_end(v_start, v_plan.duration_days), 'replayed', false);
end
$$;

-- p_start_date is new: "start today" instead of continuing from the old date.
drop function if exists public.rpc_collect_payment(uuid, uuid, bigint, public.payment_method, uuid, uuid, bigint, text, timestamptz, text, text);
create or replace function public.rpc_collect_payment(
  p_id uuid,
  p_member_id uuid,
  p_amount bigint,
  p_method public.payment_method,
  p_invoice_id uuid default null,
  p_plan_id uuid default null,
  p_discount bigint default 0,
  p_discount_reason text default null,
  p_paid_at timestamptz default null,
  p_note text default null,
  p_screenshot_url text default null,
  p_start_date date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gym uuid := public.require_writable_gym();
  v_tz text;
  v_paid_at timestamptz := coalesce(p_paid_at, now());
  v_invoice_id uuid := p_invoice_id;
  v_inv record;
  v_new_balance bigint;
  v_payment public.payments;
  v_renewal jsonb;
begin
  if p_id is null then
    raise exception 'payment_id_required' using errcode = '22023';
  end if;

  select p.* into v_payment from public.payments p where p.id = p_id;
  if found then
    if v_payment.gym_id <> v_gym then
      raise exception 'payment_id_conflict' using errcode = '42501';
    end if;
    return public.payment_result(v_payment.id) || jsonb_build_object('replayed', true);
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  if not exists (select 1 from public.members m where m.id = p_member_id and m.gym_id = v_gym) then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;

  select g.timezone into v_tz from public.gyms g where g.id = v_gym;

  -- Renewal in the same transaction
  if v_invoice_id is null and p_plan_id is not null then
    v_renewal := public.rpc_add_membership(p_member_id, p_plan_id, p_start_date, null, p_discount, p_discount_reason);
    v_invoice_id := (v_renewal ->> 'invoice_id')::uuid;
  end if;

  if v_invoice_id is not null then
    select i.* into v_inv from public.invoices i
     where i.id = v_invoice_id and i.gym_id = v_gym and i.member_id = p_member_id
     for update;
    if not found then
      raise exception 'invoice_not_found' using errcode = 'P0002';
    end if;
    if p_amount > v_inv.balance then
      raise exception 'amount_exceeds_balance' using errcode = '22023',
        detail = format('balance=%s', v_inv.balance);
    end if;
    v_new_balance := v_inv.balance - p_amount;
    update public.invoices
       set balance = v_new_balance,
           status = case when v_new_balance = 0 then 'paid' else 'partial' end::public.invoice_status
     where id = v_inv.id;
  end if;

  insert into public.payments (id, gym_id, member_id, invoice_id, amount, method, paid_at, receipt_no, screenshot_url, note)
  values (p_id, v_gym, p_member_id, v_invoice_id, p_amount, p_method, v_paid_at,
          public.next_receipt_no(v_gym, extract(year from (v_paid_at at time zone v_tz))::int),
          p_screenshot_url, nullif(trim(p_note), ''))
  returning * into v_payment;

  perform public.refresh_member_status(p_member_id);
  -- Renewed, or nothing left to pay: the promise is kept and waiting reminders are out of date.
  -- (Buying a drink does not cancel "I will pay on 1 Jan".)
  if v_renewal is not null or not exists (
    select 1 from public.members m where m.id = p_member_id
       and (m.status = 'expired' or exists (
         select 1 from public.invoices i where i.member_id = m.id and i.balance > 0))) then
    update public.members set pay_by = null where id = p_member_id and pay_by is not null;
  end if;
  update public.message_queue q set status = 'skipped'
   where q.member_id = p_member_id and q.status = 'pending' and q.reason = 'due_fee'
     and not exists (select 1 from public.invoices i where i.member_id = p_member_id and i.balance > 0);

  return public.payment_result(v_payment.id) || jsonb_build_object('replayed', false);
end
$$;
revoke execute on function public.rpc_collect_payment(uuid, uuid, bigint, public.payment_method, uuid, uuid, bigint, text, timestamptz, text, text, date) from public, anon;
grant execute on function public.rpc_collect_payment(uuid, uuid, bigint, public.payment_method, uuid, uuid, bigint, text, timestamptz, text, text, date) to authenticated, service_role;

create or replace function public.rpc_change_plan(
  p_membership_id uuid,
  p_plan_id uuid,
  p_start_date date default null,
  p_discount bigint default 0,
  p_discount_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gym uuid := public.require_writable_gym();
  v_ms public.memberships;
  v_plan record;
  v_start date;
  v_price bigint;
  v_inv uuid;
  v_had_invoice boolean;
begin
  select ms.* into v_ms from public.memberships ms
   where ms.id = p_membership_id and ms.gym_id = v_gym
   for update;
  if not found or v_ms.status = 'cancelled' then
    raise exception 'membership_not_found' using errcode = 'P0002';
  end if;
  select p.* into v_plan from public.plans p where p.id = p_plan_id and p.gym_id = v_gym;
  if not found then
    raise exception 'plan_not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.payments p join public.invoices i on i.id = p.invoice_id
              where i.membership_id = v_ms.id) then
    raise exception 'membership_has_payments' using errcode = '22023';
  end if;
  if exists (select 1 from public.freezes f where f.membership_id = v_ms.id) then
    raise exception 'membership_has_freezes' using errcode = '22023';
  end if;

  v_start := coalesce(p_start_date, v_ms.start_date);
  v_price := v_plan.price;
  if coalesce(p_discount, 0) > v_price then
    raise exception 'invalid_discount' using errcode = '22023';
  end if;

  -- Imported register memberships were paid outside Gymery and have no invoice:
  -- correcting their plan must not create dues.
  v_had_invoice := exists (select 1 from public.invoices i where i.membership_id = v_ms.id);
  delete from public.invoices i where i.membership_id = v_ms.id;

  update public.memberships
     set plan_id = v_plan.id, start_date = v_start, end_date = public.plan_end(v_start, v_plan.duration_days),
         price = v_price, discount = coalesce(p_discount, 0),
         discount_reason = nullif(trim(p_discount_reason), '')
   where id = v_ms.id;

  if v_had_invoice and v_price - coalesce(p_discount, 0) > 0 then
    insert into public.invoices (gym_id, member_id, membership_id, type, description, amount_due, due_date, balance)
    values (v_gym, v_ms.member_id, v_ms.id, 'membership', v_plan.name,
            v_price - coalesce(p_discount, 0), v_start, 0)
    returning id into v_inv;
  end if;

  perform public.refresh_member_status(v_ms.member_id);
  return jsonb_build_object('membership_id', v_ms.id, 'invoice_id', v_inv, 'start_date', v_start,
                            'end_date', public.plan_end(v_start, v_plan.duration_days));
end
$$;

-- ================================================================ 4. check-in

create or replace function public.rpc_checkin(
  p_member_code text default null,
  p_member_id uuid default null,
  p_id uuid default null,
  p_checked_at timestamptz default null,
  p_source public.checkin_source default 'qr',
  p_allow_expired boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gym uuid := public.require_writable_gym();
  v_g record;
  v_m record;
  v_status public.member_status;
  v_at timestamptz := coalesce(p_checked_at, now());
  v_date date;
  v_new_id uuid;
  v_existing record;
  v_streak int;
  v_cm record;
  v_block boolean;
  v_promised boolean;
  v_member_json jsonb;
begin
  select g.timezone, g.weekly_off, g.settings into v_g from public.gyms g where g.id = v_gym;

  select m.* into v_m from public.members m
   where m.gym_id = v_gym and m.active
     and (
       (p_member_id is not null and m.id = p_member_id)
       or (p_member_id is null and m.member_code = upper(trim(p_member_code)))
     );
  if not found then
    return jsonb_build_object('result', 'not_found');
  end if;

  v_status := public.refresh_member_status(v_m.id);
  select * into v_cm from public.current_membership(v_m.id);
  v_member_json := jsonb_build_object(
    'id', v_m.id, 'full_name', v_m.full_name, 'photo_url', v_m.photo_url,
    'member_code', v_m.member_code, 'phone', v_m.phone,
    'status', v_status, 'plan_name', v_cm.plan_name, 'end_date', v_cm.end_date,
    'pay_by', v_m.pay_by
  );

  if p_id is not null then
    select c.* into v_existing from public.checkins c where c.id = p_id and c.gym_id = v_gym;
    if found then
      return jsonb_build_object('result', 'already', 'member', v_member_json,
        'checked_at', v_existing.checked_at, 'streak', v_m.streak);
    end if;
  end if;

  v_block := coalesce((v_g.settings ->> 'block_expired_checkin')::boolean, true);
  v_promised := v_status = 'expired' and v_m.pay_by is not null
                and v_m.pay_by >= public.today_pk(v_g.timezone);
  if v_status in ('expired', 'frozen') and v_block and not p_allow_expired and not v_promised then
    return jsonb_build_object('result', v_status::text, 'member', v_member_json);
  end if;

  v_date := (v_at at time zone v_g.timezone)::date;

  insert into public.checkins (id, gym_id, member_id, checked_at, checkin_date, source)
  values (coalesce(p_id, gen_random_uuid()), v_gym, v_m.id, v_at, v_date, p_source)
  on conflict (member_id, checkin_date) do nothing
  returning id into v_new_id;

  if v_new_id is null then
    select c.checked_at into v_existing from public.checkins c
     where c.member_id = v_m.id and c.checkin_date = v_date;
    return jsonb_build_object('result', 'already', 'member', v_member_json,
      'checked_at', v_existing.checked_at, 'streak', v_m.streak);
  end if;

  v_streak := v_m.streak;
  if v_m.last_checkin_date is null or v_date > v_m.last_checkin_date then
    v_streak := case
      when v_m.last_checkin_date = public.previous_open_day(v_date, v_g.weekly_off) then v_m.streak + 1
      else 1
    end;
    update public.members
       set last_checkin_at = v_at, last_checkin_date = v_date, streak = v_streak, is_inactive = false
     where id = v_m.id;
  end if;

  return jsonb_build_object(
    'result', 'checked_in',
    'warning', case when v_promised then 'promised' when v_status in ('expired', 'frozen') then v_status::text end,
    'member', v_member_json, 'checked_at', v_at, 'streak', v_streak
  );
end
$$;

-- ================================================================ 5. reminders

create or replace function public.generate_message_queue(p_gym_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  g record;
  v_today date;
  v_lang text;
  v_grouping text;
  v_days int[];
  v_inactive int;
  v_team text;
  v_added int;
begin
  select * into g from public.gyms where id = p_gym_id;
  if not found or g.status <> 'active' then
    return 0;
  end if;

  v_today := public.today_pk(g.timezone);
  v_lang := case when g.settings ->> 'language' = 'ur' then 'ur' else 'en' end;
  v_grouping := coalesce(g.settings ->> 'digit_grouping', 'lakh');
  v_inactive := greatest(coalesce((g.settings ->> 'inactive_days')::int, 7), 1);
  select coalesce(array_agg(x::int), array[7, 3, 1]) into v_days
    from jsonb_array_elements_text(
      case when jsonb_typeof(g.settings -> 'reminder_days') = 'array'
           then g.settings -> 'reminder_days' else '[7,3,1]'::jsonb end) x;
  v_team := case when v_lang = 'ur' then 'ہماری ٹیم' else 'our team' end;

  -- statuses / inactive flags may be a day old if the 06:30 job has not run yet
  perform public.refresh_member_status(m.id)
     from public.members m where m.gym_id = p_gym_id and m.active;

  with base as (
    select m.id as member_id, m.full_name, m.pay_by, m.dob, m.status, m.is_inactive,
           greatest(m.last_checkin_date, m.join_date,
                    (m.created_at at time zone g.timezone)::date) as last_seen,
           t.name as trainer_name,
           lm.plan_name, lm.price, lm.end_date,
           (select coalesce(sum(i.balance), 0)::bigint from public.invoices i
             where i.member_id = m.id) as balance
      from public.members m
      left join public.trainers t on t.id = m.trainer_id
      left join lateral (
        select p.name as plan_name, p.price, ms.end_date
          from public.memberships ms join public.plans p on p.id = ms.plan_id
         where ms.member_id = m.id and ms.status <> 'cancelled'
         order by ms.end_date desc
         limit 1
      ) lm on true
     where m.gym_id = p_gym_id and m.active and m.phone is not null
  ),
  picks as (
    select b.*, 'renewal'::public.message_reason as reason from base b
     where b.end_date is not null and (b.end_date - v_today) = any (v_days)
    union all
    select b.*, 'overdue' from base b
     where b.end_date < v_today
       and (((v_today - b.end_date) in (1, 3, 7) and coalesce(b.pay_by, v_today) <= v_today)
            or b.pay_by in (v_today, v_today - 2))
    union all
    select b.*, 'due_fee' from base b
     where (coalesce(b.pay_by, v_today) <= v_today and exists (
       select 1 from public.invoices i
        where i.member_id = b.member_id and i.balance > 0
          and i.due_date <= v_today and (v_today - i.due_date) % 7 = 0))
        or (b.pay_by = v_today and b.balance > 0 and b.end_date >= v_today)
    union all
    select b.*, 'inactive' from base b
     where b.status in ('active', 'expiring') and b.last_seen = v_today - v_inactive
    union all
    select b.*, 'win_back' from base b
     where b.status = 'expired' and (v_today - b.end_date) in (15, 30, 60)
       and (b.pay_by is null or b.pay_by < v_today)
    union all
    select b.*, 'birthday' from base b
     where b.dob is not null and (
       to_char(b.dob, 'MM-DD') = to_char(v_today, 'MM-DD')
       or (to_char(b.dob, 'MM-DD') = '02-29' and to_char(v_today, 'MM-DD') = '02-28'
           and to_char(v_today + 1, 'MM-DD') = '03-01'))
  ),
  rendered as (
    select pk.member_id, pk.reason,
           public.render_message(
             coalesce(tl.body, te.body),
             jsonb_build_object(
               'member_name', pk.full_name,
               'gym_name', g.name,
               'plan', coalesce(pk.plan_name, ''),
               'end_date', coalesce(to_char(pk.end_date, 'FMDD Mon YYYY'), ''),
               'days_left', coalesce((pk.end_date - v_today)::text, ''),
               'amount', public.format_amount(coalesce(pk.price, 0)::bigint, v_grouping),
               'balance', public.format_amount(pk.balance, v_grouping),
               'payment_accounts', coalesce(nullif(g.settings ->> 'payment_accounts', ''), g.name),
               'trainer_name', coalesce(pk.trainer_name, v_team))) as body
      from picks pk
      left join public.message_templates tl
        on tl.gym_id = p_gym_id and tl.key = pk.reason::text and tl.language = v_lang
      left join public.message_templates te
        on te.gym_id = p_gym_id and te.key = pk.reason::text and te.language = 'en'
     where coalesce(tl.body, te.body) is not null
  )
  insert into public.message_queue (gym_id, member_id, reason, template_key, text, due_date, created_by)
  select p_gym_id, r.member_id, r.reason, r.reason::text, r.body, v_today, null
    from rendered r
  on conflict do nothing;

  get diagnostics v_added = row_count;
  return v_added;
end
$$;
