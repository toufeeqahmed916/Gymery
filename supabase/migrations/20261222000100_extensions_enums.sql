-- Gymery · 0100 · extensions, enums, pure utility functions
-- CLAUDE.md §8 (business rules), §10 (database)

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- enums

create type public.gym_status as enum ('active', 'read_only', 'suspended');
create type public.plan_tier as enum ('starter', 'growth', 'pro');
create type public.member_status as enum ('active', 'expiring', 'expired', 'frozen');
create type public.gender as enum ('male', 'female', 'other');
create type public.membership_status as enum ('upcoming', 'active', 'expired', 'cancelled');
create type public.invoice_type as enum ('membership', 'admission', 'pt', 'product', 'other');
create type public.invoice_status as enum ('pending', 'partial', 'paid', 'overdue');
create type public.payment_method as enum ('cash', 'jazzcash', 'easypaisa', 'bank', 'raast', 'other');
create type public.checkin_source as enum ('qr', 'manual', 'offline_sync');
create type public.lead_source as enum ('walk_in', 'call', 'instagram', 'facebook', 'referral', 'other');
create type public.lead_stage as enum ('new', 'contacted', 'trial', 'joined', 'lost');
create type public.message_status as enum ('pending', 'sent', 'skipped');
create type public.message_reason as enum (
  'renewal', 'overdue', 'due_fee', 'inactive', 'win_back', 'birthday',
  'lead_follow_up', 'trial_ending', 'welcome', 'receipt'
);
create type public.expense_category as enum (
  'rent', 'electricity', 'salaries', 'equipment', 'maintenance', 'marketing', 'other'
);

-- ---------------------------------------------------------------- utilities

-- Today's date in a gym's timezone (default Pakistan). All date logic uses this.
create or replace function public.today_pk(p_tz text default 'Asia/Karachi')
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone coalesce(p_tz, 'Asia/Karachi'))::date
$$;

-- Unguessable URL-safe member card token (32 chars, 192 bits).
create or replace function public.gen_card_token()
returns text
language sql
volatile
set search_path = ''
as $$
  select translate(encode(extensions.gen_random_bytes(24), 'base64'), '+/=', '-_')
$$;

-- Short member code for QR / desk lookup: 6 chars, no ambiguous characters (0 O 1 I L).
create or replace function public.gen_member_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  bytes bytea := extensions.gen_random_bytes(6);
  code text := '';
begin
  for i in 0..5 loop
    code := code || substr(alphabet, (get_byte(bytes, i) % length(alphabet)) + 1, 1);
  end loop;
  return code;
end
$$;

-- Default receipt prefix from gym name initials: "Iron Fitness Club" -> "IFC",
-- single word "Powerhouse" -> "POW", nothing usable -> "GYM".
create or replace function public.gen_receipt_prefix(p_name text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  clean text := upper(regexp_replace(coalesce(p_name, ''), '[^A-Za-z0-9 ]', '', 'g'));
  initials text := '';
  w text;
begin
  foreach w in array regexp_split_to_array(trim(clean), '\s+') loop
    if w <> '' then
      initials := initials || left(w, 1);
    end if;
  end loop;
  if length(initials) >= 2 then
    return left(initials, 5);
  end if;
  clean := replace(clean, ' ', '');
  if length(clean) >= 2 then
    return left(clean, 3);
  end if;
  return 'GYM';
end
$$;

-- Keeps updated_at fresh on every table that has it.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;
