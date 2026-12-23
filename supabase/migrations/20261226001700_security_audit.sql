-- Gymery · 1700 · security audit before launch (CLAUDE.md §10 "RLS (must)")
--
--   1. gym settings are checked, and one gym's bad data can never stop the daily jobs of others
--   2. file links can only point into the gym's own folder
--   3. the demo gym is really read-only (§2 step 2)
--   4. permissions the app never uses are removed
--   5. a check-in id is only looked up inside the caller's gym

-- ================================================================ 1. settings + daily jobs

-- The daily jobs cast these values to numbers. Text in one gym's settings used to raise an
-- error inside the job and roll it back for every gym.
create or replace function public.valid_gym_settings(s jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(s) = 'object'
     and length(s::text) <= 8000
     and case when s ->> 'expiring_days' is null then true
              when s ->> 'expiring_days' ~ '^[0-9]{1,3}$'
                then (s ->> 'expiring_days')::int between 1 and 365
              else false end
     and case when s ->> 'inactive_days' is null then true
              when s ->> 'inactive_days' ~ '^[0-9]{1,3}$'
                then (s ->> 'inactive_days')::int between 1 and 365
              else false end
     and case when s ->> 'block_expired_checkin' is null then true
              else jsonb_typeof(s -> 'block_expired_checkin') = 'boolean' end
     and case when s ->> 'reminder_days' is null then true
              when jsonb_typeof(s -> 'reminder_days') <> 'array' then false
              else jsonb_array_length(s -> 'reminder_days') <= 20
                   and not exists (
                     select 1 from jsonb_array_elements_text(s -> 'reminder_days') x
                      where x is null or x !~ '^[0-9]{1,3}$')
         end
$$;
revoke execute on function public.valid_gym_settings(jsonb) from public, anon;
grant execute on function public.valid_gym_settings(jsonb) to authenticated, service_role;

-- "not valid": applies to every new write, without failing on an old row.
alter table public.gyms add constraint gyms_settings_valid
  check (public.valid_gym_settings(settings)) not valid;

create or replace function public.refresh_all_member_statuses()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_done integer;
  n integer := 0;
begin
  for r in select g.id from public.gyms g where g.status <> 'suspended' loop
    begin
      select count(public.refresh_member_status(m.id)) into v_done
        from public.members m where m.gym_id = r.id and m.active;
      n := n + v_done;
    exception when others then
      raise warning 'refresh_all_member_statuses: gym % skipped: %', r.id, sqlerrm;
    end;
  end loop;
  return n;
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
  v_done integer;
  n integer := 0;
begin
  for r in select g.id from public.gyms g where g.status = 'active' loop
    begin
      v_done := public.generate_message_queue(r.id) + public.generate_lead_queue(r.id);
      n := n + v_done;
    exception when others then
      raise warning 'generate_all_message_queues: gym % skipped: %', r.id, sqlerrm;
    end;
  end loop;
  return n;
end
$$;

-- ================================================================ 2. file links

-- The member card hands out a signed link for members.photo_url with full access, so a row
-- pointing at another gym's file would have opened it. Now such a row cannot exist.
create or replace function public.own_file(p_gym_id uuid, p_path text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_path is null
      or p_path ~ ('^' || p_gym_id::text || '/[A-Za-z0-9_/-]+[.](webp|jpg|jpeg|png)$')
$$;
revoke execute on function public.own_file(uuid, text) from public, anon;
grant execute on function public.own_file(uuid, text) to authenticated, service_role;

alter table public.members add constraint members_photo_own_gym
  check (public.own_file(gym_id, photo_url)) not valid;
alter table public.payments add constraint payments_screenshot_own_gym
  check (public.own_file(gym_id, screenshot_url)) not valid;
alter table public.expenses add constraint expenses_receipt_own_gym
  check (public.own_file(gym_id, receipt_url)) not valid;
alter table public.measurements drop constraint if exists measurements_photo_own_gym;
alter table public.measurements add constraint measurements_photo_own_gym
  check (public.own_file(gym_id, photo_url)) not valid;

-- The logo is shown on every member card and in the founder's panel: only a file uploaded
-- to this gym's own logo folder, never an outside address.
alter table public.gyms add constraint gyms_logo_own_gym
  check (
    logo_url is null
    or logo_url ~ ('^https?://([a-z0-9-]+[.]supabase[.]co|localhost:[0-9]+|127[.]0[.]0[.]1:[0-9]+)'
                   || '/storage/v1/object/public/logos/' || id::text || '/[A-Za-z0-9_-]+[.](webp|jpg|jpeg|png)$')
  ) not valid;

-- SVG files can carry scripts; the app always uploads WebP.
update storage.buckets
   set allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp']
 where id = 'logos';

-- ================================================================ 3. demo gym

-- Every prospect gets the demo login, so nobody may change or delete what the next one sees.
-- npm run demo:setup still fills it (service role).
create or replace function public.gym_can_write(p_gym_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.gyms g
    where g.id = p_gym_id
      and g.status = 'active'
      and not g.is_demo
      and g.subscription_end >= public.today_pk(g.timezone)
  )
$$;

-- ================================================================ 4. least privilege

-- Members are deactivated, never deleted (deleting would take their fee history along).
revoke delete on public.members from authenticated;
-- Charges, PT sales, check-ins and reminders are only written by the rpc_* functions.
revoke insert, update on public.invoices from authenticated;
revoke update (description, due_date) on public.invoices from authenticated;
revoke insert on public.pt_sales from authenticated;
revoke delete on public.checkins from authenticated;
revoke insert, delete on public.message_queue from authenticated;
-- Trigger function: nobody calls it directly.
revoke execute on function public.message_queue_stamp() from public, anon, authenticated;

-- ================================================================ 5. check-in

-- Same as 0400, except the id lookup is limited to the caller's gym.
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
    select c.* into v_existing from public.checkins c where c.id = p_id and c.gym_id = v_gym;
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
