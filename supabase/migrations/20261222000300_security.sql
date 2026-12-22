-- Gymery · 0300 · security: helpers, integrity guards, RLS, grants (CLAUDE.md §10 "RLS (must)")
--
-- Model: one owner login per gym. An owner can only ever touch rows whose
-- gym_id = my_gym_id(). Super admin bypasses via is_super_admin(). Writes are
-- refused when the gym is read-only / suspended or the subscription has ended.
-- The anon role has no table or function access at all.

-- ================================================================ helpers

create or replace function public.my_gym_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select g.id from public.gyms g where g.owner_id = auth.uid()
$$;

create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select p.is_super_admin from public.profiles p where p.id = auth.uid()),
    false
  )
$$;

-- Gym accepts writes: active and subscription not ended (in the gym's timezone).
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
      and g.subscription_end >= public.today_pk(g.timezone)
  )
$$;

create or replace function public.can_read_gym(p_gym_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_gym_id = public.my_gym_id() or public.is_super_admin()
$$;

create or replace function public.can_write_gym(p_gym_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_super_admin()
      or (p_gym_id = public.my_gym_id() and public.gym_can_write(p_gym_id))
$$;

-- Raises unless the caller may write to their gym; returns that gym id.
create or replace function public.require_writable_gym()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_gym uuid := public.my_gym_id();
begin
  if v_gym is null then
    raise exception 'no_gym' using errcode = '42501';
  end if;
  if not public.gym_can_write(v_gym) then
    raise exception 'gym_read_only' using errcode = '42501';
  end if;
  return v_gym;
end
$$;

-- ================================================================ new auth user -> profile

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, phone)
  values (new.id, new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'phone')
  on conflict (id) do nothing;
  return new;
end
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ================================================================ integrity guards

-- Members: the card token is always server-generated and only changes through
-- rpc_regenerate_card_token (which sets app.allow_card_token for its transaction).
create or replace function public.guard_member_token()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.card_token := public.gen_card_token();
    if new.member_code is null then
      new.member_code := public.gen_member_code();
    end if;
  elsif new.card_token is distinct from old.card_token
        and coalesce(current_setting('app.allow_card_token', true), '') <> 'on' then
    raise exception 'card_token can only be changed with rpc_regenerate_card_token'
      using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger guard_member_token
  before insert or update on public.members
  for each row execute function public.guard_member_token();

-- Invoices start unpaid: balance = amount_due on insert.
create or replace function public.guard_invoice_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.balance := new.amount_due;
  new.status := 'pending';
  return new;
end
$$;

create trigger guard_invoice_insert
  before insert on public.invoices
  for each row execute function public.guard_invoice_insert();

-- Cross-gym integrity: a row can only reference rows of the same gym.
-- Composite FKs (gym_id, ref_id) -> parent (gym_id, id), alongside the plain FKs.
do $$
declare
  parent text;
  r record;
begin
  foreach parent in array array[
    'members', 'plans', 'trainers', 'memberships', 'invoices', 'leads', 'pt_packages', 'pt_sales'
  ] loop
    execute format('alter table public.%I add constraint %I unique (gym_id, id)', parent, parent || '_gym_id_id_key');
  end loop;

  for r in
    select * from (values
      ('members', 'trainer_id', 'trainers'),
      ('members', 'referred_by', 'members'),
      ('memberships', 'member_id', 'members'),
      ('memberships', 'plan_id', 'plans'),
      ('freezes', 'membership_id', 'memberships'),
      ('invoices', 'member_id', 'members'),
      ('invoices', 'membership_id', 'memberships'),
      ('payments', 'member_id', 'members'),
      ('payments', 'invoice_id', 'invoices'),
      ('checkins', 'member_id', 'members'),
      ('leads', 'converted_member_id', 'members'),
      ('message_queue', 'member_id', 'members'),
      ('message_queue', 'lead_id', 'leads'),
      ('pt_sales', 'member_id', 'members'),
      ('pt_sales', 'package_id', 'pt_packages'),
      ('pt_sales', 'trainer_id', 'trainers'),
      ('pt_sales', 'invoice_id', 'invoices'),
      ('pt_sessions', 'pt_sale_id', 'pt_sales'),
      ('pt_sessions', 'trainer_id', 'trainers'),
      ('workout_plans', 'member_id', 'members'),
      ('diet_plans', 'member_id', 'members'),
      ('measurements', 'member_id', 'members')
    ) as t (child, col, parent)
  loop
    execute format(
      'alter table public.%I add constraint %I foreign key (gym_id, %I) references public.%I (gym_id, id)',
      r.child, r.child || '_' || r.col || '_same_gym', r.col, r.parent
    );
  end loop;
end
$$;

-- ================================================================ RLS

do $$
declare
  t text;
begin
  -- every table in public gets RLS
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;

  -- standard gym-scoped policies
  foreach t in array array[
    'trainers', 'plans', 'members', 'memberships', 'freezes', 'invoices', 'payments',
    'checkins', 'leads', 'message_templates', 'message_queue', 'pt_packages', 'pt_sales',
    'pt_sessions', 'workout_plans', 'diet_plans', 'measurements', 'expenses'
  ] loop
    execute format(
      'create policy gym_select on public.%I for select to authenticated
         using ((select public.can_read_gym(gym_id)))', t);
    execute format(
      'create policy gym_insert on public.%I for insert to authenticated
         with check ((select public.can_write_gym(gym_id)))', t);
    execute format(
      'create policy gym_update on public.%I for update to authenticated
         using ((select public.can_write_gym(gym_id)))
         with check ((select public.can_write_gym(gym_id)))', t);
    -- payments are voided, never deleted (§8)
    if t <> 'payments' then
      execute format(
        'create policy gym_delete on public.%I for delete to authenticated
           using ((select public.can_write_gym(gym_id)))', t);
    end if;
  end loop;
end
$$;

-- gyms: owner reads/updates own; super admin everything (inserts via service role)
create policy gym_self_select on public.gyms for select to authenticated
  using (owner_id = (select auth.uid()) or (select public.is_super_admin()));
create policy gym_self_update on public.gyms for update to authenticated
  using ((select public.can_write_gym(id)))
  with check ((select public.can_write_gym(id)));

-- profiles: own row only (super admin can read all)
create policy profile_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_super_admin()));
create policy profile_update on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- platform payments: owner can see their own subscription history
create policy platform_payments_select on public.platform_payments for select to authenticated
  using ((select public.can_read_gym(gym_id)));

-- admin activity: super admin only
create policy admin_actions_select on public.admin_actions for select to authenticated
  using ((select public.is_super_admin()));

-- receipt_counters: no policies -> only security-definer functions touch it

-- ================================================================ grants

-- Start from nothing, then grant exactly what the client needs.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Full CRUD (RLS still applies)
grant select, insert, update, delete on
  public.trainers, public.plans, public.members, public.leads, public.message_templates,
  public.message_queue, public.pt_packages, public.workout_plans, public.diet_plans,
  public.measurements, public.expenses
to authenticated;

-- Read + limited writes; money/time-critical writes go through RPCs
grant select on public.memberships, public.freezes, public.payments, public.platform_payments,
  public.admin_actions, public.pt_sessions
to authenticated;
grant select, insert on public.invoices, public.pt_sales to authenticated;
grant update (description, due_date) on public.invoices to authenticated;
grant select, delete on public.checkins to authenticated;

grant select on public.gyms to authenticated;
grant update (
  name, logo_url, city, address, phone, whatsapp_phone, timings, weekly_off,
  receipt_prefix, receipt_footer, settings, setup_done, last_active_at
) on public.gyms to authenticated;

grant select on public.profiles to authenticated;
grant update (full_name, phone, language, theme) on public.profiles to authenticated;

-- Functions used by RLS policies and column defaults run as the caller
grant execute on function
  public.today_pk(text), public.gen_card_token(), public.gen_member_code(),
  public.gen_receipt_prefix(text), public.my_gym_id(), public.is_super_admin(),
  public.gym_can_write(uuid), public.can_read_gym(uuid), public.can_write_gym(uuid)
to authenticated;
