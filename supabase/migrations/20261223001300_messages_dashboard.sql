-- Gymery · 1300 · Phase 7: message queue generation, Home trend, richer member card.
--
--   format_amount(value, grouping)   2,48,600 (lakh) or 248,600 (international)
--   render_message(body, vars)       fills {placeholders}; unknown ones (e.g. {card_link})
--                                    stay for the app to fill (it knows the app URL)
--   generate_message_queue(gym)      today's reminders for one gym (idempotent)
--   generate_all_message_queues()    every active gym (07:00 PKT cron, see 1400)
--   rpc_generate_messages()          owner: refresh today's queue now (also idempotent)
--   dashboard_trend()                daily collections, this + last month (Home chart)
--   get_member_card(token)           + receipt descriptions, gym address / timezone

-- ================================================================ helpers

create or replace function public.format_amount(p_value bigint, p_grouping text default 'lakh')
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_digits text := abs(coalesce(p_value, 0))::text;
  v_head text;
  v_groups text := '';
begin
  if p_grouping = 'international' then
    v_digits := to_char(abs(coalesce(p_value, 0)), 'FM999,999,999,999,999,990');
  elsif length(v_digits) > 3 then
    v_head := left(v_digits, length(v_digits) - 3);
    while length(v_head) > 2 loop
      v_groups := ',' || right(v_head, 2) || v_groups;
      v_head := left(v_head, length(v_head) - 2);
    end loop;
    v_digits := v_head || v_groups || ',' || right(v_digits, 3);
  end if;
  return case when coalesce(p_value, 0) < 0 then '-' else '' end || v_digits;
end
$$;

create or replace function public.render_message(p_body text, p_vars jsonb)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_out text := p_body;
  v_key text;
  v_value text;
begin
  for v_key, v_value in select key, value from jsonb_each_text(coalesce(p_vars, '{}'::jsonb)) loop
    v_out := replace(v_out, '{' || v_key || '}', coalesce(v_value, ''));
  end loop;
  return v_out;
end
$$;

-- ================================================================ message queue (§8 reminders)

-- Today's reminders for one gym. Reasons (members only; leads arrive in Phase 8):
--   renewal   latest membership ends in N days, N in settings.reminder_days (default 7, 3, 1)
--   overdue   latest membership ended yesterday (D+1)
--   due_fee   unpaid balance on an invoice due today, then every 7 days while unpaid
--   inactive  no check-in for settings.inactive_days (once per inactive spell)
--   win_back  expired 15 / 30 / 60 days ago
--   birthday  date of birth is today (29 Feb → 28 Feb in other years)
-- The unique index (gym, reason, due_date, member) stops duplicates, so running it
-- again (cron + the owner opening the app) never adds a second copy.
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
    select m.id as member_id, m.full_name, m.dob, m.status, m.is_inactive,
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
     where b.end_date = v_today - 1
    union all
    select b.*, 'due_fee' from base b
     where exists (
       select 1 from public.invoices i
        where i.member_id = b.member_id and i.balance > 0
          and i.due_date <= v_today and (v_today - i.due_date) % 7 = 0)
    union all
    select b.*, 'inactive' from base b
     where b.status in ('active', 'expiring') and b.last_seen = v_today - v_inactive
    union all
    select b.*, 'win_back' from base b
     where b.status = 'expired' and (v_today - b.end_date) in (15, 30, 60)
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
    n := n + public.generate_message_queue(r.id);
  end loop;
  return n;
end
$$;

-- Owner: make sure today's queue exists (cron may not have run yet). Read-only or
-- support mode: does nothing.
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
  return public.generate_message_queue(v_gym);
end
$$;

-- Who sent it / when: filled by the database when the owner marks an item sent.
create or replace function public.message_queue_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'sent' and old.status is distinct from 'sent' then
    new.sent_at := coalesce(new.sent_at, now());
    new.sent_by := auth.uid();
  elsif new.status <> 'sent' then
    new.sent_at := null;
    new.sent_by := null;
  end if;
  return new;
end
$$;

drop trigger if exists message_queue_stamp on public.message_queue;
create trigger message_queue_stamp
  before update of status on public.message_queue
  for each row execute function public.message_queue_stamp();

-- ================================================================ Home trend

-- { "2026-12-01": 12000, ... } collected per day (Pakistan time), from the 1st of
-- last month. RLS applies (security invoker).
create or replace function public.dashboard_trend(p_gym_id uuid default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_gym uuid := coalesce(p_gym_id, public.my_gym_id());
  v_tz text;
  v_from date;
begin
  select g.timezone into v_tz from public.gyms g where g.id = v_gym;
  if not found then
    return null;
  end if;
  v_from := (date_trunc('month', public.today_pk(v_tz)) - interval '1 month')::date;
  return coalesce((
    select jsonb_object_agg(d, s)
      from (select (p.paid_at at time zone v_tz)::date as d, sum(p.amount) as s
              from public.payments p
             where p.gym_id = v_gym and not p.voided
               and p.paid_at >= (v_from::timestamp at time zone v_tz)
             group by 1) x), '{}'::jsonb);
end
$$;

-- ================================================================ member list

-- + card_token (appended, so the view can be replaced in place): the Messages screen
-- needs it for {card_link}. Owners could already read it from members.
create or replace view public.v_member_status
with (security_invoker = true)
as
select
  m.id, m.gym_id, m.member_code, m.full_name, m.phone, m.photo_url, m.gender,
  m.status, m.is_inactive, m.streak, m.last_checkin_at, m.join_date, m.trainer_id, m.active,
  cm.membership_id, cm.plan_name, cm.start_date, cm.end_date, cm.days_left,
  coalesce(d.balance, 0)::bigint as dues,
  m.card_token
from public.members m
left join lateral public.current_membership(m.id) cm on true
left join lateral (
  select sum(i.balance) as balance from public.invoices i where i.member_id = m.id
) d on true;

-- ================================================================ member card (§7.4)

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

  return jsonb_build_object(
    'gym', jsonb_build_object(
      'name', v_m.gym_name, 'logo_url', v_m.logo_url, 'timings', v_m.timings,
      'weekly_off', v_m.weekly_off, 'whatsapp_phone', coalesce(v_m.whatsapp_phone, v_m.gym_phone),
      'payment_accounts', v_m.payment_accounts, 'address', v_m.address, 'city', v_m.city,
      'timezone', v_m.timezone, 'receipt_footer', v_m.receipt_footer),
    'member', jsonb_build_object(
      'full_name', v_m.full_name, 'photo_url', v_m.photo_url, 'member_code', v_m.member_code,
      'join_date', v_m.join_date, 'streak', v_m.streak,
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
         order by p.paid_at desc limit 5) r), '[]'::jsonb)
  );
end
$$;

-- ================================================================ grants

revoke execute on function
  public.format_amount(bigint, text), public.render_message(text, jsonb),
  public.generate_message_queue(uuid), public.generate_all_message_queues(),
  public.rpc_generate_messages(), public.dashboard_trend(uuid), public.get_member_card(text)
from public, anon, authenticated;

grant execute on function public.rpc_generate_messages(), public.dashboard_trend(uuid)
to authenticated;

grant execute on function
  public.format_amount(bigint, text), public.render_message(text, jsonb),
  public.generate_message_queue(uuid), public.generate_all_message_queues(),
  public.rpc_generate_messages(), public.dashboard_trend(uuid), public.get_member_card(text)
to service_role;
