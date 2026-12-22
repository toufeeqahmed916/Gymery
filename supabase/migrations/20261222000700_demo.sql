-- Gymery · 0700 · demo gym data (CLAUDE.md §2 step 2: founder demos a seeded gym)
-- seed_demo_data(gym) wipes the gym's data and fills realistic sample content.
-- Used by scripts/setup-demo.ts and the super admin "demo gym reset". Service role only.

create or replace function public.seed_demo_data(p_gym_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date;
  v_tz text;
  v_is_demo boolean;
  v_plans uuid[];
  v_plan record;
  v_trainers uuid[];
  v_member uuid;
  v_ms uuid;
  v_inv uuid;
  v_start date;
  v_paid bigint;
  v_n int := 0;
  first_m text[] := array['Ali','Usman','Bilal','Hamza','Ahmed','Zain','Faisal','Hassan','Saad','Omar','Danish','Imran','Kashif','Waqas','Shahzaib'];
  first_f text[] := array['Sara','Hina','Ayesha','Fatima','Maryam','Zara','Amna','Mahnoor','Iqra','Sana'];
  last_n text[] := array['Raza','Khan','Tariq','Javed','Ahmed','Malik','Qureshi','Butt','Sheikh','Chaudhry','Iqbal','Hussain','Siddiqui','Mirza'];
  v_methods public.payment_method[] := array['cash','cash','jazzcash','easypaisa','bank','cash','jazzcash']::public.payment_method[];
  i int;
  d int;
  v_name text;
  v_gender public.gender;
  v_offset int;
begin
  select g.timezone, g.is_demo into v_tz, v_is_demo from public.gyms g where g.id = p_gym_id;
  if not found then
    raise exception 'gym_not_found';
  end if;
  if not v_is_demo then
    raise exception 'seed_demo_data only runs on gyms with is_demo = true';
  end if;
  v_today := public.today_pk(v_tz);
  perform setseed(0.42);

  -- wipe (payments first: they restrict member deletes)
  delete from public.payments where gym_id = p_gym_id;
  delete from public.message_queue where gym_id = p_gym_id;
  delete from public.checkins where gym_id = p_gym_id;
  delete from public.invoices where gym_id = p_gym_id;
  delete from public.leads where gym_id = p_gym_id;
  delete from public.members where gym_id = p_gym_id;
  delete from public.plans where gym_id = p_gym_id;
  delete from public.trainers where gym_id = p_gym_id;
  delete from public.expenses where gym_id = p_gym_id;
  delete from public.message_templates where gym_id = p_gym_id;
  delete from public.receipt_counters where gym_id = p_gym_id;

  perform public.seed_gym_defaults(p_gym_id);
  select array_agg(p.id order by p.sort) into v_plans from public.plans p where p.gym_id = p_gym_id;

  insert into public.trainers (gym_id, name, phone, salary, commission_pct)
  values (p_gym_id, 'Coach Adeel', '+923001110001', 45000, 20),
         (p_gym_id, 'Coach Rabia', '+923001110002', 40000, 20);
  select array_agg(t.id) into v_trainers from public.trainers t where t.gym_id = p_gym_id;

  for i in 1..28 loop
    if i % 3 = 0 then
      v_gender := 'female';
      v_name := first_f[1 + (i * 7) % array_length(first_f, 1)];
    else
      v_gender := 'male';
      v_name := first_m[1 + (i * 5) % array_length(first_m, 1)];
    end if;
    v_name := v_name || ' ' || last_n[1 + (i * 3) % array_length(last_n, 1)];

    insert into public.members (gym_id, full_name, phone, gender, join_date, trainer_id, source,
                                last_checkin_date, last_checkin_at, streak)
    values (p_gym_id, v_name, '+92300' || lpad((1000000 + i * 7919)::text, 7, '0'), v_gender,
            v_today - (30 + i * 9), case when i % 4 = 0 then v_trainers[1 + i % 2] end,
            (array['walk_in','referral','instagram','facebook','call']::public.lead_source[])[1 + i % 5],
            null, null, 0)
    returning id into v_member;

    -- spread end dates: some expired, some expiring, most active
    v_offset := case
      when i <= 4 then -(5 + i * 6)       -- expired
      when i <= 10 then (i - 5)           -- expiring (0..5 days left)
      else 8 + (i * 4) % 60               -- active
    end;
    select p.* into v_plan from public.plans p where p.id = v_plans[case when i % 5 = 0 then 2 when i % 11 = 0 then 4 else 1 end];
    v_start := v_today + v_offset - v_plan.duration_days + 1;

    insert into public.memberships (gym_id, member_id, plan_id, start_date, end_date, price)
    values (p_gym_id, v_member, v_plan.id, v_start, v_start + v_plan.duration_days - 1, v_plan.price)
    returning id into v_ms;

    insert into public.invoices (gym_id, member_id, membership_id, type, description, amount_due, due_date, balance)
    values (p_gym_id, v_member, v_ms, 'membership', v_plan.name, v_plan.price, v_start, 0)
    returning id into v_inv;

    -- most paid in full, some partial, a few unpaid
    v_paid := case when i % 9 = 0 then 0 when i % 6 = 0 then v_plan.price / 2 else v_plan.price end;
    if v_paid > 0 then
      insert into public.payments (gym_id, member_id, invoice_id, amount, method, paid_at, receipt_no)
      values (p_gym_id, v_member, v_inv, v_paid, v_methods[1 + i % array_length(v_methods, 1)],
              ((greatest(v_start, v_today - 25))::timestamp + make_interval(hours => 7 + i % 12)) at time zone v_tz,
              public.next_receipt_no(p_gym_id, extract(year from greatest(v_start, v_today - 25))::int));
      update public.invoices
         set balance = v_plan.price - v_paid,
             status = case when v_paid = v_plan.price then 'paid' else 'partial' end::public.invoice_status
       where id = v_inv;
    end if;

    -- check-ins over the last 14 days for active members (not every day)
    if v_offset >= 0 then
      for d in 0..13 loop
        if (i + d) % 3 <> 0 and not (i % 7 = 0 and d < 9) then
          insert into public.checkins (gym_id, member_id, checked_at, checkin_date, source)
          values (p_gym_id, v_member,
                  ((v_today - d)::timestamp + make_interval(hours => 6 + (i + d) % 14, mins => (i * 7) % 60)) at time zone v_tz,
                  v_today - d, 'qr')
          on conflict do nothing;
        end if;
      end loop;
      update public.members m
         set last_checkin_date = c.d, last_checkin_at = c.at,
             streak = case when c.d >= v_today - 1 then 1 + (i % 9) else 0 end
        from (select max(checkin_date) as d, max(checked_at) as at
                from public.checkins where member_id = v_member) c
       where m.id = v_member;
    end if;

    perform public.refresh_member_status(v_member);
    v_n := v_n + 1;
  end loop;

  insert into public.leads (gym_id, name, phone, source, interest, stage, next_follow_up, trial_start, trial_end)
  values
    (p_gym_id, 'Arslan Shah', '+923211234501', 'walk_in', 'Monthly + cardio', 'new', v_today, null, null),
    (p_gym_id, 'Noor Fatima', '+923211234502', 'instagram', 'Ladies timing', 'new', v_today + 1, null, null),
    (p_gym_id, 'Taimoor Ali', '+923211234503', 'referral', 'Personal training', 'trial', v_today, v_today - 2, v_today),
    (p_gym_id, 'Kamran Akmal', '+923211234504', 'call', 'Quarterly', 'contacted', v_today + 3, null, null);

  insert into public.expenses (gym_id, category, amount, spent_on, note)
  values
    (p_gym_id, 'rent', 120000, date_trunc('month', v_today)::date, 'Monthly rent'),
    (p_gym_id, 'electricity', 38500, date_trunc('month', v_today)::date + 4, 'K-Electric bill'),
    (p_gym_id, 'salaries', 85000, date_trunc('month', v_today)::date + 1, 'Trainers'),
    (p_gym_id, 'maintenance', 6500, v_today - 3, 'Treadmill belt');

  update public.gyms set setup_done = true where id = p_gym_id;
  return jsonb_build_object('members', v_n);
end
$$;

revoke execute on function public.seed_demo_data(uuid) from public, anon, authenticated;
grant execute on function public.seed_demo_data(uuid) to service_role;
