BEGIN;
DO $$ BEGIN
  IF to_regclass('public.billing_test_orders') IS NOT NULL THEN
    IF EXISTS(SELECT 1 FROM public.billing_test_orders) THEN RAISE EXCEPTION 'sandbox_ledger_rollback_requires_empty_ledger'; END IF;
  END IF;
END $$;
DROP FUNCTION IF EXISTS public.record_billing_test_snapshot(uuid,text,text,text,text,timestamptz,timestamptz,jsonb,text,text,text,text);
DROP TABLE IF EXISTS public.billing_test_events;
DROP TABLE IF EXISTS public.billing_test_transactions;
DROP TABLE IF EXISTS public.billing_test_orders;
COMMIT;
