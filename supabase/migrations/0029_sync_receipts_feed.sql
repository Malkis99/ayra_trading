-- SYNC-03A. Prepared only; manual Production application requires owner approval. Never applied to a remote database
-- by this change. Creates no product domain and no public RPC (neither write nor read).
-- Requires: migrations/0028_sync_account_lifecycle.sql (and through it 0023, 0024, 0027); a UTF8 database.
--
-- What it adds, all inside sync_internal and owner-only (no API role may read, write or execute any of it):
--   * command_receipt — one row per command (user_id, operation_id): the server-computed request hash of the verified
--     intent (docs/sync-request-hash-v1.md), the outcome (applied / conflict) and the result. Final rows never change.
--   * entity_revision — the revision of every entity of a domain per (user_id, data_epoch); a tombstone is final and its
--     id stays reserved (no GC, no retention cleanup).
--   * account_cursor — the per-account, per-epoch change counter. A table counter, not a sequence: it is allocated under
--     the account barrier's row lock, so its order is the commit order and an abort leaves no gap.
--   * change_feed — one metadata row per applied change, keyed by the cursor.
--   * begin_command / apply_change / require_applied — the only write path, for future SECURITY DEFINER domain RPCs.
--
-- Invariants enforced by the database (docs/sync-03a-receipts-feed.md):
--   B  A receipt can only be inserted through the account barrier: its BEFORE INSERT trigger itself runs
--      sync_internal.lock_account in the inserting transaction (deletion lock shared → control FOR UPDATE, epoch,
--      lifecycle, READ COMMITTED). The cursor, revisions and feed can only change while an OPEN receipt of the same
--      transaction, account and epoch exists. So none of them can change outside the barrier, whoever writes.
--   H  The request hash is server-only: the receipt trigger computes it from the intent given with the INSERT (the
--      intent column is an input that is cleared before the row is stored); a supplied hash is refused.
--   S  Compare-and-set is enforced by the tables, not by apply_change alone: the cursor may only be allocated, the
--      entity revision only written and the feed row only added when the transaction's command passes CAS against the
--      stored revision (sync_internal.cas_reason), with the exact values apply_change would produce; a receipt may only
--      be finalised as applied with exactly those rows, or as conflict with exactly the server's reason and revision.
--   C  Exactly one cursor allocation per applied change: apply_change allocates it once; the entity revision and the feed
--      row carry that cursor; a conflict finalises the receipt and allocates nothing; a replay returns the stored result.
--   I  At COMMIT a deferred check verifies the transaction's command exactly (user_id, data_epoch, operation_id, domain,
--      entity_id, revision, cursor, outcome, tombstone) in both directions: no applied receipt without its revision,
--      cursor and feed row; no revision, cursor or feed row without its applied receipt; no unfinished command.
--   One command per transaction (unique transaction id on receipts and feed).
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DO $$
BEGIN
  IF to_regprocedure('sync_internal.lock_account(uuid,text,bigint,integer,integer)') IS NULL
     OR to_regprocedure('public.account_deletion_protect_all()') IS NULL THEN
    RAISE EXCEPTION 'sync03_requires_0028';
  END IF;
  IF pg_catalog.current_setting('server_encoding') <> 'UTF8' THEN
    RAISE EXCEPTION 'sync03_requires_utf8_database' USING ERRCODE = '55000';
  END IF;
END $$;

-- ---------------------------------------------------------------------------------------------------- tables
CREATE TABLE IF NOT EXISTS sync_internal.command_receipt (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  operation_id uuid NOT NULL,
  data_epoch bigint NOT NULL CHECK (data_epoch >= 1),
  hash_version smallint NOT NULL CHECK (hash_version = 1),
  request_hash text NOT NULL CHECK (request_hash ~ '^[0-9a-f]{64}$'),
  -- INPUT ONLY: the verified intent the trigger hashes; cleared before the row is stored (no payload is kept)
  intent jsonb CHECK (intent IS NULL),
  domain text NOT NULL,
  kind text NOT NULL,
  entity_id text NOT NULL,
  action text NOT NULL CHECK (action IN ('create','update','delete')),
  expected_revision bigint CHECK (expected_revision >= 1),
  outcome text CHECK (outcome IN ('applied','conflict')),
  revision bigint,
  change_cursor bigint,
  conflict_reason text CHECK (conflict_reason IN ('exists','missing','revision','tombstoned')),
  conflict_revision bigint,
  tx xid8 NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, operation_id),
  CHECK ((action = 'create') = (expected_revision IS NULL)),
  CHECK (
    (outcome IS NULL AND revision IS NULL AND change_cursor IS NULL AND conflict_reason IS NULL AND conflict_revision IS NULL)
    OR (outcome = 'applied' AND revision >= 1 AND change_cursor = revision AND conflict_reason IS NULL AND conflict_revision IS NULL)
    OR (outcome = 'conflict' AND revision IS NULL AND change_cursor IS NULL AND conflict_reason IS NOT NULL)
  )
);
-- One command per transaction: the open receipt of a transaction is found by its transaction id.
CREATE UNIQUE INDEX IF NOT EXISTS command_receipt_tx ON sync_internal.command_receipt (tx);

CREATE TABLE IF NOT EXISTS sync_internal.entity_revision (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  data_epoch bigint NOT NULL CHECK (data_epoch >= 1),
  domain text NOT NULL,
  entity_id text NOT NULL,
  revision bigint NOT NULL CHECK (revision >= 1),
  tombstone boolean NOT NULL,
  operation_id uuid NOT NULL,
  changed_tx xid8 NOT NULL,
  PRIMARY KEY (user_id, data_epoch, domain, entity_id),
  -- the receipt of the change that set this revision; it exists in the same transaction
  FOREIGN KEY (user_id, operation_id) REFERENCES sync_internal.command_receipt (user_id, operation_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS entity_revision_tx ON sync_internal.entity_revision (changed_tx);

CREATE TABLE IF NOT EXISTS sync_internal.account_cursor (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  data_epoch bigint NOT NULL CHECK (data_epoch >= 1),
  head bigint NOT NULL CHECK (head >= 1),
  operation_id uuid NOT NULL,
  changed_tx xid8 NOT NULL,
  PRIMARY KEY (user_id, data_epoch),
  FOREIGN KEY (user_id, operation_id) REFERENCES sync_internal.command_receipt (user_id, operation_id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS account_cursor_tx ON sync_internal.account_cursor (changed_tx);

CREATE TABLE IF NOT EXISTS sync_internal.change_feed (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  data_epoch bigint NOT NULL CHECK (data_epoch >= 1),
  change_cursor bigint NOT NULL CHECK (change_cursor >= 1),
  operation_id uuid NOT NULL,
  domain text NOT NULL,
  entity_id text NOT NULL,
  revision bigint NOT NULL,
  tombstone boolean NOT NULL,
  tx xid8 NOT NULL,
  PRIMARY KEY (user_id, data_epoch, change_cursor),
  UNIQUE (user_id, operation_id),
  CHECK (revision = change_cursor),
  FOREIGN KEY (user_id, operation_id) REFERENCES sync_internal.command_receipt (user_id, operation_id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS change_feed_tx ON sync_internal.change_feed (tx);

-- No API role reads or writes any of these tables; RLS is on with no policy (deny all) as a second line.
ALTER TABLE sync_internal.command_receipt ENABLE ROW LEVEL SECURITY;
ALTER TABLE sync_internal.entity_revision ENABLE ROW LEVEL SECURITY;
ALTER TABLE sync_internal.account_cursor ENABLE ROW LEVEL SECURITY;
ALTER TABLE sync_internal.change_feed ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sync_internal.command_receipt, sync_internal.entity_revision, sync_internal.account_cursor,
  sync_internal.change_feed FROM PUBLIC, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------------- request hash
-- docs/sync-request-hash-v1.md. Canonical text of a jsonb value; jsonb::text is NOT used for containers (it adds spaces
-- and orders keys by length). A jsonb string's own text is the spec's escaping (PostgreSQL escape_json: \" \\ \b \f \n
-- \r \t, other controls \u00xx lowercase, everything else literal), checked by the shared test vectors.
CREATE OR REPLACE FUNCTION sync_internal.canonical_json(p_value jsonb, p_depth integer) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE t text; k text; parts text[] := '{}'; v_num numeric; v_dbl float8;
BEGIN
  CASE pg_catalog.jsonb_typeof(p_value)
    WHEN 'object' THEN
      IF p_depth > 16 THEN RAISE EXCEPTION 'sync_hash_too_deep' USING ERRCODE = '22023'; END IF;
      FOR k IN SELECT x FROM pg_catalog.jsonb_object_keys(p_value) AS x ORDER BY x COLLATE "C" LOOP
        IF k !~ '^[A-Za-z][A-Za-z0-9_]{0,63}$' THEN RAISE EXCEPTION 'sync_hash_key_unsupported' USING ERRCODE = '22023'; END IF;
        parts := parts || (pg_catalog.to_jsonb(k)::text || ':' || sync_internal.canonical_json(p_value -> k, p_depth + 1));
      END LOOP;
      RETURN '{' || pg_catalog.array_to_string(parts, ',') || '}';
    WHEN 'array' THEN
      IF p_depth > 16 THEN RAISE EXCEPTION 'sync_hash_too_deep' USING ERRCODE = '22023'; END IF;
      SELECT COALESCE(pg_catalog.string_agg(sync_internal.canonical_json(e, p_depth + 1), ',' ORDER BY n), '')
        INTO t FROM pg_catalog.jsonb_array_elements(p_value) WITH ORDINALITY AS a(e, n);
      RETURN '[' || t || ']';
    WHEN 'number' THEN
      -- Spec §2: the value of a JSON number is the IEEE-754 double nearest to it (exactly what JSON.parse gives); it must
      -- be a safe integer. jsonb keeps the exact decimal, and its float8 conversion is correctly rounded like JSON.parse.
      v_num := (p_value #>> '{}')::numeric;
      IF v_num <> 0 AND (pg_catalog.abs(v_num) > 1e300 OR pg_catalog.abs(v_num) < 1e-300) THEN
        BEGIN
          v_dbl := v_num::float8;
        EXCEPTION WHEN numeric_value_out_of_range THEN
          IF pg_catalog.abs(v_num) < 1 THEN v_dbl := 0; -- underflow: JSON.parse gives 0
          ELSE RAISE EXCEPTION 'sync_hash_number_unsupported' USING ERRCODE = '22023'; -- overflow: JSON.parse gives Infinity
          END IF;
        END;
      ELSE
        v_dbl := v_num::float8;
      END IF;
      IF v_dbl <> pg_catalog.trunc(v_dbl) OR pg_catalog.abs(v_dbl) > 9007199254740991 THEN
        RAISE EXCEPTION 'sync_hash_number_unsupported' USING ERRCODE = '22023';
      END IF;
      RETURN (v_dbl::bigint)::text; -- shortest integer form; -0 is 0
    WHEN 'string' THEN RETURN p_value::text;
    WHEN 'boolean' THEN RETURN p_value::text;
    WHEN 'null' THEN RETURN 'null';
    ELSE RAISE EXCEPTION 'sync_hash_value_unsupported' USING ERRCODE = '22023';
  END CASE;
END $$;

-- The hash of the VERIFIED intent of a command (version 1). Identity fields are checked here, so a receipt never stores
-- an identity the hash did not cover. operationId, UID, project and epoch are not part of the hash (see the spec).
CREATE OR REPLACE FUNCTION sync_internal.request_hash(p_domain text, p_kind text, p_entity text, p_action text,
  p_expected bigint, p_intent jsonb) RETURNS text
LANGUAGE plpgsql IMMUTABLE SET search_path = '' AS $$
DECLARE c text;
BEGIN
  IF p_domain IS NULL OR p_domain !~ '^[a-z][a-z0-9_]{1,31}$'
     OR p_kind IS NULL OR p_kind !~ '^[a-z][a-z0-9_.]{1,63}$'
     OR p_entity IS NULL OR p_entity !~ '^[A-Za-z0-9][A-Za-z0-9:_.-]{0,159}$'
     OR p_action IS NULL OR p_action NOT IN ('create','update','delete')
     OR (p_action = 'create' AND p_expected IS NOT NULL)
     OR (p_action <> 'create' AND (p_expected IS NULL OR p_expected < 1)) THEN
    RAISE EXCEPTION 'sync_hash_identity_invalid' USING ERRCODE = '22023';
  END IF;
  IF p_intent IS NULL OR pg_catalog.jsonb_typeof(p_intent) <> 'object' THEN
    RAISE EXCEPTION 'sync_hash_intent_not_object' USING ERRCODE = '22023';
  END IF;
  c := '{"action":' || pg_catalog.to_jsonb(p_action)::text
    || ',"domain":' || pg_catalog.to_jsonb(p_domain)::text
    || ',"entityId":' || pg_catalog.to_jsonb(p_entity)::text
    || ',"expectedRevision":' || CASE WHEN p_expected IS NULL THEN 'null' ELSE pg_catalog.to_jsonb(p_expected::text)::text END
    || ',"intent":' || sync_internal.canonical_json(p_intent, 1)
    || ',"kind":' || pg_catalog.to_jsonb(p_kind)::text
    || ',"v":1}';
  IF pg_catalog.octet_length(c) > 65536 THEN -- PLACEHOLDER limit (spec §9), owner to confirm by measurement
    RAISE EXCEPTION 'sync_hash_too_large' USING ERRCODE = '22023';
  END IF;
  RETURN pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(c, 'UTF8')), 'hex');
END $$;

-- The canonical text itself, for the shared test vectors (same code path as request_hash).
CREATE OR REPLACE FUNCTION sync_internal.request_canonical(p_domain text, p_kind text, p_entity text, p_action text,
  p_expected bigint, p_intent jsonb) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT '{"action":' || pg_catalog.to_jsonb(p_action)::text
    || ',"domain":' || pg_catalog.to_jsonb(p_domain)::text
    || ',"entityId":' || pg_catalog.to_jsonb(p_entity)::text
    || ',"expectedRevision":' || CASE WHEN p_expected IS NULL THEN 'null' ELSE pg_catalog.to_jsonb(p_expected::text)::text END
    || ',"intent":' || sync_internal.canonical_json(p_intent, 1)
    || ',"kind":' || pg_catalog.to_jsonb(p_kind)::text
    || ',"v":1}'
  WHERE sync_internal.request_hash(p_domain, p_kind, p_entity, p_action, p_expected, p_intent) IS NOT NULL;
$$;

-- ---------------------------------------------------------------------------------------------------- guards
-- The one compare-and-set rule (apply_change and every table guard use it): NULL = the change applies, otherwise the
-- conflict reason against the stored entity (found / revision / tombstone).
CREATE OR REPLACE FUNCTION sync_internal.cas_reason(p_action text, p_expected bigint, p_found boolean, p_revision bigint,
  p_tombstone boolean) RETURNS text
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE
    WHEN p_action = 'create' AND p_found AND p_tombstone THEN 'tombstoned'
    WHEN p_action = 'create' AND p_found THEN 'exists'
    WHEN p_action = 'create' THEN NULL
    WHEN NOT p_found THEN 'missing'
    WHEN p_tombstone THEN 'tombstoned'
    WHEN p_revision <> p_expected THEN 'revision'
  END;
$$;

-- The CAS reason of the transaction's command against the entity as stored now (before this transaction changes it).
CREATE OR REPLACE FUNCTION sync_internal.cas_reason_now(r sync_internal.command_receipt) RETURNS text
LANGUAGE plpgsql STABLE SET search_path = '' AS $$
DECLARE e sync_internal.entity_revision;
BEGIN
  SELECT * INTO e FROM sync_internal.entity_revision
    WHERE user_id = r.user_id AND data_epoch = r.data_epoch AND domain = r.domain AND entity_id = r.entity_id;
  RETURN sync_internal.cas_reason(r.action, r.expected_revision, FOUND, e.revision, e.tombstone);
END $$;

-- The cursor allocated in THIS transaction for the account and epoch (NULL when none).
CREATE OR REPLACE FUNCTION sync_internal.cursor_now(p_user uuid, p_epoch bigint) RETURNS bigint
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT c.head FROM sync_internal.account_cursor c
  WHERE c.user_id = p_user AND c.data_epoch = p_epoch AND c.changed_tx = pg_catalog.pg_current_xact_id();
$$;
-- The open receipt of the current transaction (NULL when there is none).
CREATE OR REPLACE FUNCTION sync_internal.current_receipt() RETURNS sync_internal.command_receipt
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT r FROM sync_internal.command_receipt r WHERE r.tx = pg_catalog.pg_current_xact_id();
$$;

-- B: a receipt row is born OPEN, in the transaction that inserts it, and only after the account barrier passed IN THAT
-- transaction. The trigger runs the barrier itself, so no caller (owner included) can create one around it. A final
-- receipt never changes; an open one changes once, to its final state, in its own transaction.
CREATE OR REPLACE FUNCTION sync_internal.receipt_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_project text;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT e.project INTO v_project FROM sync_internal.environment e WHERE e.singleton;
    PERFORM sync_internal.lock_account(NEW.user_id, v_project, NEW.data_epoch, 1, 2);
    IF NEW.outcome IS NOT NULL OR NEW.revision IS NOT NULL OR NEW.change_cursor IS NOT NULL
       OR NEW.conflict_reason IS NOT NULL OR NEW.conflict_revision IS NOT NULL THEN
      RAISE EXCEPTION 'sync_receipt_must_open' USING ERRCODE = '42501';
    END IF;
    IF NEW.tx IS DISTINCT FROM pg_catalog.pg_current_xact_id() THEN
      RAISE EXCEPTION 'sync_receipt_tx_server_only' USING ERRCODE = '42501';
    END IF;
    IF NEW.request_hash IS NOT NULL THEN RAISE EXCEPTION 'sync_receipt_hash_server_only' USING ERRCODE = '42501'; END IF; -- [guard:hash]
    -- the hash of exactly the given intent and identity (it validates both); the intent itself is not kept
    NEW.request_hash := sync_internal.request_hash(NEW.domain, NEW.kind, NEW.entity_id, NEW.action, NEW.expected_revision, NEW.intent); -- [guard:hash]
    NEW.hash_version := 1;
    NEW.intent := NULL;
    NEW.created_at := pg_catalog.now();
    RETURN NEW;
  END IF;
  -- UPDATE
  IF OLD.outcome IS NOT NULL THEN RAISE EXCEPTION 'sync_receipt_immutable' USING ERRCODE = '42501'; END IF;
  IF OLD.tx IS DISTINCT FROM pg_catalog.pg_current_xact_id() THEN
    RAISE EXCEPTION 'sync_receipt_foreign_transaction' USING ERRCODE = '42501';
  END IF;
  IF ROW(NEW.user_id, NEW.operation_id, NEW.data_epoch, NEW.hash_version, NEW.request_hash, NEW.domain, NEW.kind,
         NEW.entity_id, NEW.action, NEW.expected_revision, NEW.tx, NEW.created_at)
     IS DISTINCT FROM ROW(OLD.user_id, OLD.operation_id, OLD.data_epoch, OLD.hash_version, OLD.request_hash, OLD.domain,
         OLD.kind, OLD.entity_id, OLD.action, OLD.expected_revision, OLD.tx, OLD.created_at) THEN
    RAISE EXCEPTION 'sync_receipt_identity_immutable' USING ERRCODE = '42501';
  END IF;
  IF NEW.outcome IS NULL THEN RAISE EXCEPTION 'sync_receipt_must_finish' USING ERRCODE = '42501'; END IF;
  -- S: the final state is exactly what CAS gives. Applied: the cursor allocated in this transaction is the revision,
  -- the entity and feed row carry it. Conflict: nothing changed, and the reason/revision are the server's.
  IF NEW.outcome = 'applied' THEN
    IF NEW.change_cursor IS DISTINCT FROM sync_internal.cursor_now(NEW.user_id, NEW.data_epoch)
       OR NOT EXISTS (SELECT 1 FROM sync_internal.entity_revision e WHERE e.changed_tx = OLD.tx AND e.user_id = NEW.user_id
         AND e.data_epoch = NEW.data_epoch AND e.domain = NEW.domain AND e.entity_id = NEW.entity_id AND e.revision = NEW.revision
         AND e.operation_id = NEW.operation_id AND e.tombstone = (NEW.action = 'delete'))
       OR NOT EXISTS (SELECT 1 FROM sync_internal.change_feed f WHERE f.tx = OLD.tx AND f.change_cursor = NEW.change_cursor
         AND f.operation_id = NEW.operation_id) THEN
      RAISE EXCEPTION 'sync_applied_change_incomplete' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF sync_internal.cursor_now(NEW.user_id, NEW.data_epoch) IS NOT NULL
       OR EXISTS (SELECT 1 FROM sync_internal.entity_revision e WHERE e.changed_tx = OLD.tx)
       OR EXISTS (SELECT 1 FROM sync_internal.change_feed f WHERE f.tx = OLD.tx) THEN
      RAISE EXCEPTION 'sync_conflict_with_changes' USING ERRCODE = '23514';
    END IF;
    IF NEW.conflict_reason IS DISTINCT FROM sync_internal.cas_reason_now(NEW) -- [guard:conflict]
       OR NEW.conflict_revision IS DISTINCT FROM (SELECT e.revision FROM sync_internal.entity_revision e WHERE e.user_id = NEW.user_id -- [guard:conflict]
         AND e.data_epoch = NEW.data_epoch AND e.domain = NEW.domain AND e.entity_id = NEW.entity_id) THEN -- [guard:conflict]
      RAISE EXCEPTION 'sync_conflict_not_justified' USING ERRCODE = '23514'; -- [guard:conflict]
    END IF; -- [guard:conflict]
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sync_receipt_guard ON sync_internal.command_receipt;
CREATE TRIGGER sync_receipt_guard BEFORE INSERT OR UPDATE ON sync_internal.command_receipt
  FOR EACH ROW EXECUTE FUNCTION sync_internal.receipt_guard();

-- B: the cursor, a revision or a feed row change only while the transaction's receipt is OPEN, for the same account and
-- epoch (and, for a revision or feed row, the same operation, domain and entity). C: at most one change of each per
-- transaction; the cursor only moves forward by one; a tombstone is final; feed rows are never updated.
CREATE OR REPLACE FUNCTION sync_internal.change_guard() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE r sync_internal.command_receipt; v_tx xid8 := pg_catalog.pg_current_xact_id();
BEGIN
  r := sync_internal.current_receipt();
  IF r.operation_id IS NULL OR r.outcome IS NOT NULL THEN
    RAISE EXCEPTION 'sync_change_without_open_command' USING ERRCODE = '42501', DETAIL = TG_TABLE_NAME;
  END IF;
  IF NEW.user_id IS DISTINCT FROM r.user_id OR NEW.data_epoch IS DISTINCT FROM r.data_epoch
     OR NEW.operation_id IS DISTINCT FROM r.operation_id THEN
    RAISE EXCEPTION 'sync_change_identity_mismatch' USING ERRCODE = '42501', DETAIL = TG_TABLE_NAME;
  END IF;
  IF TG_TABLE_NAME = 'account_cursor' THEN
    -- S: a cursor is allocated only for a command that passes CAS against the stored entity
    IF sync_internal.cas_reason_now(r) IS NOT NULL THEN -- [guard:cas]
      RAISE EXCEPTION 'sync_cas_violation' USING ERRCODE = '42501', DETAIL = sync_internal.cas_reason_now(r); -- [guard:cas]
    END IF; -- [guard:cas]
    IF TG_OP = 'INSERT' AND NEW.head <> 1 THEN RAISE EXCEPTION 'sync_cursor_must_start_at_one' USING ERRCODE = '42501'; END IF;
    IF TG_OP = 'UPDATE' THEN
      IF OLD.changed_tx = v_tx THEN RAISE EXCEPTION 'sync_cursor_already_allocated' USING ERRCODE = '42501'; END IF;
      IF NEW.user_id <> OLD.user_id OR NEW.data_epoch <> OLD.data_epoch OR NEW.head <> OLD.head + 1 THEN
        RAISE EXCEPTION 'sync_cursor_must_advance_by_one' USING ERRCODE = '42501';
      END IF;
    END IF;
    NEW.changed_tx := v_tx;
  ELSIF TG_TABLE_NAME = 'entity_revision' THEN
    IF NEW.domain IS DISTINCT FROM r.domain OR NEW.entity_id IS DISTINCT FROM r.entity_id THEN
      RAISE EXCEPTION 'sync_change_identity_mismatch' USING ERRCODE = '42501', DETAIL = TG_TABLE_NAME;
    END IF;
    IF TG_OP = 'UPDATE' THEN
      IF OLD.tombstone THEN RAISE EXCEPTION 'sync_entity_tombstoned' USING ERRCODE = '42501'; END IF;
      IF OLD.changed_tx = v_tx THEN RAISE EXCEPTION 'sync_revision_already_changed' USING ERRCODE = '42501'; END IF;
      IF ROW(NEW.user_id, NEW.data_epoch, NEW.domain, NEW.entity_id) IS DISTINCT FROM ROW(OLD.user_id, OLD.data_epoch, OLD.domain, OLD.entity_id)
         OR NEW.revision <= OLD.revision THEN
        RAISE EXCEPTION 'sync_revision_must_advance' USING ERRCODE = '42501';
      END IF;
      -- S: an existing entity changes only by update/delete from exactly its stored revision
      IF r.action = 'create' OR OLD.revision IS DISTINCT FROM r.expected_revision THEN -- [guard:cas]
        RAISE EXCEPTION 'sync_cas_violation' USING ERRCODE = '42501', DETAIL = sync_internal.cas_reason_now(r); -- [guard:cas]
      END IF; -- [guard:cas]
    ELSIF r.action <> 'create' THEN -- [guard:cas]
      RAISE EXCEPTION 'sync_cas_violation' USING ERRCODE = '42501', DETAIL = 'missing'; -- [guard:cas]
    END IF;
    -- S: the new revision is the cursor allocated in this transaction; the tombstone follows the action
    IF NEW.revision IS DISTINCT FROM sync_internal.cursor_now(r.user_id, r.data_epoch) OR NEW.tombstone <> (r.action = 'delete') THEN -- [guard:cas]
      RAISE EXCEPTION 'sync_change_not_cas_result' USING ERRCODE = '42501'; -- [guard:cas]
    END IF; -- [guard:cas]
    NEW.changed_tx := v_tx;
  ELSE -- change_feed
    IF TG_OP = 'UPDATE' THEN RAISE EXCEPTION 'sync_feed_immutable' USING ERRCODE = '42501'; END IF;
    IF NEW.domain IS DISTINCT FROM r.domain OR NEW.entity_id IS DISTINCT FROM r.entity_id THEN
      RAISE EXCEPTION 'sync_change_identity_mismatch' USING ERRCODE = '42501', DETAIL = TG_TABLE_NAME;
    END IF;
    -- S: the feed row records exactly this transaction's applied change
    IF NEW.change_cursor IS DISTINCT FROM sync_internal.cursor_now(r.user_id, r.data_epoch) OR NEW.tombstone <> (r.action = 'delete')
       OR NOT EXISTS (SELECT 1 FROM sync_internal.entity_revision e WHERE e.changed_tx = v_tx AND e.revision = NEW.change_cursor) THEN
      RAISE EXCEPTION 'sync_change_not_cas_result' USING ERRCODE = '42501';
    END IF;
    NEW.tx := v_tx;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sync_cursor_guard ON sync_internal.account_cursor;
CREATE TRIGGER sync_cursor_guard BEFORE INSERT OR UPDATE ON sync_internal.account_cursor
  FOR EACH ROW EXECUTE FUNCTION sync_internal.change_guard();
DROP TRIGGER IF EXISTS sync_revision_guard ON sync_internal.entity_revision;
CREATE TRIGGER sync_revision_guard BEFORE INSERT OR UPDATE ON sync_internal.entity_revision
  FOR EACH ROW EXECUTE FUNCTION sync_internal.change_guard();
DROP TRIGGER IF EXISTS sync_feed_guard ON sync_internal.change_feed;
CREATE TRIGGER sync_feed_guard BEFORE INSERT OR UPDATE ON sync_internal.change_feed
  FOR EACH ROW EXECUTE FUNCTION sync_internal.change_guard();

-- Rows of a live account are never deleted (receipts, tombstones and the feed are the dedup / anti-resurrection record;
-- there is no GC). They go only with their auth user (ON DELETE CASCADE runs after the parent row is gone).
CREATE OR REPLACE FUNCTION sync_internal.forbid_live_delete() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$ BEGIN
  IF EXISTS (SELECT 1 FROM auth.users WHERE id = OLD.user_id) THEN
    RAISE EXCEPTION 'sync_delete_forbidden' USING ERRCODE = '42501', DETAIL = TG_TABLE_NAME;
  END IF;
  RETURN OLD;
END $$;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['command_receipt','entity_revision','account_cursor','change_feed'] LOOP
    EXECUTE pg_catalog.format('DROP TRIGGER IF EXISTS sync_no_live_delete ON sync_internal.%I', t);
    EXECUTE pg_catalog.format('CREATE TRIGGER sync_no_live_delete BEFORE DELETE ON sync_internal.%I
      FOR EACH ROW EXECUTE FUNCTION sync_internal.forbid_live_delete()', t);
    EXECUTE pg_catalog.format('DROP TRIGGER IF EXISTS sync_no_truncate ON sync_internal.%I', t);
    EXECUTE pg_catalog.format('CREATE TRIGGER sync_no_truncate BEFORE TRUNCATE ON sync_internal.%I
      FOR EACH STATEMENT EXECUTE FUNCTION sync_internal.refuse_truncate()', t);
  END LOOP;
END $$;

-- I: at COMMIT (deferred), the transaction's command must be complete and exactly consistent, in both directions.
-- Any violation raises and the whole transaction rolls back. SET CONSTRAINTS ... IMMEDIATE only checks earlier.
CREATE OR REPLACE FUNCTION sync_internal.verify_command() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_tx xid8 := pg_catalog.pg_current_xact_id();
  r sync_internal.command_receipt; f sync_internal.change_feed; e sync_internal.entity_revision; c sync_internal.account_cursor;
  n_feed integer; n_rev integer; n_cur integer;
BEGIN
  r := sync_internal.current_receipt();
  IF r.operation_id IS NULL THEN RAISE EXCEPTION 'sync_change_without_receipt' USING ERRCODE = '23514'; END IF;
  IF r.outcome IS NULL THEN RAISE EXCEPTION 'sync_command_unfinished' USING ERRCODE = '23514'; END IF;
  SELECT count(*) INTO n_feed FROM sync_internal.change_feed WHERE tx = v_tx;
  SELECT count(*) INTO n_rev FROM sync_internal.entity_revision WHERE changed_tx = v_tx;
  SELECT count(*) INTO n_cur FROM sync_internal.account_cursor WHERE changed_tx = v_tx;
  IF r.outcome = 'conflict' THEN
    IF n_feed <> 0 OR n_rev <> 0 OR n_cur <> 0 THEN
      RAISE EXCEPTION 'sync_conflict_with_changes' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
  END IF;
  IF n_feed <> 1 OR n_rev <> 1 OR n_cur <> 1 THEN
    RAISE EXCEPTION 'sync_applied_change_incomplete' USING ERRCODE = '23514',
      DETAIL = pg_catalog.format('feed=%s revision=%s cursor=%s', n_feed, n_rev, n_cur);
  END IF;
  SELECT * INTO f FROM sync_internal.change_feed WHERE tx = v_tx;
  SELECT * INTO e FROM sync_internal.entity_revision WHERE changed_tx = v_tx;
  SELECT * INTO c FROM sync_internal.account_cursor WHERE changed_tx = v_tx;
  IF ROW(f.user_id, f.data_epoch, f.operation_id, f.domain, f.entity_id, f.revision, f.change_cursor, f.tombstone)
       IS DISTINCT FROM ROW(r.user_id, r.data_epoch, r.operation_id, r.domain, r.entity_id, r.revision, r.change_cursor, r.action = 'delete')
     OR ROW(e.user_id, e.data_epoch, e.operation_id, e.domain, e.entity_id, e.revision, e.tombstone)
       IS DISTINCT FROM ROW(r.user_id, r.data_epoch, r.operation_id, r.domain, r.entity_id, r.revision, r.action = 'delete')
     OR ROW(c.user_id, c.data_epoch, c.operation_id, c.head)
       IS DISTINCT FROM ROW(r.user_id, r.data_epoch, r.operation_id, r.change_cursor) THEN
    RAISE EXCEPTION 'sync_applied_change_mismatch' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END $$;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['command_receipt','entity_revision','account_cursor','change_feed'] LOOP
    EXECUTE pg_catalog.format('DROP TRIGGER IF EXISTS sync_verify_command ON sync_internal.%I', t);
    EXECUTE pg_catalog.format('CREATE CONSTRAINT TRIGGER sync_verify_command AFTER INSERT OR UPDATE ON sync_internal.%I
      DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION sync_internal.verify_command()', t);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------------------------------- the write path
-- The answer of a final receipt (bigints as decimal strings, like every sync wire value).
CREATE OR REPLACE FUNCTION sync_internal.receipt_answer(r sync_internal.command_receipt, p_status text) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT pg_catalog.jsonb_build_object('status', p_status, 'operationId', r.operation_id::text,
    'dataEpoch', r.data_epoch::text, 'outcome', r.outcome, 'revision', r.revision::text, 'cursor', r.change_cursor::text,
    'conflictReason', r.conflict_reason, 'conflictRevision', r.conflict_revision::text);
$$;

-- Step 1 of every future domain RPC, its FIRST sync action (before any domain read that decides anything):
-- the barrier, then replay or a new OPEN receipt. Returns {"status":"open"} or the stored result {"status":"replay",…}.
-- UID and authority are the caller RPC's verified auth.uid(), never a payload field.
CREATE OR REPLACE FUNCTION sync_internal.begin_command(p_user uuid, p_project text, p_epoch bigint, p_protocol integer,
  p_schema integer, p_operation uuid, p_domain text, p_kind text, p_entity text, p_action text, p_expected bigint,
  p_intent jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_hash text; r sync_internal.command_receipt;
BEGIN
  PERFORM sync_internal.lock_account(p_user, p_project, p_epoch, p_protocol, p_schema);
  IF p_operation IS NULL THEN RAISE EXCEPTION 'sync_operation_required' USING ERRCODE = '22023'; END IF;
  v_hash := sync_internal.request_hash(p_domain, p_kind, p_entity, p_action, p_expected, p_intent);
  IF (sync_internal.current_receipt()).operation_id IS NOT NULL THEN
    RAISE EXCEPTION 'sync_one_command_per_transaction' USING ERRCODE = '25000';
  END IF;
  SELECT * INTO r FROM sync_internal.command_receipt WHERE user_id = p_user AND operation_id = p_operation;
  IF FOUND THEN
    IF r.data_epoch <> p_epoch THEN RAISE EXCEPTION 'sync_operation_epoch_mismatch' USING ERRCODE = '42501'; END IF;
    IF r.hash_version <> 1 OR r.request_hash <> v_hash
       OR ROW(r.domain, r.kind, r.entity_id, r.action, r.expected_revision)
          IS DISTINCT FROM ROW(p_domain, p_kind, p_entity, p_action, p_expected) THEN
      RAISE EXCEPTION 'sync_operation_conflict' USING ERRCODE = '23505';
    END IF;
    RETURN sync_internal.receipt_answer(r, 'replay');
  END IF;
  -- the trigger computes the stored hash from this intent (the same function as v_hash above)
  INSERT INTO sync_internal.command_receipt (user_id, operation_id, data_epoch, domain, kind, entity_id, action,
    expected_revision, intent, tx)
  VALUES (p_user, p_operation, p_epoch, p_domain, p_kind, p_entity, p_action, p_expected, p_intent,
    pg_catalog.pg_current_xact_id());
  RETURN pg_catalog.jsonb_build_object('status', 'open');
END $$;


-- Step 2, exactly once: compare-and-set of the entity. A conflict finalises the receipt and allocates NOTHING. An
-- applied change allocates the cursor ONCE; that cursor is the entity's new revision and the feed row's key; then the
-- receipt is final. Lock order inside: entity revision → cursor → feed → receipt (the control row is already locked).
CREATE OR REPLACE FUNCTION sync_internal.apply_change() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_tx xid8 := pg_catalog.pg_current_xact_id();
  r sync_internal.command_receipt; e sync_internal.entity_revision; v_found boolean;
  v_reason text; v_cursor bigint;
BEGIN
  PERFORM sync_internal.require_read_committed();
  SELECT * INTO r FROM sync_internal.command_receipt WHERE tx = v_tx FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'sync_no_open_command' USING ERRCODE = '25000'; END IF;
  IF r.outcome IS NOT NULL THEN RAISE EXCEPTION 'sync_command_already_finished' USING ERRCODE = '25000'; END IF;
  SELECT * INTO e FROM sync_internal.entity_revision
    WHERE user_id = r.user_id AND data_epoch = r.data_epoch AND domain = r.domain AND entity_id = r.entity_id FOR UPDATE;
  v_found := FOUND;
  v_reason := sync_internal.cas_reason(r.action, r.expected_revision, v_found, e.revision, e.tombstone);
  IF v_reason IS NOT NULL THEN
    UPDATE sync_internal.command_receipt SET outcome = 'conflict', conflict_reason = v_reason,
      conflict_revision = CASE WHEN v_found THEN e.revision END
      WHERE tx = v_tx RETURNING * INTO r;
    RETURN sync_internal.receipt_answer(r, 'done');
  END IF;
  INSERT INTO sync_internal.account_cursor AS ac (user_id, data_epoch, head, operation_id, changed_tx)
    VALUES (r.user_id, r.data_epoch, 1, r.operation_id, v_tx)
    ON CONFLICT (user_id, data_epoch) DO UPDATE SET head = ac.head + 1, operation_id = EXCLUDED.operation_id
    RETURNING head INTO v_cursor;
  IF v_found THEN
    UPDATE sync_internal.entity_revision SET revision = v_cursor, tombstone = (r.action = 'delete'), operation_id = r.operation_id
      WHERE user_id = r.user_id AND data_epoch = r.data_epoch AND domain = r.domain AND entity_id = r.entity_id;
  ELSE
    INSERT INTO sync_internal.entity_revision (user_id, data_epoch, domain, entity_id, revision, tombstone, operation_id, changed_tx)
      VALUES (r.user_id, r.data_epoch, r.domain, r.entity_id, v_cursor, r.action = 'delete', r.operation_id, v_tx);
  END IF;
  INSERT INTO sync_internal.change_feed (user_id, data_epoch, change_cursor, operation_id, domain, entity_id, revision, tombstone, tx)
    VALUES (r.user_id, r.data_epoch, v_cursor, r.operation_id, r.domain, r.entity_id, v_cursor, r.action = 'delete', v_tx);
  UPDATE sync_internal.command_receipt SET outcome = 'applied', revision = v_cursor, change_cursor = v_cursor
    WHERE tx = v_tx RETURNING * INTO r;
  RETURN sync_internal.receipt_answer(r, 'done');
END $$;

-- For domain tables (JOURNAL-02 onward): a domain row may change only for the APPLIED change of this transaction, on
-- the same account, epoch, domain and entity. Returns the revision to store with the domain row.
CREATE OR REPLACE FUNCTION sync_internal.require_applied(p_user uuid, p_epoch bigint, p_domain text, p_entity text)
RETURNS bigint LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE r sync_internal.command_receipt;
BEGIN
  r := sync_internal.current_receipt();
  IF r.operation_id IS NULL OR r.outcome IS DISTINCT FROM 'applied'
     OR ROW(r.user_id, r.data_epoch, r.domain, r.entity_id) IS DISTINCT FROM ROW(p_user, p_epoch, p_domain, p_entity) THEN
    RAISE EXCEPTION 'sync_domain_write_without_applied_change' USING ERRCODE = '42501';
  END IF;
  RETURN r.revision;
END $$;

-- ---------------------------------------------------------------------------------------------------- privileges
REVOKE ALL ON FUNCTION sync_internal.canonical_json(jsonb,integer) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.request_hash(text,text,text,text,bigint,jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.request_canonical(text,text,text,text,bigint,jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.current_receipt() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.cas_reason(text,bigint,boolean,bigint,boolean) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.cas_reason_now(sync_internal.command_receipt) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.cursor_now(uuid,bigint) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.receipt_guard() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.change_guard() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.forbid_live_delete() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.verify_command() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.begin_command(uuid,text,bigint,integer,integer,uuid,text,text,text,text,bigint,jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.receipt_answer(sync_internal.command_receipt,text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.apply_change() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION sync_internal.require_applied(uuid,bigint,text,text) FROM PUBLIC, anon, authenticated, service_role;

-- Account deletion: the guard of 0023 on every owner column (CI checks the coverage).
SELECT public.account_deletion_protect_all();
COMMIT;
