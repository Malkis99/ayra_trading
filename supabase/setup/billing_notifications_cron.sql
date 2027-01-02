-- Run separately after 0043 has passed staging acceptance. Requires an existing pg_cron extension.
BEGIN;
DO $$
BEGIN
  IF to_regprocedure('public.process_billing_expiry_notifications(integer)') IS NULL THEN
    RAISE EXCEPTION 'apply_0043_first';
  END IF;
  PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname='ayra-billing-expiry' AND username=current_user;
END $$;
SELECT cron.schedule('ayra-billing-expiry', '*/15 * * * *', $job$
  SELECT public.process_billing_expiry_notifications(500);
$job$);
COMMIT;
-- Stop: SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname='ayra-billing-expiry' AND username=current_user;
