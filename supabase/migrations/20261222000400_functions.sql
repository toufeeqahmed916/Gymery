-- Gymery · 0400 · business logic RPCs and views (CLAUDE.md §8, §10)
--
-- Every RPC that writes is SECURITY DEFINER, resolves the caller's gym with
-- require_writable_gym(), and checks that every referenced row belongs to it.
-- RPCs that clients may replay offline accept a client-generated id (idempotent).

-- ================================================================ internal helpers

-- Previous day the gym is open (skips weekly off days). Used for streaks.
create or replace function public.previous_open_day(p_date date, p_weekly_off smallint[])
returns date
language plpgsql
immutable
set search_path = ''
as $$
declare
  d date := p_date - 1;
begin
  for i in 1..7 loop
    exit when not (extract(dow from d)::smallint = any (coalesce(p_weekly_off, '{}')));
    d := d - 1;
  end loop;
  return d;
end
$$;

-- Next receipt number for a gym/year, e.g. IFC-2026-0042. Row lock via upsert;
-- numbers are never reused, even when a payment is voided.
create or replace function public.next_receipt_no(p_gym_id uuid, p_year integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_no integer;
  v_prefix text;
begin
  insert into public.receipt_counters as rc (gym_id, year, last_no)
  values (p_gym_id, p_year, 1)
  on conflict (gym_id, year) do update set last_no = rc.last_no + 1
  returning rc.last_no into v_no;

  select g.receipt_prefix into v_prefix from public.gyms g where g.id = p_gym_id;
  return v_prefix || '-' || p_year || '-' || lpad(v_no::text, 4, '0');
end
$$;

-- Recomputes a member's cached status + inactive flag, and membership statuses.
create or replace function public.refresh_member_status(p_member_id uuid)
returns public.member_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_settings jsonb;
  v_today date;
  v_member record;
  v_ms record;
  v_status public.member_status;
  v_expiring int;
  v_inactive_days int;
begin
  select m.*, g.timezone as tz, g.settings as gym_settings
    into v_member
    from public.members m join public.gyms g on g.id = m.gym_id
   where m.id = p_member_id;
  if not found then
    return null;
  end if;

  v_tz := v_member.tz;
  v_settings := v_member.gym_settings;
  v_today := public.today_pk(v_tz);
  v_expiring := coalesce((v_settings ->> 'expiring_days')::int, 7);
  v_inactive_days := coalesce((v_settings ->> 'inactive_days')::int, 7);

  update public.memberships ms
     set status = case
                    when ms.end_date < v_today then 'expired'
                    when ms.start_date > v_today then 'upcoming'
                    else 'active'
                  end::public.membership_status
   where ms.member_id = p_member_id
     and ms.status <> 'cancelled'
     and ms.status is distinct from (case
                    when ms.end_date < v_today then 'expired'
                    when ms.start_date > v_today then 'upcoming'
                    else 'active'
                  end::public.membership_status);

  -- Current membership: one covering today first, else the latest-ending one.
  select ms.* into v_ms
    from public.memberships ms
   where ms.member_id = p_member_id and ms.status <> 'cancelled'
   order by (ms.start_date <= v_today and ms.end_date >= v_today) desc, ms.end_date desc
   limit 1;

  if not found or v_ms.end_date < v_today then
    v_status := 'expired';
  elsif exists (
    select 1 from public.freezes f
     where f.membership_id = v_ms.id and v_today between f.from_date and f.to_date
  ) then
    v_status := 'frozen';
  elsif v_ms.end_date - v_today < v_expiring then
    v_status := 'expiring';
  else
    v_status := 'active';
  end if;

  update public.members m
     set status = v_status,
         is_inactive = (
           v_status in ('active', 'expiring')
           and coalesce(m.last_checkin_date, m.join_date) <= v_today - v_inactive_days
         ),
         streak = case
                    when m.last_checkin_date is null then 0
                    when m.last_checkin_date >= public.previous_open_day(v_today, (
                      select g.weekly_off from public.gyms g where g.id = m.gym_id)) then m.streak
                    else 0
                  end
   where m.id = p_member_id;

  return v_status;
end
$$;

-- Current membership + plan for display (receipts, member card, check-in).
-- SECURITY INVOKER: RLS decides what the caller can see.
create or replace function public.current_membership(p_member_id uuid)
returns table (membership_id uuid, plan_name text, start_date date, end_date date, days_left integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select ms.id, p.name, ms.start_date, ms.end_date,
         (ms.end_date - public.today_pk(g.timezone))::int
    from public.memberships ms
    join public.plans p on p.id = ms.plan_id
    join public.gyms g on g.id = ms.gym_id
   where ms.member_id = p_member_id and ms.status <> 'cancelled'
   order by (ms.start_date <= public.today_pk(g.timezone)
             and ms.end_date >= public.today_pk(g.timezone)) desc,
            ms.end_date desc
   limit 1
$$;

-- ================================================================ memberships

-- Creates a membership + its invoice (and optional admission invoice).
-- Renewal before expiry starts the day after the current end; after expiry, today.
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
    case when v_last_end is not null and v_last_end >= v_today then v_last_end + 1 else v_today end
  );
  v_price := coalesce(p_price, v_plan.price);

  insert into public.memberships (id, gym_id, member_id, plan_id, start_date, end_date, price, discount, discount_reason)
  values (coalesce(p_id, gen_random_uuid()), v_gym, p_member_id, p_plan_id, v_start,
          v_start + v_plan.duration_days - 1, v_price, coalesce(p_discount, 0), nullif(trim(p_discount_reason), ''))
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

  return jsonb_build_object(
    'membership_id', v_ms_id, 'invoice_id', v_inv, 'admission_invoice_id', v_adm,
    'start_date', v_start, 'end_date', v_start + v_plan.duration_days - 1, 'replayed', false);
end
$$;

-- ================================================================ payments

-- One transaction: (optional renewal) + payment + receipt number + invoice balance.
-- Idempotent on p_id so offline replays never double-charge.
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
  p_screenshot_url text default null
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
    v_renewal := public.rpc_add_membership(p_member_id, p_plan_id, null, null, p_discount, p_discount_reason);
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
  return public.payment_result(v_payment.id) || jsonb_build_object('replayed', false);
end
$$;

-- Everything a receipt / WhatsApp message needs about one payment.
create or replace function public.payment_result(p_payment_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'payment', to_jsonb(p),
    'member', jsonb_build_object('id', m.id, 'full_name', m.full_name, 'phone', m.phone,
                                 'card_token', m.card_token, 'member_code', m.member_code),
    'invoice_balance', i.balance,
    'invoice_status', i.status,
    'member_balance', (select coalesce(sum(x.balance), 0) from public.invoices x where x.member_id = m.id),
    'membership', (select to_jsonb(cm) from public.current_membership(m.id) cm)
  )
  from public.payments p
  join public.members m on m.id = p.member_id
  left join public.invoices i on i.id = p.invoice_id
  where p.id = p_payment_id
$$;

-- Payments are voided, never deleted. Restores the invoice balance.
create or replace function public.rpc_void_payment(p_payment_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gym uuid := public.require_writable_gym();
  v_tz text;
  v_p public.payments;
  v_inv record;
begin
  if length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'void_reason_required' using errcode = '22023';
  end if;
  select p.* into v_p from public.payments p where p.id = p_payment_id and p.gym_id = v_gym for update;
  if not found then
    raise exception 'payment_not_found' using errcode = 'P0002';
  end if;
  if v_p.voided then
    return public.payment_result(v_p.id);
  end if;

  update public.payments
     set voided = true, void_reason = trim(p_reason), voided_at = now(), voided_by = auth.uid()
   where id = v_p.id;

  if v_p.invoice_id is not null then
    select g.timezone into v_tz from public.gyms g where g.id = v_gym;
    select i.* into v_inv from public.invoices i where i.id = v_p.invoice_id for update;
    update public.invoices i
       set balance = i.balance + v_p.amount,
           status = case
                      when i.balance + v_p.amount < i.amount_due then 'partial'
                      when i.due_date < public.today_pk(v_tz) then 'overdue'
                      else 'pending'
                    end::public.invoice_status
     where i.id = v_inv.id;
  end if;

  perform public.refresh_member_status(v_p.member_id);
  return public.payment_result(v_p.id);
end
$$;

-- ================================================================ freeze

create or replace function public.rpc_freeze(
  p_membership_id uuid,
  p_from date,
  p_to date,
  p_reason text default null
)
returns public.freezes
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gym uuid := public.require_writable_gym();
  v_ms record;
  v_days int := p_to - p_from + 1;
  v_used int;
  v_freeze public.freezes;
begin
  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'invalid_freeze_dates' using errcode = '22023';
  end if;

  select ms.*, p.freeze_max_days into v_ms
    from public.memberships ms join public.plans p on p.id = ms.plan_id
   where ms.id = p_membership_id and ms.gym_id = v_gym
   for update of ms;
  if not found or v_ms.status = 'cancelled' then
    raise exception 'membership_not_found' using errcode = 'P0002';
  end if;
  if p_from < v_ms.start_date or p_from > v_ms.end_date then
    raise exception 'freeze_outside_membership' using errcode = '22023';
  end if;
  if exists (select 1 from public.freezes f where f.membership_id = v_ms.id
              and daterange(f.from_date, f.to_date, '[]') && daterange(p_from, p_to, '[]')) then
    raise exception 'freeze_overlaps' using errcode = '22023';
  end if;

  select coalesce(sum(f.to_date - f.from_date + 1), 0) into v_used
    from public.freezes f where f.membership_id = v_ms.id;
  if v_used + v_days > v_ms.freeze_max_days then
    raise exception 'freeze_limit_exceeded' using errcode = '22023',
      detail = format('max=%s used=%s requested=%s', v_ms.freeze_max_days, v_used, v_days);
  end if;

  insert into public.freezes (gym_id, membership_id, from_date, to_date, reason)
  values (v_gym, v_ms.id, p_from, p_to, nullif(trim(p_reason), ''))
  returning * into v_freeze;

  -- frozen days are added to the end date right away (§8)
  update public.memberships set end_date = end_date + v_days where id = v_ms.id;
  perform public.refresh_member_status(v_ms.member_id);
  return v_freeze;
end
$$;

-- Ends a freeze early; unused frozen days are taken back off the end date.
create or replace function public.rpc_unfreeze(p_freeze_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gym uuid := public.require_writable_gym();
  v_f record;
  v_today date;
  v_unused int;
begin
  select f.*, ms.member_id, g.timezone into v_f
    from public.freezes f
    join public.memberships ms on ms.id = f.membership_id
    join public.gyms g on g.id = f.gym_id
   where f.id = p_freeze_id and f.gym_id = v_gym
   for update of f;
  if not found then
    raise exception 'freeze_not_found' using errcode = 'P0002';
  end if;

  v_today := public.today_pk(v_f.timezone);
  if v_today > v_f.to_date then
    raise exception 'freeze_already_ended' using errcode = '22023';
  end if;

  if v_today <= v_f.from_date then
    v_unused := v_f.to_date - v_f.from_date + 1;
    delete from public.freezes where id = v_f.id;
  else
    v_unused := v_f.to_date - v_today + 1;
    update public.freezes set to_date = v_today - 1 where id = v_f.id;
  end if;

  update public.memberships set end_date = end_date - v_unused where id = v_f.membership_id;
  perform public.refresh_member_status(v_f.member_id);
  return jsonb_build_object('freeze_id', v_f.id, 'days_returned', v_unused);
end
$$;

-- ================================================================ check-in

-- QR (member_code) or desk pick (member_id). One counted check-in per day.
-- Results: checked_in | already | expired | frozen | not_found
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
    'status', v_status, 'plan_name', v_cm.plan_name, 'end_date', v_cm.end_date
  );

  if p_id is not null then
    select c.* into v_existing from public.checkins c where c.id = p_id;
    if found then
      return jsonb_build_object('result', 'already', 'member', v_member_json,
        'checked_at', v_existing.checked_at, 'streak', v_m.streak);
    end if;
  end if;

  v_block := coalesce((v_g.settings ->> 'block_expired_checkin')::boolean, true);
  if v_status in ('expired', 'frozen') and v_block and not p_allow_expired then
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
    'warning', case when v_status in ('expired', 'frozen') then v_status::text end,
    'member', v_member_json, 'checked_at', v_at, 'streak', v_streak
  );
end
$$;

-- ================================================================ member card

create or replace function public.rpc_regenerate_card_token(p_member_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gym uuid := public.require_writable_gym();
  v_token text;
begin
  perform set_config('app.allow_card_token', 'on', true);
  update public.members
     set card_token = public.gen_card_token()
   where id = p_member_id and gym_id = v_gym
  returning card_token into v_token;
  perform set_config('app.allow_card_token', 'off', true);
  if v_token is null then
    raise exception 'member_not_found' using errcode = 'P0002';
  end if;
  return v_token;
end
$$;

-- Public member card data (§7.4). Only safe fields: never phone, CNIC, health
-- notes or other members. Executable by service_role only (member-card Edge Function).
create or replace function public.get_member_card(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_m record;
  v_cm record;
begin
  if p_token is null or length(p_token) < 24 then
    return null;
  end if;

  select m.id, m.full_name, m.photo_url, m.member_code, m.join_date, m.streak,
         m.last_checkin_date, g.id as gym_id, g.name as gym_name, g.logo_url, g.timings,
         g.weekly_off, g.whatsapp_phone, g.phone as gym_phone, g.timezone,
         g.settings ->> 'payment_accounts' as payment_accounts
    into v_m
    from public.members m join public.gyms g on g.id = m.gym_id
   where m.card_token = p_token and m.active and g.status <> 'suspended';
  if not found then
    return null;
  end if;

  perform public.refresh_member_status(v_m.id);
  select * into v_cm from public.current_membership(v_m.id);

  return jsonb_build_object(
    'gym', jsonb_build_object(
      'name', v_m.gym_name, 'logo_url', v_m.logo_url, 'timings', v_m.timings,
      'weekly_off', v_m.weekly_off, 'whatsapp_phone', coalesce(v_m.whatsapp_phone, v_m.gym_phone),
      'payment_accounts', v_m.payment_accounts),
    'member', jsonb_build_object(
      'full_name', v_m.full_name, 'photo_url', v_m.photo_url, 'member_code', v_m.member_code,
      'join_date', v_m.join_date, 'streak', v_m.streak,
      'status', (select m.status from public.members m where m.id = v_m.id)),
    'membership', case when v_cm.membership_id is null then null else jsonb_build_object(
      'plan_name', v_cm.plan_name, 'start_date', v_cm.start_date,
      'end_date', v_cm.end_date, 'days_left', v_cm.days_left) end,
    'dues', (select coalesce(sum(i.balance), 0) from public.invoices i where i.member_id = v_m.id),
    'receipts', coalesce((
      select jsonb_agg(r order by r.paid_at desc) from (
        select p.receipt_no, p.amount, p.method, p.paid_at
          from public.payments p
         where p.member_id = v_m.id and not p.voided
         order by p.paid_at desc limit 5) r), '[]'::jsonb)
  );
end
$$;

-- ================================================================ account

-- Clears the forced-change flag after the owner sets a new password.
create or replace function public.rpc_password_changed()
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles set must_change_password = false where id = auth.uid()
$$;

-- ================================================================ super admin

create or replace function public.require_super_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_super_admin() then
    raise exception 'super_admin_only' using errcode = '42501';
  end if;
end
$$;

create or replace function public.admin_log_action(p_gym_id uuid, p_action text, p_details jsonb default '{}')
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_super_admin();
  insert into public.admin_actions (actor_id, gym_id, action, details)
  values (auth.uid(), p_gym_id, p_action, coalesce(p_details, '{}'::jsonb));
end
$$;

create or replace function public.admin_set_gym_status(p_gym_id uuid, p_status public.gym_status, p_note text default null)
returns public.gyms
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_g public.gyms;
begin
  perform public.require_super_admin();
  update public.gyms set status = p_status where id = p_gym_id returning * into v_g;
  if not found then
    raise exception 'gym_not_found' using errcode = 'P0002';
  end if;
  perform public.admin_log_action(p_gym_id, 'set_status', jsonb_build_object('status', p_status, 'note', p_note));
  return v_g;
end
$$;

-- Records a platform payment and extends the subscription; lifts read-only.
create or replace function public.admin_record_subscription(
  p_gym_id uuid,
  p_amount bigint,
  p_method public.payment_method,
  p_period_from date,
  p_period_to date,
  p_note text default null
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
  insert into public.platform_payments (gym_id, amount, method, period_from, period_to, note)
  values (p_gym_id, p_amount, p_method, p_period_from, p_period_to, nullif(trim(p_note), ''));

  update public.gyms
     set subscription_end = greatest(subscription_end, p_period_to),
         status = case when status = 'read_only' then 'active' else status end
   where id = p_gym_id
  returning * into v_g;

  perform public.admin_log_action(p_gym_id, 'record_subscription',
    jsonb_build_object('amount', p_amount, 'period_to', p_period_to));
  return v_g;
end
$$;

-- Default plans + EN/UR message templates for a new gym (§2 step 5, §9).
create or replace function public.seed_gym_defaults(p_gym_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.plans (gym_id, name, duration_days, price, admission_fee, tag, freeze_max_days, sort, perks)
  values
    (p_gym_id, 'Monthly', 30, 3000, 1000, 'popular', 7, 1, '{}'),
    (p_gym_id, 'Quarterly', 90, 8000, 1000, null, 15, 2, '{}'),
    (p_gym_id, 'Half-yearly', 180, 15000, 0, null, 20, 3, '{}'),
    (p_gym_id, 'Annual', 365, 28000, 0, 'best_value', 30, 4, '{}');

  insert into public.message_templates (gym_id, key, language, body) values
    (p_gym_id, 'renewal', 'en', 'Assalam o Alaikum {member_name}, your {gym_name} membership ends on {end_date} ({days_left} days left). Fee: Rs {amount}. Pay via {payment_accounts}. Your card: {card_link}. Thank you!'),
    (p_gym_id, 'renewal', 'ur', 'السلام علیکم {member_name}، {gym_name} میں آپ کی ممبرشپ {end_date} کو ختم ہو رہی ہے ({days_left} دن باقی)۔ فیس: {amount} روپے۔ ادائیگی: {payment_accounts}۔ آپ کا کارڈ: {card_link}۔ شکریہ!'),
    (p_gym_id, 'overdue', 'en', 'Assalam o Alaikum {member_name}, your {gym_name} membership ended on {end_date}. Please renew: Rs {amount} via {payment_accounts}. Thank you!'),
    (p_gym_id, 'overdue', 'ur', 'السلام علیکم {member_name}، {gym_name} میں آپ کی ممبرشپ {end_date} کو ختم ہو گئی۔ براہ کرم تجدید کریں: {amount} روپے، ادائیگی: {payment_accounts}۔ شکریہ!'),
    (p_gym_id, 'due_fee', 'en', 'Assalam o Alaikum {member_name}, Rs {balance} is pending at {gym_name}. Pay via {payment_accounts}. Thank you!'),
    (p_gym_id, 'due_fee', 'ur', 'السلام علیکم {member_name}، {gym_name} میں آپ کے {balance} روپے باقی ہیں۔ ادائیگی: {payment_accounts}۔ شکریہ!'),
    (p_gym_id, 'inactive', 'en', 'Hi {member_name}, we missed you at {gym_name} this week! Your trainer {trainer_name} is waiting. See you today?'),
    (p_gym_id, 'inactive', 'ur', 'ہیلو {member_name}، اس ہفتے {gym_name} میں آپ کی کمی محسوس ہوئی! آپ کے ٹرینر {trainer_name} انتظار کر رہے ہیں۔ آج ملتے ہیں؟'),
    (p_gym_id, 'win_back', 'en', 'Assalam o Alaikum {member_name}, we would love to see you back at {gym_name}. Renew today and get back on track!'),
    (p_gym_id, 'win_back', 'ur', 'السلام علیکم {member_name}، ہم آپ کو {gym_name} میں دوبارہ دیکھنا چاہتے ہیں۔ آج ہی تجدید کریں!'),
    (p_gym_id, 'birthday', 'en', 'Happy birthday {member_name}! Wishing you a strong and healthy year from all of us at {gym_name}.'),
    (p_gym_id, 'birthday', 'ur', 'سالگرہ مبارک {member_name}! {gym_name} کی پوری ٹیم کی طرف سے صحت مند سال کی دعائیں۔'),
    (p_gym_id, 'lead_follow_up', 'en', 'Assalam o Alaikum {member_name}, thank you for visiting {gym_name}. Would you like to start your membership this week?'),
    (p_gym_id, 'lead_follow_up', 'ur', 'السلام علیکم {member_name}، {gym_name} آنے کا شکریہ۔ کیا آپ اس ہفتے ممبرشپ شروع کرنا چاہیں گے؟'),
    (p_gym_id, 'trial_ending', 'en', 'Hi {member_name}, your trial at {gym_name} ends on {end_date}. Join now to keep training!'),
    (p_gym_id, 'trial_ending', 'ur', 'ہیلو {member_name}، {gym_name} میں آپ کا ٹرائل {end_date} کو ختم ہو رہا ہے۔ ٹریننگ جاری رکھنے کے لیے ابھی جوائن کریں!'),
    (p_gym_id, 'welcome', 'en', 'Welcome to {gym_name}, {member_name}! Your membership card, QR for entry and receipts: {card_link}'),
    (p_gym_id, 'welcome', 'ur', '{gym_name} میں خوش آمدید {member_name}! آپ کا ممبرشپ کارڈ، داخلے کا QR اور رسیدیں: {card_link}'),
    (p_gym_id, 'receipt', 'en', 'Payment received ✔ {gym_name} · Receipt {receipt_no} · Rs {amount} · {plan} valid till {end_date}. Your card: {card_link}'),
    (p_gym_id, 'receipt', 'ur', 'ادائیگی موصول ✔ {gym_name} · رسید {receipt_no} · {amount} روپے · {plan} {end_date} تک۔ آپ کا کارڈ: {card_link}');
end
$$;

-- ================================================================ daily jobs (scheduled in 0600_cron)

create or replace function public.refresh_all_member_statuses()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  n integer := 0;
begin
  for r in select m.id from public.members m join public.gyms g on g.id = m.gym_id
            where m.active and g.status <> 'suspended' loop
    perform public.refresh_member_status(r.id);
    n := n + 1;
  end loop;
  return n;
end
$$;

create or replace function public.mark_overdue_invoices()
returns integer
language sql
security definer
set search_path = ''
as $$
  with u as (
    update public.invoices i
       set status = 'overdue'
      from public.gyms g
     where g.id = i.gym_id
       and i.balance > 0
       and i.balance = i.amount_due
       and i.status = 'pending'
       and i.due_date < public.today_pk(g.timezone)
    returning 1)
  select count(*)::int from u
$$;

-- Subscription ended -> read-only (view + export only). Data is never deleted.
create or replace function public.expire_gym_subscriptions()
returns integer
language sql
security definer
set search_path = ''
as $$
  with u as (
    update public.gyms g
       set status = 'read_only'
     where g.status = 'active'
       and g.subscription_end < public.today_pk(g.timezone)
       and not g.is_demo
    returning 1)
  select count(*)::int from u
$$;

-- ================================================================ views (RLS applies via security_invoker)

create view public.v_member_status
with (security_invoker = true)
as
select
  m.id, m.gym_id, m.member_code, m.full_name, m.phone, m.photo_url, m.gender,
  m.status, m.is_inactive, m.streak, m.last_checkin_at, m.join_date, m.trainer_id, m.active,
  cm.membership_id, cm.plan_name, cm.start_date, cm.end_date, cm.days_left,
  coalesce(d.balance, 0)::bigint as dues
from public.members m
left join lateral public.current_membership(m.id) cm on true
left join lateral (
  select sum(i.balance) as balance from public.invoices i where i.member_id = m.id
) d on true;

create view public.v_dues
with (security_invoker = true)
as
select i.id as invoice_id, i.gym_id, i.member_id, m.full_name, m.phone, i.type, i.description,
       i.amount_due, i.balance, i.due_date, i.status
  from public.invoices i
  join public.members m on m.id = i.member_id
 where i.balance > 0;

-- Home dashboard numbers for the caller's gym (RLS-scoped; super admin may pass a gym).
create or replace function public.v_today_dashboard(p_gym_id uuid default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_gym uuid := coalesce(p_gym_id, public.my_gym_id());
  v_tz text;
  v_today date;
  v_month_start date;
  v_expiring int;
  v_inactive int;
begin
  select g.timezone, (g.settings ->> 'expiring_days')::int into v_tz, v_expiring
    from public.gyms g where g.id = v_gym;
  if not found then
    return null;
  end if;
  v_today := public.today_pk(v_tz);
  v_month_start := date_trunc('month', v_today)::date;

  return jsonb_build_object(
    'today', v_today,
    'collected_month', (select coalesce(sum(p.amount), 0) from public.payments p
                         where p.gym_id = v_gym and not p.voided
                           and (p.paid_at at time zone v_tz)::date >= v_month_start),
    'expected_month', (select coalesce(sum(i.amount_due), 0) from public.invoices i
                        where i.gym_id = v_gym and i.due_date >= v_month_start
                          and i.due_date < (v_month_start + interval '1 month')::date),
    'due_today', (select count(*) from public.invoices i
                   where i.gym_id = v_gym and i.balance > 0 and i.due_date = v_today),
    'pending_amount', (select coalesce(sum(i.balance), 0) from public.invoices i
                        where i.gym_id = v_gym and i.balance > 0),
    'pending_members', (select count(distinct i.member_id) from public.invoices i
                         where i.gym_id = v_gym and i.balance > 0),
    'expiring', (select count(*) from public.members m
                  where m.gym_id = v_gym and m.active and m.status = 'expiring'),
    'inactive', (select count(*) from public.members m
                  where m.gym_id = v_gym and m.active and m.is_inactive),
    'checkins_today', (select count(*) from public.checkins c
                        where c.gym_id = v_gym and c.checkin_date = v_today),
    'new_leads', (select count(*) from public.leads l where l.gym_id = v_gym and l.stage = 'new'),
    'trials_ending', (select count(*) from public.leads l
                       where l.gym_id = v_gym and l.stage = 'trial'
                         and l.trial_end between v_today and v_today + 1)
  );
end
$$;

-- ================================================================ grants for this file

revoke execute on all functions in schema public from public, anon, authenticated;

grant execute on function
  public.today_pk(text), public.gen_card_token(), public.gen_member_code(),
  public.gen_receipt_prefix(text), public.my_gym_id(), public.is_super_admin(),
  public.gym_can_write(uuid), public.can_read_gym(uuid), public.can_write_gym(uuid),
  public.previous_open_day(date, smallint[]),
  public.rpc_add_membership(uuid, uuid, date, bigint, bigint, text, bigint, uuid),
  public.rpc_collect_payment(uuid, uuid, bigint, public.payment_method, uuid, uuid, bigint, text, timestamptz, text, text),
  public.rpc_void_payment(uuid, text),
  public.rpc_freeze(uuid, date, date, text),
  public.rpc_unfreeze(uuid),
  public.rpc_checkin(text, uuid, uuid, timestamptz, public.checkin_source, boolean),
  public.rpc_regenerate_card_token(uuid),
  public.rpc_password_changed(),
  public.admin_log_action(uuid, text, jsonb),
  public.admin_set_gym_status(uuid, public.gym_status, text),
  public.admin_record_subscription(uuid, bigint, public.payment_method, date, date, text),
  public.v_today_dashboard(uuid),
  public.current_membership(uuid)
to authenticated;

grant select on public.v_member_status, public.v_dues to authenticated;
grant execute on all functions in schema public to service_role;
grant select on public.v_member_status, public.v_dues to service_role;
-- get_member_card, seed_gym_defaults, next_receipt_no, refresh_* : service_role only
