-- SYNC-03B single-session contract tests of public.sync_changes (PGlite and real PostgreSQL). Real transactions on
-- synthetic users, removed at the end through the auth cascade. Epochs are passed to the API role through custom
-- settings (s3b.*): the authenticated role cannot read a temp table of the test owner.
-- Concurrency (independent connections) is in scripts/test-sync-receipts-postgres.sh section 17.
CREATE OR REPLACE FUNCTION pg_temp.check_true(v boolean, message text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN
  IF v IS DISTINCT FROM true THEN RAISE EXCEPTION 'ASSERT: %', message; END IF;
END $$;
CREATE OR REPLACE FUNCTION pg_temp.expect_message(statement text, expected text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE actual text;
BEGIN
  BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN actual := SQLERRM; END;
  IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'expected "%", got "%" for %', expected, actual, statement; END IF;
END $$;
-- one applied create through the SYNC-03A write path (begin_command → apply_change), in the caller's transaction
CREATE OR REPLACE FUNCTION pg_temp.cmd(p_user text, p_op text, p_entity text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE e bigint := (SELECT data_epoch FROM sync_internal.account_control WHERE user_id = p_user::uuid); b jsonb;
BEGIN
  b := sync_internal.begin_command(p_user::uuid, 'test-project', e, 1, 2, p_op::uuid, 'probe', 'probe.write', p_entity, 'create', NULL, '{}');
  IF b->>'status' = 'replay' THEN RETURN b; END IF;
  RETURN sync_internal.apply_change();
END $$;
-- a page as the authenticated account (UID only from the JWT claim)
CREATE OR REPLACE FUNCTION pg_temp.page(p_epoch bigint, p_after bigint, p_limit integer) RETURNS jsonb LANGUAGE sql AS $$
  SELECT public.sync_changes('test-project', 1, 2, p_epoch, p_after, p_limit);
$$;
CREATE OR REPLACE FUNCTION pg_temp.cursors(p jsonb) RETURNS text LANGUAGE sql AS $$
  SELECT COALESCE((SELECT string_agg(x->>'cursor', ',' ORDER BY (x->>'cursor')::bigint) FROM jsonb_array_elements(p->'changes') x), '');
$$;

-- 1. Privileges: only authenticated may execute; SECURITY DEFINER with an empty search_path.
SELECT pg_temp.check_true((SELECT bool_and(NOT has_function_privilege(r, 'public.sync_changes(text,integer,integer,bigint,bigint,integer)', 'EXECUTE'))
  FROM unnest(ARRAY['anon','service_role']) r), 'only authenticated executes sync_changes');
SELECT pg_temp.check_true(has_function_privilege('authenticated', 'public.sync_changes(text,integer,integer,bigint,bigint,integer)', 'EXECUTE'), 'authenticated executes');
SELECT pg_temp.check_true((SELECT p.prosecdef AND 'search_path=""' = ANY(p.proconfig) FROM pg_proc p
  WHERE p.oid = 'public.sync_changes(text,integer,integer,bigint,bigint,integer)'::regprocedure), 'SECURITY DEFINER, empty search_path');

-- 2. Accounts A (5 changes), B (none), C (no control record).
INSERT INTO auth.users(id,email) VALUES
  ('00000000-0000-4000-8000-000000003001','s3b-a@test.invalid'),
  ('00000000-0000-4000-8000-000000003002','s3b-b@test.invalid'),
  ('00000000-0000-4000-8000-000000003003','s3b-c@test.invalid');
INSERT INTO sync_internal.environment(project) SELECT 'test-project' WHERE NOT EXISTS (SELECT 1 FROM sync_internal.environment);
INSERT INTO sync_internal.account_control(user_id,project,lifecycle) VALUES
  ('00000000-0000-4000-8000-000000003001','test-project','active'),
  ('00000000-0000-4000-8000-000000003002','test-project','active');
BEGIN; SELECT pg_temp.cmd('00000000-0000-4000-8000-000000003001','30000000-0000-4000-8000-000000000001','e1'); COMMIT;
BEGIN; SELECT pg_temp.cmd('00000000-0000-4000-8000-000000003001','30000000-0000-4000-8000-000000000002','e2'); COMMIT;
BEGIN; SELECT pg_temp.cmd('00000000-0000-4000-8000-000000003001','30000000-0000-4000-8000-000000000003','e3'); COMMIT;
BEGIN; SELECT pg_temp.cmd('00000000-0000-4000-8000-000000003001','30000000-0000-4000-8000-000000000004','e4'); COMMIT;
BEGIN; SELECT pg_temp.cmd('00000000-0000-4000-8000-000000003001','30000000-0000-4000-8000-000000000005','e5'); COMMIT;
-- (state changes are wrapped in explicit transactions: a script run as ONE query (PGlite) would otherwise keep them in
-- an implicit block that a later ROLLBACK undoes)
BEGIN;
SELECT set_config('s3b.ea', (SELECT data_epoch::text FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000003001'), false);
SELECT set_config('s3b.eb', (SELECT data_epoch::text FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000003002'), false);
COMMIT;

-- 3. Pages of A: cursor order, no gap, head in the same snapshot, metadata only, bigints as strings.
BEGIN;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000003001',true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.check_true(pg_temp.cursors(pg_temp.page(current_setting('s3b.ea')::bigint, 0, 2)) = '1,2', 'first page 1,2');
SELECT pg_temp.check_true(pg_temp.cursors(pg_temp.page(current_setting('s3b.ea')::bigint, 2, 2)) = '3,4', 'second page 3,4');
SELECT pg_temp.check_true(pg_temp.cursors(pg_temp.page(current_setting('s3b.ea')::bigint, 4, 10)) = '5', 'last page 5');
SELECT pg_temp.check_true(pg_temp.cursors(pg_temp.page(current_setting('s3b.ea')::bigint, 5, 10)) = '', 'at head: empty');
SELECT pg_temp.check_true((SELECT p->>'head' = '5' AND p->>'after' = '0' AND p->>'account' = '00000000-0000-4000-8000-000000003001'
  AND p->>'dataEpoch' = current_setting('s3b.ea') AND jsonb_typeof(p->'head') = 'string' AND jsonb_typeof(p->'dataEpoch') = 'string'
  AND (SELECT bool_and((SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(x) k) = ARRAY['cursor','domain','entityId','operationId','revision','tombstone']
       AND x->>'revision' = x->>'cursor' AND jsonb_typeof(x->'cursor') = 'string') FROM jsonb_array_elements(p->'changes') x)
  AND (SELECT array_agg(k ORDER BY k) FROM jsonb_object_keys(p) k) = ARRAY['account','after','changes','dataEpoch','head','project']
  FROM pg_temp.page(current_setting('s3b.ea')::bigint, 0, 500) p), 'page envelope: strings, metadata only, revision = cursor');
SELECT pg_temp.expect_message($q$SELECT pg_temp.page(current_setting('s3b.ea')::bigint, 6, 10)$q$, 'sync_cursor_ahead');
SELECT pg_temp.expect_message($q$SELECT pg_temp.page(current_setting('s3b.ea')::bigint, -1, 10)$q$, 'sync_changes_invalid_request');
SELECT pg_temp.expect_message($q$SELECT pg_temp.page(current_setting('s3b.ea')::bigint, 0, 0)$q$, 'sync_changes_invalid_request');
SELECT pg_temp.expect_message($q$SELECT pg_temp.page(current_setting('s3b.ea')::bigint, 0, 501)$q$, 'sync_changes_invalid_request');
SELECT pg_temp.expect_message($q$SELECT pg_temp.page(0, 0, 10)$q$, 'sync_changes_invalid_request');
SELECT pg_temp.expect_message($q$SELECT pg_temp.page(NULL, 0, 10)$q$, 'sync_changes_invalid_request');
SELECT pg_temp.expect_message($q$SELECT pg_temp.page(current_setting('s3b.ea')::bigint, NULL, 10)$q$, 'sync_changes_invalid_request');
SELECT pg_temp.expect_message($q$SELECT pg_temp.page(current_setting('s3b.ea')::bigint + 1000, 0, 10)$q$, 'sync_epoch_mismatch');
SELECT pg_temp.expect_message($q$SELECT public.sync_changes('other-project', 1, 2, current_setting('s3b.ea')::bigint, 0, 10)$q$, 'sync_project_mismatch');
SELECT pg_temp.expect_message($q$SELECT public.sync_changes('test-project', 2, 2, current_setting('s3b.ea')::bigint, 0, 10)$q$, 'sync_client_incompatible');
SELECT pg_temp.expect_message($q$SELECT public.sync_changes('test-project', 1, 3, current_setting('s3b.ea')::bigint, 0, 10)$q$, 'sync_client_incompatible');
ROLLBACK;

-- 4. Cross-account isolation: B sees only its own (empty) feed, even asking for A's epoch; C has no control record.
BEGIN;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000003002',true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.check_true((SELECT p->>'head' = '0' AND pg_temp.cursors(p) = '' AND p->>'account' = '00000000-0000-4000-8000-000000003002'
  FROM pg_temp.page(current_setting('s3b.eb')::bigint, 0, 10) p), 'B: own empty feed');
SELECT pg_temp.expect_message($q$SELECT pg_temp.page(current_setting('s3b.ea')::bigint, 0, 10)$q$, 'sync_epoch_mismatch');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000003003',true);
SELECT pg_temp.expect_message($q$SELECT pg_temp.page(1, 0, 10)$q$, 'sync_control_missing');
SELECT set_config('request.jwt.claim.sub','',true);
SELECT pg_temp.expect_message($q$SELECT pg_temp.page(1, 0, 10)$q$, 'sync_no_user');
ROLLBACK;
BEGIN;
SET LOCAL ROLE anon;
SELECT pg_temp.expect_message($q$SELECT public.sync_changes('test-project', 1, 2, 1, 0, 10)$q$, 'permission denied for function sync_changes');
ROLLBACK;

-- 5. Isolation: only READ COMMITTED (a stale snapshot could hide a deletion).
BEGIN ISOLATION LEVEL REPEATABLE READ;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000003001',true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_message($q$SELECT pg_temp.page(current_setting('s3b.ea')::bigint, 0, 10)$q$, 'sync_isolation_unsupported');
ROLLBACK;

-- 6. Lifecycle and epoch: a reset makes the old epoch unreadable; the new epoch starts at head 0; a non-active
--    lifecycle is refused; a deleted account is refused.
BEGIN;
UPDATE sync_internal.account_control SET lifecycle = 'resetting' WHERE user_id = '00000000-0000-4000-8000-000000003001';
SELECT set_config('s3b.ea2', (SELECT data_epoch::text FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000003001'), false);
COMMIT;
BEGIN;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000003001',true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_message($q$SELECT pg_temp.page(current_setting('s3b.ea2')::bigint, 0, 10)$q$, 'sync_lifecycle_blocked');
SELECT pg_temp.expect_message($q$SELECT pg_temp.page(current_setting('s3b.ea')::bigint, 0, 10)$q$, 'sync_epoch_mismatch');
ROLLBACK;
BEGIN; UPDATE sync_internal.account_control SET lifecycle = 'active' WHERE user_id = '00000000-0000-4000-8000-000000003001'; COMMIT;
BEGIN;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000003001',true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.check_true((SELECT p->>'head' = '0' AND pg_temp.cursors(p) = '' FROM pg_temp.page(current_setting('s3b.ea2')::bigint, 0, 10) p), 'new epoch: own empty feed');
SELECT pg_temp.expect_message($q$SELECT pg_temp.page(current_setting('s3b.ea')::bigint, 0, 10)$q$, 'sync_epoch_mismatch');
ROLLBACK;
BEGIN; SET LOCAL ROLE service_role; SELECT public.account_deletion_begin('00000000-0000-4000-8000-000000003002'); COMMIT;
BEGIN;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000003002',true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_message($q$SELECT pg_temp.page(current_setting('s3b.eb')::bigint, 0, 10)$q$, 'sync_account_deleted');
ROLLBACK;

-- 7. The read changes nothing; cleanup through the auth cascade.
SELECT pg_temp.check_true((SELECT count(*) FROM sync_internal.change_feed WHERE user_id = '00000000-0000-4000-8000-000000003001') = 5, 'reads changed nothing');
DELETE FROM auth.users WHERE id IN ('00000000-0000-4000-8000-000000003001','00000000-0000-4000-8000-000000003002','00000000-0000-4000-8000-000000003003');
SELECT pg_temp.check_true((SELECT count(*) FROM sync_internal.command_receipt WHERE user_id::text LIKE '00000000-0000-4000-8000-00000000300%') = 0, 'cleanup');
