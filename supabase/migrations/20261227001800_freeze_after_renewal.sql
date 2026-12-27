-- Gymery · 1800 · freezing a member who has already renewed (CLAUDE.md §8 "Freeze")
--
--   Frozen days made the current plan end later, but the next plan kept its start date.
--   The two overlapped and the member lost the frozen days. Now the next plan (and the due
--   date of its unpaid fee) moves with it, and moves back on unfreeze.
--
-- Run once in the SQL Editor, then: notify pgrst, 'reload schema';

-- Internal: moves every plan of this member that starts after p_after by p_days.
create or replace function public.shift_next_memberships(p_member_id uuid, p_after date, p_days int)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_days = 0 then
    return;
  end if;
  update public.invoices i
     set due_date = i.due_date + p_days
    from public.memberships ms
   where i.membership_id = ms.id and i.type = 'membership' and i.balance > 0
     and ms.member_id = p_member_id and ms.status <> 'cancelled' and ms.start_date > p_after;
  update public.memberships ms
     set start_date = ms.start_date + p_days, end_date = ms.end_date + p_days
   where ms.member_id = p_member_id and ms.status <> 'cancelled' and ms.start_date > p_after;
end
$$;
revoke execute on function public.shift_next_memberships(uuid, date, int) from public, anon, authenticated;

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
  v_shift int;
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
  -- already renewed: the next plan moves later by as many days as the two would overlap
  select greatest(v_ms.end_date + v_days + 1 - min(ms.start_date), 0) into v_shift
    from public.memberships ms
   where ms.member_id = v_ms.member_id and ms.status <> 'cancelled' and ms.start_date > v_ms.end_date;
  perform public.shift_next_memberships(v_ms.member_id, v_ms.end_date, coalesce(v_shift, 0));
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
  select f.*, ms.member_id, ms.end_date, g.timezone into v_f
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
  -- the next plan follows straight after this one: bring it back by the same days
  if exists (select 1 from public.memberships ms
              where ms.member_id = v_f.member_id and ms.status <> 'cancelled'
                and ms.start_date = v_f.end_date + 1) then
    perform public.shift_next_memberships(v_f.member_id, v_f.end_date, -v_unused);
  end if;
  perform public.refresh_member_status(v_f.member_id);
  return jsonb_build_object('freeze_id', v_f.id, 'days_returned', v_unused);
end
$$;
