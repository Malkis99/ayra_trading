-- SYNC-03B. Prepared only; manual Production application requires owner approval. Never applied to a remote database
-- by this change. Read-only: no table, no write path, no change to SYNC-03A invariants.
-- Requires: migrations/0029_sync_receipts_feed.sql (and through it 0028, 0023, 0024, 0027).
--
-- public.sync_changes — one page of the caller's change feed (metadata only, no domain payload):
--   * the account is auth.uid() — the only source of the UID; no UID parameter exists;
--   * environment, protocol and schema are checked like the control read (sync_internal.check_environment);
--   * control row, deletion marker, head cursor and the page are read by ONE statement, so they share one snapshot:
--     the page is a contiguous run of committed cursors after p_after (writers allocate cursors under the account
--     barrier, so commit order = cursor order and any snapshot sees a gap-free prefix 1..head);
--   * no row lock: only the shared deletion lock, like the control read, so a deletion request is never half-seen and
--     writers (which take the same lock shared) are never blocked;
--   * refused: missing control (sync_control_missing), foreign project/schema, a deleted account, another epoch, a
--     lifecycle other than active, a cursor above head (sync_cursor_ahead), an invalid request;
--   * sync_cursor_expired is RESERVED for a future compaction (there is no GC: it is never raised today);
--   * bigints are decimal strings on the wire.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DO $$
BEGIN
  IF to_regclass('sync_internal.change_feed') IS NULL OR to_regclass('sync_internal.account_cursor') IS NULL
     OR to_regprocedure('sync_internal.check_environment(text,integer,integer)') IS NULL THEN
    RAISE EXCEPTION 'sync03b_requires_0029';
  END IF;
END $$;

-- PLACEHOLDER page limit (owner to confirm by measurement): 1 … 500 entries per call.
CREATE OR REPLACE FUNCTION public.sync_changes(p_project text, p_protocol integer, p_schema integer, p_epoch bigint,
  p_after bigint, p_limit integer) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  u uuid := auth.uid();
  v_project text; v_epoch bigint; v_schema integer; v_lifecycle text; v_deleting boolean; v_head bigint; v_changes jsonb;
BEGIN
  PERFORM sync_internal.require_read_committed(); -- a stale snapshot could still report active after a deletion
  IF u IS NULL THEN RAISE EXCEPTION 'sync_no_user' USING ERRCODE = '42501'; END IF;
  PERFORM sync_internal.check_environment(p_project, p_protocol, p_schema);
  IF p_epoch IS NULL OR p_epoch < 1 OR p_after IS NULL OR p_after < 0 OR p_limit IS NULL OR p_limit < 1 OR p_limit > 500 THEN
    RAISE EXCEPTION 'sync_changes_invalid_request' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock_shared(public.account_deletion_lock_key(u));
  -- ONE statement, one snapshot: control, deletion marker, head and the page.
  SELECT c.project, c.data_epoch, c.schema_version, c.lifecycle,
         EXISTS (SELECT 1 FROM public.account_deletions d WHERE d.user_id = c.user_id),
         COALESCE((SELECT ac.head FROM sync_internal.account_cursor ac WHERE ac.user_id = c.user_id AND ac.data_epoch = p_epoch), 0),
         COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'cursor', f.change_cursor::text, 'operationId', f.operation_id::text, 'domain', f.domain,
             'entityId', f.entity_id, 'revision', f.revision::text, 'tombstone', f.tombstone) ORDER BY f.change_cursor)
           FROM (SELECT * FROM sync_internal.change_feed x
                 WHERE x.user_id = c.user_id AND x.data_epoch = p_epoch AND x.change_cursor > p_after
                 ORDER BY x.change_cursor LIMIT p_limit) f), '[]'::jsonb)
    INTO v_project, v_epoch, v_schema, v_lifecycle, v_deleting, v_head, v_changes
    FROM sync_internal.account_control c WHERE c.user_id = u;
  IF NOT FOUND THEN RAISE EXCEPTION 'sync_control_missing' USING ERRCODE = '55000'; END IF;
  IF v_project <> p_project OR v_schema <> 2 THEN RAISE EXCEPTION 'sync_control_incompatible' USING ERRCODE = '42501'; END IF;
  IF v_deleting OR v_lifecycle = 'deleted' THEN RAISE EXCEPTION 'sync_account_deleted' USING ERRCODE = '42501'; END IF;
  IF v_epoch <> p_epoch THEN RAISE EXCEPTION 'sync_epoch_mismatch' USING ERRCODE = '42501'; END IF;
  IF v_lifecycle <> 'active' THEN RAISE EXCEPTION 'sync_lifecycle_blocked' USING ERRCODE = '42501'; END IF;
  IF p_after > v_head THEN RAISE EXCEPTION 'sync_cursor_ahead' USING ERRCODE = '22023'; END IF;
  RETURN pg_catalog.jsonb_build_object('account', u::text, 'project', v_project, 'dataEpoch', v_epoch::text,
    'after', p_after::text, 'head', v_head::text, 'changes', v_changes);
END $$;

REVOKE ALL ON FUNCTION public.sync_changes(text,integer,integer,bigint,bigint,integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.sync_changes(text,integer,integer,bigint,bigint,integer) TO authenticated;
COMMIT;
