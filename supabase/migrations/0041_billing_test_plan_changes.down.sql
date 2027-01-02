BEGIN;
DO $$ BEGIN
 IF to_regclass('public.billing_test_plan_changes') IS NOT NULL THEN
  IF EXISTS(SELECT 1 FROM public.billing_test_plan_changes) THEN RAISE EXCEPTION 'sandbox_plan_change_rollback_requires_empty_ledger'; END IF;
 END IF;
END $$;
DROP FUNCTION IF EXISTS public.reserve_billing_test_order_v2(uuid,uuid,text);
DROP FUNCTION IF EXISTS public.record_billing_test_snapshot_v2(uuid,text,text,text,text,timestamptz,timestamptz,jsonb,text,text,text,text,text,text);
ALTER TABLE public.billing_test_transactions DROP COLUMN IF EXISTS transaction_plan;
ALTER TABLE public.billing_test_orders DROP COLUMN IF EXISTS current_plan;
DROP TABLE IF EXISTS public.billing_test_plan_changes;
COMMIT;
