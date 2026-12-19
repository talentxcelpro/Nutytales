-- Enable pg_cron and pg_net if not already enabled
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Track sent reorder reminders so we never email the same order twice
create table if not exists public.reorder_reminders_sent (
  order_id text primary key,
  email text not null,
  sent_at timestamptz not null default now()
);

-- Schedule daily 10:00 AM IST (04:30 UTC) job calling the Next.js reorder-reminders endpoint
select cron.schedule(
  'nutytales-21-day-reorder-reminder',
  '30 4 * * *',
  $$
  select net.http_post(
    url := 'https://nutytales.com/api/cron/reorder-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.cron_secret', true)
    ),
    body := '{}'::jsonb
  );
  $$
);
