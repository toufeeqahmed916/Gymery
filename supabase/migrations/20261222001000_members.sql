-- Gymery · 1000 · member RPCs for the owner app (Phase 4)
--   rpc_add_member     one transaction: member + first membership + admission + first payment
--   rpc_import_members setup wizard: bulk insert from Excel/CSV with current end dates + dues
--   rpc_change_plan    fix the plan of a membership that has no payments yet
-- All SECURITY DEFINER, scoped with require_writable_gym() (same pattern as 0400).

-- ================================================================ add member

-- p_member keys: full_name, phone (+923XXXXXXXXX), gender, dob, cnic, photo_url,
-- emergency_contact, goal, health_notes, notes, trainer_id, join_date, source.
-- Idempotent on p_id (client-generated) so a double tap / offline replay adds one member.
-- The first payment pays the admission invoice first, then the membership invoice.
create or replace function public.rpc_add_member(
  p_id uuid,
  p_member jsonb,
  p_plan_id uuid default null,
  p_start_date date default null,
  p_discount bigint default 0,
  p_discount_reason text default null,
  p_admission_fee bigint default 0,
  p_payment_amount bigint default 0,
  p_payment_method public.payment_method default 'cash'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gym uuid := public.require_writable_gym();
  v_m public.members;
  v_ms jsonb;
  v_left bigint := coalesce(p_payment_amount, 0);
  v_pay bigint;
  v_inv record;
  v_receipts text[] := '{}';
  v_res jsonb;
begin
  if p_id is null then
    raise exception 'member_id_required' using errcode = '22023';
  end if;

  select m.* into v_m from public.members m where m.id = p_id;
  if found then
    if v_m.gym_id <> v_gym then
      raise exception 'member_id_conflict' using errcode = '42501';
    end if;
    return jsonb_build_object('member_id', v_m.id, 'member_code', v_m.member_code,
                              'card_token', v_m.card_token, 'replayed', true);
  end if;

  if v_left < 0 then
    raise exception 'invalid_amount' using errcode = '22023';
  end if;
  if p_member ->> 'trainer_id' is not null and not exists (
    select 1 from public.trainers t where t.id = (p_member ->> 'trainer_id')::uuid and t.gym_id = v_gym
  ) then
    raise exception 'trainer_not_found' using errcode = 'P0002';
  end if;

  insert into public.members (
    id, gym_id, full_name, phone, gender, dob, cnic, photo_url, emergency_contact,
    goal, health_notes, notes, trainer_id, join_date, source
  ) values (
    p_id, v_gym,
    trim(p_member ->> 'full_name'),
    nullif(p_member ->> 'phone', ''),
    nullif(p_member ->> 'gender', '')::public.gender,
    nullif(p_member ->> 'dob', '')::date,
    nullif(p_member ->> 'cnic', ''),
    nullif(p_member ->> 'photo_url', ''),
    nullif(trim(p_member ->> 'emergency_contact'), ''),
    nullif(trim(p_member ->> 'goal'), ''),
    nullif(trim(p_member ->> 'health_notes'), ''),
    nullif(trim(p_member ->> 'notes'), ''),
    nullif(p_member ->> 'trainer_id', '')::uuid,
    coalesce(nullif(p_member ->> 'join_date', '')::date,
             public.today_pk((select g.timezone from public.gyms g where g.id = v_gym))),
    nullif(p_member ->> 'source', '')::public.lead_source
  )
  returning * into v_m;

  if p_plan_id is not null then
    v_ms := public.rpc_add_membership(v_m.id, p_plan_id, p_start_date, null,
                                      p_discount, p_discount_reason, p_admission_fee);
  elsif coalesce(p_admission_fee, 0) > 0 then
    raise exception 'plan_required' using errcode = '22023';
  end if;

  -- first payment: admission invoice first, then membership
  if v_left > 0 then
    for v_inv in
      select i.id, i.balance from public.invoices i
       where i.member_id = v_m.id and i.balance > 0
       order by (i.type = 'admission') desc, i.created_at
    loop
      exit when v_left = 0;
      v_pay := least(v_left, v_inv.balance);
      v_res := public.rpc_collect_payment(gen_random_uuid(), v_m.id, v_pay, p_payment_method, v_inv.id);
      v_receipts := v_receipts || (v_res -> 'payment' ->> 'receipt_no');
      v_left := v_left - v_pay;
    end loop;
    if v_left > 0 then
      raise exception 'amount_exceeds_balance' using errcode = '22023';
    end if;
  end if;

  perform public.refresh_member_status(v_m.id);

  return jsonb_build_object(
    'member_id', v_m.id, 'member_code', v_m.member_code, 'card_token', v_m.card_token,
    'membership', v_ms, 'receipts', to_jsonb(v_receipts),
    'balance', (select coalesce(sum(i.balance), 0) from public.invoices i where i.member_id = v_m.id),
    'replayed', false);
end
$$;

-- ================================================================ import

-- p_rows: [{ full_name, phone, gender, join_date, plan_id, end_date, dues, notes }]
-- Members coming from a paper register usually have already paid: the membership is
-- recorded without an invoice (start = end - duration + 1). "dues" becomes an
-- "Opening balance" invoice. Duplicate decisions are made in the wizard preview.
create or replace function public.rpc_import_members(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_gym uuid := public.require_writable_gym();
  v_tz text;
  v_today date;
  v_row jsonb;
  v_member_id uuid;
  v_plan record;
  v_end date;
  v_start date;
  v_dues bigint;
  v_count int := 0;
  v_with_plan int := 0;
  v_with_dues int := 0;
begin
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'invalid_input' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 2000 then
    raise exception 'too_many_rows' using errcode = '22023';
  end if;

  select g.timezone into v_tz from public.gyms g where g.id = v_gym;
  v_today := public.today_pk(v_tz);

  for v_row in select * from jsonb_array_elements(p_rows) loop
    insert into public.members (gym_id, full_name, phone, gender, join_date, notes, source)
    values (
      v_gym,
      trim(v_row ->> 'full_name'),
      nullif(v_row ->> 'phone', ''),
      nullif(v_row ->> 'gender', '')::public.gender,
      coalesce(nullif(v_row ->> 'join_date', '')::date, v_today),
      nullif(trim(v_row ->> 'notes'), ''),
      'other'
    )
    returning id into v_member_id;
    v_count := v_count + 1;

    v_end := nullif(v_row ->> 'end_date', '')::date;
    if nullif(v_row ->> 'plan_id', '') is not null and v_end is not null then
      select p.* into v_plan from public.plans p
       where p.id = (v_row ->> 'plan_id')::uuid and p.gym_id = v_gym;
      if not found then
        raise exception 'plan_not_found' using errcode = 'P0002';
      end if;
      v_start := v_end - v_plan.duration_days + 1;
      insert into public.memberships (gym_id, member_id, plan_id, start_date, end_date, price)
      values (v_gym, v_member_id, v_plan.id, v_start, v_end, v_plan.price);
      v_with_plan := v_with_plan + 1;
    end if;

    v_dues := coalesce(nullif(v_row ->> 'dues', '')::bigint, 0);
    if v_dues < 0 then
      raise exception 'invalid_amount' using errcode = '22023';
    end if;
    if v_dues > 0 then
      insert into public.invoices (gym_id, member_id, type, description, amount_due, due_date, balance)
      values (v_gym, v_member_id, 'other', 'Opening balance', v_dues, v_today, v_dues);
      v_with_dues := v_with_dues + 1;
    end if;

    perform public.refresh_member_status(v_member_id);
  end loop;

  return jsonb_build_object('imported', v_count, 'with_plan', v_with_plan, 'with_dues', v_with_dues);
end
$$;

-- ================================================================ change plan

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

  delete from public.invoices i where i.membership_id = v_ms.id;

  update public.memberships
     set plan_id = v_plan.id, start_date = v_start, end_date = v_start + v_plan.duration_days - 1,
         price = v_price, discount = coalesce(p_discount, 0),
         discount_reason = nullif(trim(p_discount_reason), '')
   where id = v_ms.id;

  if v_price - coalesce(p_discount, 0) > 0 then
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

-- ================================================================ support mode

-- Super admin opens a gym "as its owner" (read-only). Logged for the gym's trust.
create or replace function public.admin_support_view(p_gym_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.admin_log_action(p_gym_id, 'support_view', '{}'::jsonb);
end
$$;

-- ================================================================ grants

revoke execute on function
  public.rpc_add_member(uuid, jsonb, uuid, date, bigint, text, bigint, bigint, public.payment_method),
  public.rpc_import_members(jsonb),
  public.rpc_change_plan(uuid, uuid, date, bigint, text),
  public.admin_support_view(uuid)
from public, anon;

grant execute on function
  public.rpc_add_member(uuid, jsonb, uuid, date, bigint, text, bigint, bigint, public.payment_method),
  public.rpc_import_members(jsonb),
  public.rpc_change_plan(uuid, uuid, date, bigint, text),
  public.admin_support_view(uuid)
to authenticated, service_role;
