-- Gymery · 0600 · daily jobs with pg_cron (free on Supabase). Times are UTC.
--   06:30 PKT = 01:30 UTC : overdue invoices, member statuses, inactive flags, streak resets
--   00:15 PKT = 19:15 UTC : subscriptions ended -> read-only
-- The 07:00 PKT message-queue job is added in Phase 7 (messages).

create extension if not exists pg_cron;

select cron.schedule(
  'gymery-daily-statuses',
  '30 1 * * *',
  $$ select public.mark_overdue_invoices(); select public.refresh_all_member_statuses(); $$
);

select cron.schedule(
  'gymery-expire-subscriptions',
  '15 19 * * *',
  $$ select public.expire_gym_subscriptions(); $$
);
