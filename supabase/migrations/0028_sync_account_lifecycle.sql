-- SYNC-02. Prepared only; manual Production application requires owner approval.
-- Requires 0023/0024/0027; independent of whether the Q4 economy migrations are enabled.
-- No account is provisioned, activated, reset or migrated here. No existing data is changed.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DO $$ BEGIN
  IF to_regprocedure('public.account_deletion_protect_all()') IS NULL THEN
    RAISE EXCEPTION 'sync_requires_0027';
  END IF;
  IF to_regclass('sync_internal.account_control') IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid=to_regclass('sync_internal.account_control')
      AND attname='control_revision' AND NOT attisdropped) THEN
    RAISE EXCEPTION 'sync_pre_release_schema_requires_forward_review' USING ERRCODE='55000';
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

CREATE TABLE IF NOT EXISTS sync_internal.account_control (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  project text NOT NULL REFERENCES sync_internal.environment(project),
  data_epoch bigint NOT NULL DEFAULT 0 CHECK (data_epoch >= 0),
  control_revision bigint NOT NULL DEFAULT 0 CHECK (control_revision >= 0),
  schema_version integer NOT NULL DEFAULT 2 CHECK (schema_version > 0),
  lifecycle text NOT NULL DEFAULT 'migration_required'
    CHECK (lifecycle IN ('active','migration_required','clean_start_required','resetting','deleted'))
);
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

-- Future privileged lifecycle callers MUST first take deletion lock shared, then control FOR UPDATE.
-- This is an invariant, not a reset API: there is no reset/provision/activate RPC in this migration.
CREATE OR REPLACE FUNCTION sync_internal.control_invariants() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$ BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Never accept a caller-assigned ordering version, even from a privileged provisioner.
    NEW.control_revision := 0;
  ELSE
    IF NEW.control_revision IS DISTINCT FROM OLD.control_revision THEN
      RAISE EXCEPTION 'sync_control_revision_server_only' USING ERRCODE = '42501';
    END IF;
    IF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.project IS DISTINCT FROM OLD.project
      OR NEW.schema_version IS DISTINCT FROM OLD.schema_version THEN
      RAISE EXCEPTION 'sync_control_identity_immutable' USING ERRCODE = '42501';
    END IF;
    IF OLD.lifecycle = 'deleted' THEN
      RAISE EXCEPTION 'sync_control_deleted' USING ERRCODE = '42501';
    END IF;
    IF NEW.lifecycle = 'resetting' AND OLD.lifecycle <> 'resetting' THEN
      IF NEW.data_epoch <> OLD.data_epoch + 1 THEN
        RAISE EXCEPTION 'sync_epoch_must_advance' USING ERRCODE = '22023';
      END IF;
    ELSIF NEW.data_epoch <> OLD.data_epoch THEN
      RAISE EXCEPTION 'sync_epoch_immutable' USING ERRCODE = '22023';
    END IF;
    IF ROW(NEW.lifecycle, NEW.data_epoch) IS DISTINCT FROM ROW(OLD.lifecycle, OLD.data_epoch) THEN
      NEW.control_revision := OLD.control_revision + 1; -- bigint overflow aborts, never wraps
    END IF;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sync_control_invariants ON sync_internal.account_control;
CREATE TRIGGER sync_control_invariants BEFORE INSERT OR UPDATE ON sync_internal.account_control
  FOR EACH ROW EXECUTE FUNCTION sync_internal.control_invariants();

-- Make the existing deletion request and control.deleted/revision one atomic commit.
-- BEFORE INSERT runs before the deletion marker exists, so 0027's update guard is preserved.
-- The existing deletion_begin already owns this lock; direct trusted inserts use the same order too.
CREATE OR REPLACE FUNCTION sync_internal.mark_deleting() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$ BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(public.account_deletion_lock_key(NEW.user_id));
  UPDATE sync_internal.account_control SET lifecycle = 'deleted'
    WHERE user_id = NEW.user_id AND lifecycle <> 'deleted';
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sync_control_mark_deleting ON public.account_deletions;
CREATE TRIGGER sync_control_mark_deleting BEFORE INSERT ON public.account_deletions
  FOR EACH ROW EXECUTE FUNCTION sync_internal.mark_deleting();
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

-- Verified JWT context only. Does not provision a row or mutate user data. Can report blocked lifecycle safely.
CREATE OR REPLACE FUNCTION public.sync_account_control(p_project text, p_protocol integer, p_schema integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE u uuid := auth.uid(); c sync_internal.account_control;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'sync_no_user' USING ERRCODE = '42501'; END IF;
  PERFORM sync_internal.check_environment(p_project, p_protocol, p_schema);
  PERFORM pg_catalog.pg_advisory_xact_lock_shared(public.account_deletion_lock_key(u));
  SELECT * INTO c FROM sync_internal.account_control WHERE user_id = u FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'sync_control_missing' USING ERRCODE = '55000'; END IF;
  IF c.project <> p_project OR c.schema_version <> 2 THEN
    RAISE EXCEPTION 'sync_control_incompatible' USING ERRCODE = '42501';
  END IF;
  IF public.account_deleting(u) AND c.lifecycle <> 'deleted' THEN
    RAISE EXCEPTION 'sync_control_inconsistent_deletion' USING ERRCODE = '55000';
  END IF;
  RETURN pg_catalog.jsonb_build_object('account',u::text,'project',c.project,'dataEpoch',c.data_epoch::text,
    'protocolVersion',1,'schemaVersion',c.schema_version,'controlRevision',c.control_revision::text,
    'lifecycle',c.lifecycle);
END $$;
REVOKE ALL ON FUNCTION sync_internal.mark_deleting() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.immutable_environment() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.control_invariants() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.check_environment(text,integer,integer) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.lock_account(uuid,text,bigint,integer,integer) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.sync_account_control(text,integer,integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.sync_account_control(text,integer,integer) TO authenticated;
SELECT public.account_deletion_protect_all();
COMMIT;
