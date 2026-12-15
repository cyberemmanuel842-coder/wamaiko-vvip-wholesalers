-- =============================================================================
-- Scheduled jobs (pg_cron is available on all Supabase projects).
-- Expires unpaid orders and lapsed "Reserve & Try On" holds every 5 minutes.
-- Restock WhatsApp/SMS alerts are dispatched by the `restock-alerts` Edge
-- Function, which the admin app calls after restocking and which you can also
-- schedule from the Dashboard (Edge Functions → Schedules / pg_net).
-- =============================================================================
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.unschedule(jobid) from cron.job where jobname = 'expire-stale-orders';
    perform cron.schedule('expire-stale-orders', '*/5 * * * *', 'select public.expire_stale_orders()');
  else
    raise notice 'pg_cron not available — schedule public.expire_stale_orders() externally (reservation-sweeper function).';
  end if;
end
$$;
