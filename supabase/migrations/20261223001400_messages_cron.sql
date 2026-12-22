-- Gymery · 1400 · 07:00 PKT (02:00 UTC) daily: build today's WhatsApp reminder queue
-- for every active gym (§8). Runs after the 06:30 status refresh from 0600.
-- Re-running this file is safe: cron.schedule replaces a job with the same name.

select cron.schedule(
  'gymery-message-queue',
  '0 2 * * *',
  $$ select public.generate_all_message_queues(); $$
);
