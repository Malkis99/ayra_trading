-- Prepared rollback only. NOT automatic. Requires independent review and explicit approval.
-- Do not apply after domain writers depend on this barrier or after any production provisioning.
-- Removes lifecycle metadata; never restores previous epochs or ledger/user data.
-- Only an UNPROVISIONED environment can be rolled back: a control row needs the environment row (FK), and the
-- environment row can be neither updated, deleted nor truncated. So when both tables are empty no counter was ever
-- issued to a committed row, and dropping the counter sequences cannot let an old epoch/revision return later.
BEGIN;
SET LOCAL lock_timeout = '5s';
-- Dropping the control FK needs a parent-table DDL lock too; acquire it BEFORE any child locks.
-- Avoid a late lock upgrade while deletion/provisioning already holds an auth.users read lock.
LOCK TABLE auth.users IN ACCESS EXCLUSIVE MODE;
-- Drain in-flight deletion INSERTs first (and a pre-release candidate's metadata trigger on that table).
LOCK TABLE public.account_deletions IN SHARE ROW EXCLUSIVE MODE;
-- Same order as provisioning: environment first, then account_control; held through COMMIT/ROLLBACK.
LOCK TABLE sync_internal.environment, sync_internal.account_control IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM sync_internal.account_control) OR EXISTS (SELECT 1 FROM sync_internal.environment) THEN
    RAISE EXCEPTION 'sync_rollback_requires_unprovisioned_environment';
  END IF;
END $$;
DROP TRIGGER IF EXISTS sync_control_mark_deleting ON public.account_deletions;
DROP FUNCTION IF EXISTS sync_internal.mark_deleting();
DROP FUNCTION IF EXISTS public.sync_account_control(text,integer,integer);
DROP FUNCTION IF EXISTS sync_internal.lock_account(uuid,text,bigint,integer,integer);
-- DROP TABLE removes the tables' triggers; it fires no DELETE/TRUNCATE trigger.
DROP TABLE IF EXISTS sync_internal.account_control;
DROP TABLE IF EXISTS sync_internal.environment;
DROP SEQUENCE IF EXISTS sync_internal.data_epoch_seq;
DROP SEQUENCE IF EXISTS sync_internal.control_revision_seq;
DROP FUNCTION IF EXISTS sync_internal.check_environment(text,integer,integer);
DROP FUNCTION IF EXISTS sync_internal.control_invariants();
DROP FUNCTION IF EXISTS sync_internal.control_delete_guard();
DROP FUNCTION IF EXISTS sync_internal.refuse_truncate();
DROP FUNCTION IF EXISTS sync_internal.immutable_environment();
DROP FUNCTION IF EXISTS sync_internal.require_read_committed();
DROP SCHEMA IF EXISTS sync_internal;
COMMIT;
