-- Gymery · 0200 · core tables (CLAUDE.md §10)
-- Money is always integer rupees (bigint). Dates are Asia/Karachi.
-- Every gym table: gym_id, created_at, updated_at, created_by.

-- ================================================================ platform

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  phone text,
  language text not null default 'en' check (language in ('en', 'ur')),
  theme text not null default 'light' check (theme in ('light', 'dark')),
  must_change_password boolean not null default false,
  is_super_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.gyms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users (id) on delete restrict,
  name text not null check (length(trim(name)) between 2 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$'),
  logo_url text,
  city text,
  address text,
  phone text,
  whatsapp_phone text,
  timings jsonb not null default '{}'::jsonb,
  -- 0 = Sunday … 6 = Saturday (same as JS Date.getDay / Postgres dow)
  weekly_off smallint[] not null default '{}'
    check (weekly_off <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),
  receipt_prefix text not null check (receipt_prefix ~ '^[A-Z0-9]{2,6}$'),
  receipt_footer text,
  timezone text not null default 'Asia/Karachi',
  settings jsonb not null default jsonb_build_object(
    'expiring_days', 7,
    'inactive_days', 7,
    'reminder_days', jsonb_build_array(7, 3, 1),
    'block_expired_checkin', true,
    'digit_grouping', 'lakh',
    'payment_accounts', '',
    'language', 'en'
  ),
  plan_tier public.plan_tier not null default 'starter',
  subscription_end date not null,
  status public.gym_status not null default 'active',
  setup_done boolean not null default false,
  is_demo boolean not null default false,
  last_active_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.platform_payments (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  amount bigint not null check (amount > 0),
  method public.payment_method not null,
  period_from date not null,
  period_to date not null check (period_to >= period_from),
  note text,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create table public.admin_actions (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null default auth.uid(),
  gym_id uuid references public.gyms (id) on delete set null,
  action text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- ================================================================ gym data

create table public.trainers (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  phone text,
  salary bigint not null default 0 check (salary >= 0),
  commission_pct numeric(5, 2) not null default 0 check (commission_pct between 0 and 100),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  duration_days integer not null check (duration_days between 1 and 1095),
  price bigint not null check (price >= 0),
  admission_fee bigint not null default 0 check (admission_fee >= 0),
  perks text[] not null default '{}',
  tag text check (tag in ('popular', 'best_value')),
  freeze_max_days integer not null default 0 check (freeze_max_days >= 0),
  active boolean not null default true,
  sort integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  member_code text not null default public.gen_member_code(),
  full_name text not null check (length(trim(full_name)) > 0),
  -- stored as +923XXXXXXXXX
  phone text check (phone ~ '^\+923[0-9]{9}$'),
  gender public.gender,
  dob date,
  cnic text check (cnic ~ '^[0-9]{5}-?[0-9]{7}-?[0-9]$'),
  photo_url text,
  emergency_contact text,
  goal text,
  health_notes text,
  notes text,
  trainer_id uuid references public.trainers (id) on delete set null,
  join_date date not null default public.today_pk(),
  -- cached, refreshed by refresh_member_status() and daily cron
  status public.member_status not null default 'expired',
  is_inactive boolean not null default false,
  last_checkin_at timestamptz,
  last_checkin_date date,
  streak integer not null default 0,
  source public.lead_source,
  referred_by uuid references public.members (id) on delete set null,
  card_token text not null unique default public.gen_card_token(),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (gym_id, member_code)
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  plan_id uuid not null references public.plans (id) on delete restrict,
  start_date date not null,
  end_date date not null,
  price bigint not null check (price >= 0),
  discount bigint not null default 0 check (discount >= 0),
  discount_reason text,
  status public.membership_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check (end_date >= start_date),
  check (discount <= price),
  check (discount = 0 or length(trim(coalesce(discount_reason, ''))) > 0)
);

create table public.freezes (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  membership_id uuid not null references public.memberships (id) on delete cascade,
  from_date date not null,
  to_date date not null,
  reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check (to_date >= from_date)
);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  membership_id uuid references public.memberships (id) on delete set null,
  type public.invoice_type not null,
  description text,
  amount_due bigint not null check (amount_due > 0),
  due_date date not null default public.today_pk(),
  balance bigint not null check (balance >= 0),
  status public.invoice_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check (balance <= amount_due)
);

create table public.payments (
  -- client-generated UUIDs make offline sync idempotent (§12)
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete restrict,
  invoice_id uuid references public.invoices (id) on delete restrict,
  amount bigint not null check (amount > 0),
  method public.payment_method not null,
  paid_at timestamptz not null default now(),
  receipt_no text not null,
  screenshot_url text,
  note text,
  voided boolean not null default false,
  void_reason text,
  voided_at timestamptz,
  voided_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (gym_id, receipt_no),
  check (not voided or length(trim(coalesce(void_reason, ''))) > 0)
);

create table public.receipt_counters (
  gym_id uuid not null references public.gyms (id) on delete cascade,
  year integer not null,
  last_no integer not null default 0,
  primary key (gym_id, year)
);

create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  checked_at timestamptz not null default now(),
  checkin_date date not null,
  source public.checkin_source not null default 'qr',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  -- one check-in per member per day counts (§8)
  unique (member_id, checkin_date)
);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  phone text check (phone ~ '^\+923[0-9]{9}$'),
  source public.lead_source not null default 'walk_in',
  interest text,
  budget bigint check (budget >= 0),
  stage public.lead_stage not null default 'new',
  next_follow_up date,
  trial_start date,
  trial_end date,
  converted_member_id uuid references public.members (id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check (trial_end is null or trial_start is null or trial_end >= trial_start)
);

create table public.message_templates (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  key text not null,
  language text not null check (language in ('en', 'ur')),
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  unique (gym_id, key, language)
);

create table public.message_queue (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  member_id uuid references public.members (id) on delete cascade,
  lead_id uuid references public.leads (id) on delete cascade,
  reason public.message_reason not null,
  template_key text not null,
  text text not null,
  due_date date not null default public.today_pk(),
  status public.message_status not null default 'pending',
  sent_at timestamptz,
  sent_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check (num_nonnulls(member_id, lead_id) = 1)
);
-- never queue the same reminder twice for the same person + reason + date (§8)
create unique index message_queue_no_dupes
  on public.message_queue (gym_id, reason, due_date, coalesce(member_id, lead_id));

create table public.pt_packages (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  name text not null,
  sessions integer not null check (sessions > 0),
  price bigint not null check (price >= 0),
  validity_days integer not null check (validity_days > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create table public.pt_sales (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  package_id uuid references public.pt_packages (id) on delete set null,
  trainer_id uuid references public.trainers (id) on delete set null,
  invoice_id uuid references public.invoices (id) on delete set null,
  sessions_total integer not null check (sessions_total > 0),
  sessions_used integer not null default 0 check (sessions_used >= 0),
  price bigint not null check (price >= 0),
  start_date date not null default public.today_pk(),
  end_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  check (sessions_used <= sessions_total)
);

create table public.pt_sessions (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  pt_sale_id uuid not null references public.pt_sales (id) on delete cascade,
  trainer_id uuid references public.trainers (id) on delete set null,
  session_at timestamptz not null default now(),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create table public.workout_plans (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  member_id uuid references public.members (id) on delete cascade, -- null = gym template
  name text not null,
  days jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create table public.diet_plans (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  member_id uuid references public.members (id) on delete cascade, -- null = gym template
  name text not null,
  calories integer check (calories >= 0),
  protein integer check (protein >= 0),
  carbs integer check (carbs >= 0),
  fat integer check (fat >= 0),
  meals jsonb not null default '[]'::jsonb,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create table public.measurements (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  member_id uuid not null references public.members (id) on delete cascade,
  measured_on date not null default public.today_pk(),
  weight_kg numeric(5, 1),
  body_fat numeric(4, 1),
  chest numeric(5, 1),
  waist numeric(5, 1),
  arms numeric(5, 1),
  photo_url text,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  gym_id uuid not null references public.gyms (id) on delete cascade,
  category public.expense_category not null,
  amount bigint not null check (amount > 0),
  spent_on date not null default public.today_pk(),
  note text,
  receipt_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);

-- ================================================================ indexes

create index on public.trainers (gym_id);
create index on public.plans (gym_id, sort);
create index on public.members (gym_id, status);
create index on public.members (gym_id, full_name);
create index on public.members (gym_id, phone);
create index on public.memberships (member_id, end_date desc);
create index on public.memberships (gym_id, end_date);
create index on public.freezes (membership_id);
create index on public.invoices (gym_id, status, due_date);
create index on public.invoices (member_id);
create index on public.payments (gym_id, paid_at desc);
create index on public.payments (member_id, paid_at desc);
create index on public.payments (invoice_id);
create index on public.checkins (gym_id, checkin_date);
create index on public.leads (gym_id, stage);
create index on public.message_queue (gym_id, status, due_date);
create index on public.pt_sales (member_id);
create index on public.pt_sessions (pt_sale_id);
create index on public.measurements (member_id, measured_on);
create index on public.expenses (gym_id, spent_on);
create index on public.platform_payments (gym_id);
create index on public.admin_actions (gym_id, created_at desc);

-- ================================================================ updated_at triggers

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'gyms', 'trainers', 'plans', 'members', 'memberships', 'freezes',
    'invoices', 'payments', 'checkins', 'leads', 'message_templates', 'message_queue',
    'pt_packages', 'pt_sales', 'pt_sessions', 'workout_plans', 'diet_plans',
    'measurements', 'expenses'
  ] loop
    execute format(
      'create trigger set_updated_at before update on public.%I
         for each row execute function public.set_updated_at()', t);
  end loop;
end
$$;
