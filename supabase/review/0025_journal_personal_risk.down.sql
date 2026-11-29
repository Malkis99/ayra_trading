-- REVIEW ONLY: stop cloud writes without deleting a single object/history row.
-- Export/verify local + cloud backup first. Roll back application code separately.
BEGIN;
REVOKE EXECUTE ON FUNCTION public.journal_risk_read() FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.journal_risk_cas(bigint,uuid,jsonb) FROM authenticated;
COMMIT;
-- Keep risk_internal and all data. No DROP/TRUNCATE/DELETE is part of rollback.
