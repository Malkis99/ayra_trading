-- Prepared rollback only. NOT automatic. Requires independent review and explicit approval.
-- Do not apply after domain writers depend on this barrier or after any production provisioning.
-- Removes lifecycle metadata; never restores previous epochs or ledger/user data.
BEGIN;
SET LOCAL lock_timeout = '5s';
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM sync_internal.account_control) OR EXISTS (SELECT 1 FROM sync_internal.environment) THEN
    RAISE EXCEPTION 'sync_rollback_requires_unprovisioned_environment';
  END IF;
END $$;
DROP FUNCTION IF EXISTS public.sync_account_control(text,integer,integer);
DROP FUNCTION IF EXISTS sync_internal.lock_account(uuid,text,bigint,integer,integer);
DROP TABLE IF EXISTS sync_internal.account_control;
DROP TABLE IF EXISTS sync_internal.environment;
DROP FUNCTION IF EXISTS sync_internal.check_environment(text,integer,integer);
DROP FUNCTION IF EXISTS sync_internal.control_invariants();
DROP FUNCTION IF EXISTS sync_internal.immutable_environment();
DROP SCHEMA IF EXISTS sync_internal;
COMMIT;
