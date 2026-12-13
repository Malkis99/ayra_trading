-- SYNC-02. Prepared only; manual Production application requires owner approval.
-- Requires 0023/0024/0027; independent of whether the Q4 economy migrations are enabled.
-- No account is provisioned, activated, reset or migrated here. No existing data is changed.
--
-- Invariants enforced by the database (callers cannot bypass them through API roles or ordinary DML):
--   * data_epoch and control_revision are assigned ONLY by the server, from two global sequences that never go back.
--     A re-created row (or an auth user re-created with the same UUID) starts ABOVE every value ever issued, so an old
--     client's epoch can never become current again and its revision is never reused.
--   * account_control rows disappear only with their auth user (ON DELETE CASCADE). A DELETE of a live user's row and
--     any TRUNCATE of the sync tables (also one reached through CASCADE) are refused.
--   * "deleted" is never stored. It is derived from the existing Account Deletion marker (public.account_deletions):
--     the marker freezes the control row through 0027's guard, and the read reports deleted at the frozen revision + 1.
--     Issued revisions are even, so a derived (odd) revision never equals an issued one.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DO $$
DECLARE v_unexplained boolean;
BEGIN
  IF to_regprocedure('public.account_deletion_protect_all()') IS NULL THEN
    RAISE EXCEPTION 'sync_requires_0027';
  END IF;
  IF to_regclass('sync_internal.account_control') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid=to_regclass('sync_internal.account_control')
      AND attname='control_revision' AND NOT attisdropped) THEN
    RAISE EXCEPTION 'sync_pre_release_schema_requires_forward_review' USING ERRCODE='55000';
  END IF;
  -- A pre-release candidate stored "deleted" itself. Stored deleted WITH the marker stays frozen and is derived as
  -- before; stored deleted WITHOUT the marker cannot be explained by Account Deletion and needs a reviewed plan.
  IF to_regclass('sync_internal.account_control') IS NOT NULL THEN
    -- EXECUTE does not set FOUND: read the answer into a variable.
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM sync_internal.account_control c WHERE c.lifecycle = ''deleted''
      AND NOT EXISTS (SELECT 1 FROM public.account_deletions d WHERE d.user_id = c.user_id))' INTO v_unexplained;
    IF v_unexplained THEN
      RAISE EXCEPTION 'sync_deleted_without_marker_requires_forward_review' USING ERRCODE='55000';
    END IF;
  END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS sync_internal;
REVOKE ALL ON SCHEMA sync_internal FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA sync_internal TO authenticated;

-- An operator binds the trusted backend origin identity once, before enabling any adapter.
-- Empty by design: unconfigured environments fail closed. Never infer identity from a request.
CREATE TABLE IF NOT EXISTS sync_internal.environment (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  project text NOT NULL UNIQUE CHECK (project ~ '^[a-z0-9][a-z0-9_-]*$'),
  protocol_version integer NOT NULL DEFAULT 1 CHECK (protocol_version > 0),
  schema_version integer NOT NULL DEFAULT 2 CHECK (schema_version > 0)
);
ALTER TABLE sync_internal.environment ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sync_internal.environment FROM PUBLIC, anon, authenticated, service_role;

-- Global counters: not rolled back, never cycled; gaps are harmless (only the order matters). Revisions are even.
CREATE SEQUENCE IF NOT EXISTS sync_internal.data_epoch_seq AS bigint START WITH 1 INCREMENT BY 1 MINVALUE 1 NO CYCLE;
CREATE SEQUENCE IF NOT EXISTS sync_internal.control_revision_seq AS bigint START WITH 2 INCREMENT BY 2 MINVALUE 2 NO CYCLE;
REVOKE ALL ON SEQUENCE sync_internal.data_epoch_seq, sync_internal.control_revision_seq
  FROM PUBLIC, anon, authenticated, service_role;

-- No default for the counters: the BEFORE INSERT trigger assigns them and refuses a supplied value.
CREATE TABLE IF NOT EXISTS sync_internal.account_control (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  project text NOT NULL REFERENCES sync_internal.environment(project),
  data_epoch bigint NOT NULL CHECK (data_epoch >= 0),
  control_revision bigint NOT NULL CHECK (control_revision >= 0),
  schema_version integer NOT NULL DEFAULT 2 CHECK (schema_version > 0),
  lifecycle text NOT NULL DEFAULT 'migration_required'
    CHECK (lifecycle IN ('active','migration_required','clean_start_required','resetting','deleted'))
);
-- A table from a pre-release candidate keeps its rows; only the caller-side defaults go.
ALTER TABLE sync_internal.account_control ALTER COLUMN data_epoch DROP DEFAULT;
ALTER TABLE sync_internal.account_control ALTER COLUMN control_revision DROP DEFAULT;
-- Counters continue above anything already stored (a no-op on a fresh install). setval only ever moves them forward.
DO $$
DECLARE e bigint; r bigint;
BEGIN
  SELECT max(data_epoch), max(control_revision) INTO e, r FROM sync_internal.account_control;
  IF e IS NOT NULL AND e >= (SELECT last_value FROM sync_internal.data_epoch_seq) THEN
    PERFORM pg_catalog.setval('sync_internal.data_epoch_seq', e + 1, false);
  END IF;
  -- Next revision: even and above every stored revision + 1 (the derived deleted revision of a frozen row).
  IF r IS NOT NULL AND r + 2 > (SELECT last_value FROM sync_internal.control_revision_seq) THEN
    PERFORM pg_catalog.setval('sync_internal.control_revision_seq', r + 2 + r % 2, false);
  END IF;
END $$;
ALTER TABLE sync_internal.account_control ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sync_internal.account_control FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON sync_internal.account_control TO authenticated;
DROP POLICY IF EXISTS sync_control_read_own ON sync_internal.account_control;
CREATE POLICY sync_control_read_own ON sync_internal.account_control FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE OR REPLACE FUNCTION sync_internal.immutable_environment() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$ BEGIN
  RAISE EXCEPTION 'sync_environment_immutable' USING ERRCODE = '42501';
END $$;
DROP TRIGGER IF EXISTS sync_environment_immutable ON sync_internal.environment;
CREATE TRIGGER sync_environment_immutable BEFORE UPDATE OR DELETE ON sync_internal.environment
  FOR EACH ROW EXECUTE FUNCTION sync_internal.immutable_environment();

-- TRUNCATE skips row triggers. BEFORE TRUNCATE statement triggers fire for every table a TRUNCATE ... CASCADE reaches,
-- so emptying either table (or auth.users with CASCADE) is refused. The down migration drops, never truncates.
CREATE OR REPLACE FUNCTION sync_internal.refuse_truncate() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$ BEGIN
  RAISE EXCEPTION 'sync_truncate_forbidden' USING ERRCODE = '42501', DETAIL = TG_TABLE_NAME;
END $$;
DROP TRIGGER IF EXISTS sync_environment_no_truncate ON sync_internal.environment;
CREATE TRIGGER sync_environment_no_truncate BEFORE TRUNCATE ON sync_internal.environment
  FOR EACH STATEMENT EXECUTE FUNCTION sync_internal.refuse_truncate();
DROP TRIGGER IF EXISTS sync_control_no_truncate ON sync_internal.account_control;
CREATE TRIGGER sync_control_no_truncate BEFORE TRUNCATE ON sync_internal.account_control
  FOR EACH STATEMENT EXECUTE FUNCTION sync_internal.refuse_truncate();

-- Supported isolation: READ COMMITTED only. The barrier orders work with advisory/row locks and then needs a FRESH
-- snapshot to see what the lock holder committed (the deletion marker, a new epoch). REPEATABLE READ and SERIALIZABLE
-- keep the snapshot taken at the transaction's first query, so after waiting they would still read the old marker
-- state and admit a write. The level of a started transaction cannot be changed, so the helpers refuse it (fail
-- closed) before taking any lock or reading anything. Every barrier/lifecycle entry point calls this first.
CREATE OR REPLACE FUNCTION sync_internal.require_read_committed() RETURNS void
LANGUAGE plpgsql SET search_path = '' AS $$ BEGIN
  IF pg_catalog.current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'sync_isolation_unsupported' USING ERRCODE = '0A000',
      DETAIL = pg_catalog.current_setting('transaction_isolation');
  END IF;
END $$;

-- Future privileged lifecycle callers MUST first take deletion lock shared, then control FOR UPDATE.
-- This is an invariant, not a reset API: there is no reset/provision/activate RPC in this migration.
-- SECURITY DEFINER only so that the counters stay unreachable to every role but the owner.
CREATE OR REPLACE FUNCTION sync_internal.control_invariants() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$ BEGIN
  -- Lifecycle changes rely on 0027's guard seeing a committed deletion marker: same isolation contract.
  PERFORM sync_internal.require_read_committed();
  IF TG_OP = 'INSERT' THEN
    -- Never accept a caller-assigned epoch or ordering version, even from a privileged provisioner.
    IF NEW.data_epoch IS NOT NULL THEN
      RAISE EXCEPTION 'sync_epoch_server_only' USING ERRCODE = '42501';
    END IF;
    IF NEW.control_revision IS NOT NULL THEN
      RAISE EXCEPTION 'sync_control_revision_server_only' USING ERRCODE = '42501';
    END IF;
    IF NEW.lifecycle = 'deleted' THEN
      RAISE EXCEPTION 'sync_deleted_requires_account_deletion' USING ERRCODE = '42501';
    END IF;
    NEW.data_epoch := pg_catalog.nextval('sync_internal.data_epoch_seq');
    NEW.control_revision := pg_catalog.nextval('sync_internal.control_revision_seq');
    RETURN NEW;
  END IF;
  IF NEW.control_revision IS DISTINCT FROM OLD.control_revision THEN
    RAISE EXCEPTION 'sync_control_revision_server_only' USING ERRCODE = '42501';
  END IF;
  IF NEW.data_epoch IS DISTINCT FROM OLD.data_epoch THEN
    RAISE EXCEPTION 'sync_epoch_server_only' USING ERRCODE = '42501';
  END IF;
  IF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.project IS DISTINCT FROM OLD.project
    OR NEW.schema_version IS DISTINCT FROM OLD.schema_version THEN
    RAISE EXCEPTION 'sync_control_identity_immutable' USING ERRCODE = '42501';
  END IF;
  IF OLD.lifecycle = 'deleted' THEN
    RAISE EXCEPTION 'sync_control_deleted' USING ERRCODE = '42501';
  END IF;
  IF NEW.lifecycle = 'deleted' THEN
    -- Only the existing Account Deletion procedure deletes; its marker is the single source of "deleted".
    RAISE EXCEPTION 'sync_deleted_requires_account_deletion' USING ERRCODE = '42501';
  END IF;
  IF NEW.lifecycle = 'resetting' AND OLD.lifecycle <> 'resetting' THEN
    NEW.data_epoch := pg_catalog.nextval('sync_internal.data_epoch_seq'); -- above every epoch ever issued
  END IF;
  IF ROW(NEW.lifecycle, NEW.data_epoch) IS DISTINCT FROM ROW(OLD.lifecycle, OLD.data_epoch) THEN
    NEW.control_revision := pg_catalog.nextval('sync_internal.control_revision_seq');
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sync_control_invariants ON sync_internal.account_control;
CREATE TRIGGER sync_control_invariants BEFORE INSERT OR UPDATE ON sync_internal.account_control
  FOR EACH ROW EXECUTE FUNCTION sync_internal.control_invariants();

-- The ON DELETE CASCADE from auth.users runs after the parent row is deleted, so the parent is no longer visible here.
-- Every other DELETE (admin cleanup, a buggy provisioner) is refused: a live account keeps its control row.
CREATE OR REPLACE FUNCTION sync_internal.control_delete_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$ BEGIN
  IF EXISTS (SELECT 1 FROM auth.users WHERE id = OLD.user_id) THEN
    RAISE EXCEPTION 'sync_control_delete_forbidden' USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS sync_control_delete_guard ON sync_internal.account_control;
CREATE TRIGGER sync_control_delete_guard BEFORE DELETE ON sync_internal.account_control
  FOR EACH ROW EXECUTE FUNCTION sync_internal.control_delete_guard();

-- The pre-release candidate stored "deleted" from a trigger on account_deletions; "deleted" is derived now and the
-- Account Deletion tables carry no sync trigger.
DROP TRIGGER IF EXISTS sync_control_mark_deleting ON public.account_deletions;
DROP FUNCTION IF EXISTS sync_internal.mark_deleting();

CREATE OR REPLACE FUNCTION sync_internal.check_environment(p_project text, p_protocol integer, p_schema integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE e sync_internal.environment;
BEGIN
  SELECT * INTO e FROM sync_internal.environment WHERE singleton;
  IF NOT FOUND THEN RAISE EXCEPTION 'sync_environment_unconfigured' USING ERRCODE = '55000'; END IF;
  IF p_project IS NULL OR p_project <> e.project THEN
    RAISE EXCEPTION 'sync_project_mismatch' USING ERRCODE = '42501';
  END IF;
  IF p_protocol IS DISTINCT FROM 1 OR p_schema IS DISTINCT FROM 2
    OR e.protocol_version <> 1 OR e.schema_version <> 2 THEN
    RAISE EXCEPTION 'sync_client_incompatible' USING ERRCODE = '22023';
  END IF;
END $$;

-- For future SECURITY DEFINER domain RPCs ONLY. Hold this lock through the domain write AND receipt commit.
-- Not callable by API roles, not a separate preflight request. Reuse the existing deletion lock first.
CREATE OR REPLACE FUNCTION sync_internal.lock_account(p_user uuid, p_project text, p_epoch bigint, p_protocol integer, p_schema integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE c sync_internal.account_control;
BEGIN
  PERFORM sync_internal.require_read_committed(); -- before any lock or read: a stale snapshot never admits a write
  IF p_user IS NULL THEN RAISE EXCEPTION 'sync_no_user' USING ERRCODE = '42501'; END IF;
  PERFORM sync_internal.check_environment(p_project, p_protocol, p_schema);
  PERFORM pg_catalog.pg_advisory_xact_lock_shared(public.account_deletion_lock_key(p_user));
  IF public.account_deleting(p_user) THEN RAISE EXCEPTION 'sync_account_deleted' USING ERRCODE = '42501'; END IF;
  SELECT * INTO c FROM sync_internal.account_control WHERE user_id = p_user FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'sync_control_missing' USING ERRCODE = '55000'; END IF;
  IF c.project <> p_project OR c.schema_version <> 2 THEN
    RAISE EXCEPTION 'sync_control_incompatible' USING ERRCODE = '42501';
  END IF;
  IF p_epoch IS NULL OR c.data_epoch <> p_epoch THEN RAISE EXCEPTION 'sync_epoch_mismatch' USING ERRCODE = '42501'; END IF;
  IF c.lifecycle <> 'active' THEN RAISE EXCEPTION 'sync_lifecycle_blocked' USING ERRCODE = '42501'; END IF;
END $$;

-- Verified JWT context only. Does not provision a row or mutate user data. Takes NO row lock: a plain MVCC read never
-- waits for a domain write or a reset; it returns the last COMMITTED metadata and the client orders replies by
-- revision. The shared deletion lock orders it with a deletion request, and ONE statement reads the row and the marker
-- under one snapshot, so a reply is never half before and half after a deletion.
CREATE OR REPLACE FUNCTION public.sync_account_control(p_project text, p_protocol integer, p_schema integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  u uuid := auth.uid();
  v_project text; v_epoch bigint; v_revision bigint; v_schema integer; v_lifecycle text; v_deleting boolean;
BEGIN
  PERFORM sync_internal.require_read_committed(); -- a stale snapshot could still report active after a deletion
  IF u IS NULL THEN RAISE EXCEPTION 'sync_no_user' USING ERRCODE = '42501'; END IF;
  PERFORM sync_internal.check_environment(p_project, p_protocol, p_schema);
  PERFORM pg_catalog.pg_advisory_xact_lock_shared(public.account_deletion_lock_key(u));
  SELECT c.project, c.data_epoch, c.control_revision, c.schema_version, c.lifecycle,
         EXISTS (SELECT 1 FROM public.account_deletions d WHERE d.user_id = c.user_id)
    INTO v_project, v_epoch, v_revision, v_schema, v_lifecycle, v_deleting
    FROM sync_internal.account_control c WHERE c.user_id = u;
  IF NOT FOUND THEN RAISE EXCEPTION 'sync_control_missing' USING ERRCODE = '55000'; END IF;
  IF v_project <> p_project OR v_schema <> 2 THEN
    RAISE EXCEPTION 'sync_control_incompatible' USING ERRCODE = '42501';
  END IF;
  IF v_deleting AND v_lifecycle <> 'deleted' THEN
    -- The marker froze the row (0027 guard): revision + 1 is stable, newer than the last stored state, and odd, so it
    -- never equals an issued revision. (A pre-release row that already stored deleted keeps its stored revision.)
    v_lifecycle := 'deleted';
    v_revision := v_revision + 1;
  ELSIF v_lifecycle = 'deleted' AND NOT v_deleting THEN
    RAISE EXCEPTION 'sync_control_inconsistent_deletion' USING ERRCODE = '55000';
  END IF;
  RETURN pg_catalog.jsonb_build_object('account',u::text,'project',v_project,'dataEpoch',v_epoch::text,
    'protocolVersion',1,'schemaVersion',v_schema,'controlRevision',v_revision::text,'lifecycle',v_lifecycle);
END $$;
REVOKE ALL ON FUNCTION sync_internal.immutable_environment() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.require_read_committed() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.refuse_truncate() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.control_invariants() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.control_delete_guard() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.check_environment(text,integer,integer) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.lock_account(uuid,text,bigint,integer,integer) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.sync_account_control(text,integer,integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.sync_account_control(text,integer,integer) TO authenticated;
SELECT public.account_deletion_protect_all();
COMMIT;
