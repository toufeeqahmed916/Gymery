-- Gymery · 1100 · Phase 4 fixes found in live testing
--   1. "inactive" counts from when a member was added to Gymery
--   2. rpc_change_plan keeps imported (already paid) memberships free of dues

-- ================================================================ 1. inactive

-- Imported members keep their real (old) join date but have no check-in history in
-- Gymery yet, so the 0400 rule flagged every imported member as inactive on day one
-- (and Phase 7 reminders would have messaged all of them). Now inactivity counts from
-- the latest of: last check-in, join date, the day the member row was created.
-- Same function as 0400 otherwise; create or replace keeps its grants.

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
           and greatest(
                 m.last_checkin_date,
                 m.join_date,
                 (m.created_at at time zone coalesce(v_tz, 'Asia/Karachi'))::date
               ) <= v_today - v_inactive_days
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

-- Refresh the flag now for everyone, so imports already done stop showing "Inactive".
select public.refresh_member_status(m.id) from public.members m;

-- ================================================================ 2. change plan

-- Same as 1000 except: no new invoice when the membership had none (imported).
-- Corrects the plan / start / discount of a membership nobody has paid against yet
-- (a mistake at the desk). Paid memberships are renewed instead, never rewritten.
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
     set plan_id = v_plan.id, start_date = v_start, end_date = v_start + v_plan.duration_days - 1,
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
                            'end_date', v_start + v_plan.duration_days - 1);
end
$$;
