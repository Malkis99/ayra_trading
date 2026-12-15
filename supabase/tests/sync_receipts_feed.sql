-- SYNC-03A single-session contract tests (PGlite and real PostgreSQL). One command per transaction, so this file runs
-- real transactions on synthetic users and removes them at the end through the auth cascade (which is itself tested).
-- Counters come from global sequences / per-epoch rows: assertions use stored values, never absolute epochs.
-- Concurrency (independent connections) is in scripts/test-sync-receipts-postgres.sh.
CREATE OR REPLACE FUNCTION pg_temp.check_true(v boolean, message text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN
  IF v IS DISTINCT FROM true THEN RAISE EXCEPTION 'ASSERT: %', message; END IF;
END $$;
CREATE OR REPLACE FUNCTION pg_temp.expect_message(statement text, expected text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE actual text;
BEGIN
  BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN actual := SQLERRM; END;
  IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'expected "%", got "%" for %', expected, actual, statement; END IF;
END $$;
CREATE OR REPLACE FUNCTION pg_temp.expect_state(statement text, expected text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE actual text;
BEGIN
  BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN actual := SQLSTATE; END;
  IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'expected %, got % for %', expected, actual, statement; END IF;
END $$;
DROP TABLE IF EXISTS pg_temp.t;
CREATE TEMP TABLE t(k text PRIMARY KEY, v bigint);

-- 1. Objects are nobody's from the API: no table access, no function execution, RLS on.
SELECT pg_temp.check_true((SELECT bool_and(NOT has_table_privilege(r, x, p))
  FROM unnest(ARRAY['anon','authenticated','service_role']) r,
       unnest(ARRAY['sync_internal.command_receipt','sync_internal.entity_revision','sync_internal.account_cursor','sync_internal.change_feed']) x,
       unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p), 'no API table privilege');
SELECT pg_temp.check_true((SELECT bool_and(NOT has_function_privilege(r, f, 'EXECUTE'))
  FROM unnest(ARRAY['anon','authenticated','service_role']) r,
       unnest(ARRAY['sync_internal.begin_command(uuid,text,bigint,integer,integer,uuid,text,text,text,text,bigint,jsonb)',
         'sync_internal.apply_change()','sync_internal.require_applied(uuid,bigint,text,text)','sync_internal.current_receipt()',
         'sync_internal.request_hash(text,text,text,text,bigint,jsonb)','sync_internal.request_canonical(text,text,text,text,bigint,jsonb)',
         'sync_internal.canonical_json(jsonb,integer)','sync_internal.receipt_guard()','sync_internal.change_guard()',
         'sync_internal.verify_command()','sync_internal.forbid_live_delete()',
         'sync_internal.receipt_answer(sync_internal.command_receipt,text)']) f), 'internal primitives not API callable');
SELECT pg_temp.check_true((SELECT bool_and(c.relrowsecurity) FROM pg_class c
  WHERE c.oid IN ('sync_internal.command_receipt'::regclass,'sync_internal.entity_revision'::regclass,
    'sync_internal.account_cursor'::regclass,'sync_internal.change_feed'::regclass)), 'RLS enabled');
SELECT pg_temp.check_true((SELECT bool_and(p.prosecdef AND 'search_path=""' = ANY(p.proconfig))
  FROM pg_proc p WHERE p.oid IN ('sync_internal.begin_command(uuid,text,bigint,integer,integer,uuid,text,text,text,text,bigint,jsonb)'::regprocedure,
    'sync_internal.apply_change()'::regprocedure,'sync_internal.require_applied(uuid,bigint,text,text)'::regprocedure,
    'sync_internal.receipt_guard()'::regprocedure,'sync_internal.change_guard()'::regprocedure,'sync_internal.verify_command()'::regprocedure)),
  'SECURITY DEFINER with an empty search_path');
SELECT pg_temp.check_true((SELECT count(*) = 4 FROM pg_trigger WHERE tgname = 'sync_verify_command' AND tgdeferrable AND tginitdeferred),
  'deferred integrity check on all four tables');

-- 2. Synthetic accounts and the harness-only domain (never in a migration).
INSERT INTO auth.users(id,email) VALUES
  ('00000000-0000-4000-8000-000000002901','s3a@test.invalid'),
  ('00000000-0000-4000-8000-000000002902','s3b@test.invalid'),
  ('00000000-0000-4000-8000-000000002903','s3c@test.invalid');
INSERT INTO sync_internal.environment(project) SELECT 'test-project' WHERE NOT EXISTS (SELECT 1 FROM sync_internal.environment);
INSERT INTO sync_internal.account_control(user_id,project,lifecycle) VALUES
  ('00000000-0000-4000-8000-000000002901','test-project','active'),
  ('00000000-0000-4000-8000-000000002902','test-project','active'),
  ('00000000-0000-4000-8000-000000002903','test-project','active');
INSERT INTO t SELECT 'eA', data_epoch FROM sync_internal.account_control WHERE user_id = '00000000-0000-4000-8000-000000002901';
INSERT INTO t SELECT 'eB', data_epoch FROM sync_internal.account_control WHERE user_id = '00000000-0000-4000-8000-000000002902';
INSERT INTO t SELECT 'eC', data_epoch FROM sync_internal.account_control WHERE user_id = '00000000-0000-4000-8000-000000002903';

CREATE SCHEMA sync_test_domain;
CREATE TABLE sync_test_domain.note (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, data_epoch bigint NOT NULL, entity_id text NOT NULL,
  body text, deleted boolean NOT NULL, revision bigint NOT NULL, PRIMARY KEY (user_id, data_epoch, entity_id));
CREATE FUNCTION sync_test_domain.note_guard() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  NEW.revision := sync_internal.require_applied(NEW.user_id, NEW.data_epoch, 'probe', NEW.entity_id);
  RETURN NEW;
END $$;
CREATE TRIGGER note_guard BEFORE INSERT OR UPDATE ON sync_test_domain.note FOR EACH ROW EXECUTE FUNCTION sync_test_domain.note_guard();
-- The shape every future domain RPC follows: begin (barrier, replay) → apply (CAS, cursor) → domain write if applied.
CREATE FUNCTION sync_test_domain.write(p_user uuid, p_epoch bigint, p_op uuid, p_entity text, p_action text, p_expected bigint,
  p_body text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE b jsonb; a jsonb;
BEGIN
  b := sync_internal.begin_command(p_user, 'test-project', p_epoch, 1, 2, p_op, 'probe', 'probe.write', p_entity, p_action,
    p_expected, CASE WHEN p_body IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('body', p_body) END);
  IF b->>'status' = 'replay' THEN RETURN b; END IF;
  a := sync_internal.apply_change();
  IF a->>'outcome' = 'applied' THEN
    INSERT INTO sync_test_domain.note(user_id, data_epoch, entity_id, body, deleted, revision)
      VALUES (p_user, p_epoch, p_entity, p_body, p_action = 'delete', 0)
      ON CONFLICT (user_id, data_epoch, entity_id) DO UPDATE SET body = EXCLUDED.body, deleted = EXCLUDED.deleted;
  END IF;
  RETURN a;
END $$;
CREATE OR REPLACE FUNCTION pg_temp.w(p_user text, p_epoch text, p_op text, p_entity text, p_action text, p_expected bigint, p_body text)
RETURNS jsonb LANGUAGE sql AS $$
  SELECT sync_test_domain.write(p_user::uuid, (SELECT v FROM t WHERE k = p_epoch), p_op::uuid, p_entity, p_action, p_expected, p_body);
$$;

-- 3. Create → applied: cursor 1, revision 1, one feed row, the domain row carries the revision (T04 base).
BEGIN;
INSERT INTO t SELECT 'r1', (pg_temp.w('00000000-0000-4000-8000-000000002901','eA','10000000-0000-4000-8000-000000000001','n1','create',NULL,'first')->>'revision')::bigint;
COMMIT;
SELECT pg_temp.check_true((SELECT v FROM t WHERE k='r1') = 1, 'first applied change of an epoch: cursor 1');
SELECT pg_temp.check_true((SELECT head FROM sync_internal.account_cursor WHERE user_id='00000000-0000-4000-8000-000000002901') = 1, 'cursor head 1');
SELECT pg_temp.check_true((SELECT count(*) FROM sync_internal.change_feed WHERE user_id='00000000-0000-4000-8000-000000002901') = 1, 'one feed row');
SELECT pg_temp.check_true((SELECT revision = 1 AND NOT tombstone FROM sync_internal.entity_revision WHERE entity_id='n1'), 'entity revision 1');
SELECT pg_temp.check_true((SELECT revision = 1 AND body = 'first' FROM sync_test_domain.note WHERE entity_id='n1'), 'domain row at revision 1');
SELECT pg_temp.check_true((SELECT outcome = 'applied' AND revision = 1 AND change_cursor = 1 FROM sync_internal.command_receipt
  WHERE operation_id='10000000-0000-4000-8000-000000000001'), 'applied receipt');

-- 4. Replay (lost ACK, retry): the stored result, no new cursor, revision, feed or domain effect (T07, T11).
BEGIN;
SELECT pg_temp.check_true((SELECT r->>'status' = 'replay' AND r->>'outcome' = 'applied' AND r->>'revision' = '1' AND r->>'cursor' = '1'
  FROM (SELECT pg_temp.w('00000000-0000-4000-8000-000000002901','eA','10000000-0000-4000-8000-000000000001','n1','create',NULL,'first') r) x), 'replay returns the stored result');
COMMIT;
SELECT pg_temp.check_true((SELECT head FROM sync_internal.account_cursor WHERE user_id='00000000-0000-4000-8000-000000002901') = 1
  AND (SELECT count(*) FROM sync_internal.change_feed WHERE user_id='00000000-0000-4000-8000-000000002901') = 1
  AND (SELECT count(*) FROM sync_internal.command_receipt WHERE user_id='00000000-0000-4000-8000-000000002901') = 1, 'replay: no new effect');

-- 5. Same operationId, different payload / different identity → refused; the stored receipt is unchanged.
SELECT pg_temp.expect_message($q$SELECT pg_temp.w('00000000-0000-4000-8000-000000002901','eA','10000000-0000-4000-8000-000000000001','n1','create',NULL,'other')$q$, 'sync_operation_conflict');
SELECT pg_temp.expect_message($q$SELECT pg_temp.w('00000000-0000-4000-8000-000000002901','eA','10000000-0000-4000-8000-000000000001','n9','create',NULL,'first')$q$, 'sync_operation_conflict');
SELECT pg_temp.expect_state($q$SELECT pg_temp.w('00000000-0000-4000-8000-000000002901','eA','10000000-0000-4000-8000-000000000001','n1','create',NULL,'other')$q$, '23505');

-- 6. Update from the current revision → applied, revision 2; a second update from the OLD base → conflict (T04):
--    the receipt is final and deterministic, the cursor does not move, no feed row, the domain row keeps the winner.
BEGIN; SELECT pg_temp.w('00000000-0000-4000-8000-000000002901','eA','10000000-0000-4000-8000-000000000002','n1','update',1,'second'); COMMIT;
BEGIN;
SELECT pg_temp.check_true((SELECT r->>'outcome' = 'conflict' AND r->>'conflictReason' = 'revision' AND r->>'conflictRevision' = '2' AND r->>'cursor' IS NULL
  FROM (SELECT pg_temp.w('00000000-0000-4000-8000-000000002901','eA','10000000-0000-4000-8000-000000000003','n1','update',1,'stale') r) x), 'stale base: conflict');
COMMIT;
SELECT pg_temp.check_true((SELECT head FROM sync_internal.account_cursor WHERE user_id='00000000-0000-4000-8000-000000002901') = 2, 'conflict: no cursor advance');
SELECT pg_temp.check_true((SELECT count(*) FROM sync_internal.change_feed WHERE user_id='00000000-0000-4000-8000-000000002901') = 2, 'conflict: no feed row');
SELECT pg_temp.check_true((SELECT body = 'second' AND revision = 2 FROM sync_test_domain.note WHERE entity_id='n1'), 'conflict: winner kept');
SELECT pg_temp.check_true((SELECT outcome = 'conflict' AND change_cursor IS NULL AND revision IS NULL FROM sync_internal.command_receipt
  WHERE operation_id='10000000-0000-4000-8000-000000000003'), 'conflict receipt stored');
BEGIN;
SELECT pg_temp.check_true((SELECT r->>'status' = 'replay' AND r->>'outcome' = 'conflict' AND r->>'conflictRevision' = '2'
  FROM (SELECT pg_temp.w('00000000-0000-4000-8000-000000002901','eA','10000000-0000-4000-8000-000000000003','n1','update',1,'stale') r) x), 'conflict replay is deterministic');
COMMIT;

-- 7. Delete → tombstone (revision 3). The id stays reserved: create, update and delete all conflict as tombstoned (T21).
BEGIN; SELECT pg_temp.w('00000000-0000-4000-8000-000000002901','eA','10000000-0000-4000-8000-000000000004','n1','delete',2,NULL); COMMIT;
SELECT pg_temp.check_true((SELECT revision = 3 AND tombstone FROM sync_internal.entity_revision WHERE entity_id='n1'), 'tombstone at revision 3');
SELECT pg_temp.check_true((SELECT tombstone FROM sync_internal.change_feed WHERE change_cursor = 3 AND user_id='00000000-0000-4000-8000-000000002901'), 'feed marks the tombstone');
BEGIN;
SELECT pg_temp.check_true((SELECT r->>'conflictReason' = 'tombstoned' FROM (SELECT pg_temp.w('00000000-0000-4000-8000-000000002901','eA','10000000-0000-4000-8000-000000000005','n1','create',NULL,'again') r) x), 'no resurrection by create');
COMMIT;
BEGIN;
SELECT pg_temp.check_true((SELECT r->>'conflictReason' = 'tombstoned' FROM (SELECT pg_temp.w('00000000-0000-4000-8000-000000002901','eA','10000000-0000-4000-8000-000000000006','n1','update',3,'again') r) x), 'no resurrection by update');
COMMIT;
SELECT pg_temp.check_true((SELECT head FROM sync_internal.account_cursor WHERE user_id='00000000-0000-4000-8000-000000002901') = 3, 'tombstone conflicts allocate nothing');
-- update of a missing entity: conflict "missing" with no revision
BEGIN;
SELECT pg_temp.check_true((SELECT r->>'conflictReason' = 'missing' AND r->>'conflictRevision' IS NULL
  FROM (SELECT pg_temp.w('00000000-0000-4000-8000-000000002901','eA','10000000-0000-4000-8000-000000000007','nX','update',1,'x') r) x), 'missing entity');
COMMIT;

-- 8. Inside one transaction: duplicate apply, a second command, a domain write without an applied change.
BEGIN;
SELECT sync_internal.begin_command('00000000-0000-4000-8000-000000002901','test-project',(SELECT v FROM t WHERE k='eA'),1,2,
  '10000000-0000-4000-8000-000000000008','probe','probe.write','n2','create',NULL,'{}');
SELECT pg_temp.expect_message($q$INSERT INTO sync_test_domain.note VALUES ('00000000-0000-4000-8000-000000002901',(SELECT v FROM t WHERE k='eA'),'n2','x',false,0)$q$, 'sync_domain_write_without_applied_change');
SELECT sync_internal.apply_change();
SELECT pg_temp.expect_message($q$SELECT sync_internal.apply_change()$q$, 'sync_command_already_finished');
SELECT pg_temp.expect_message($q$SELECT sync_internal.begin_command('00000000-0000-4000-8000-000000002901','test-project',(SELECT v FROM t WHERE k='eA'),1,2,'10000000-0000-4000-8000-000000000009','probe','probe.write','n3','create',NULL,'{}')$q$, 'sync_one_command_per_transaction');
SELECT pg_temp.expect_message($q$INSERT INTO sync_test_domain.note VALUES ('00000000-0000-4000-8000-000000002901',(SELECT v FROM t WHERE k='eA'),'n9','x',false,0)$q$, 'sync_domain_write_without_applied_change');
ROLLBACK;
SELECT pg_temp.check_true((SELECT count(*) = 0 FROM sync_internal.command_receipt WHERE operation_id='10000000-0000-4000-8000-000000000008'), 'rolled back command leaves nothing');
SELECT pg_temp.check_true((SELECT head FROM sync_internal.account_cursor WHERE user_id='00000000-0000-4000-8000-000000002901') = 3, 'abort after cursor allocation: no gap');

-- 9. Commit without apply_change: the deferred check refuses (checked early with SET CONSTRAINTS ... IMMEDIATE).
BEGIN;
SELECT sync_internal.begin_command('00000000-0000-4000-8000-000000002901','test-project',(SELECT v FROM t WHERE k='eA'),1,2,
  '10000000-0000-4000-8000-000000000010','probe','probe.write','n4','create',NULL,'{}');
SELECT pg_temp.expect_message('SET CONSTRAINTS ALL IMMEDIATE', 'sync_command_unfinished');
ROLLBACK;

-- 10. Bypass attempts by a privileged caller (the owner): nothing changes outside an open command of the same account,
--     epoch, operation, domain and entity; a receipt cannot be created around the barrier.
BEGIN;
SELECT pg_temp.expect_message($q$INSERT INTO sync_internal.account_cursor(user_id,data_epoch,head,operation_id,changed_tx) VALUES ('00000000-0000-4000-8000-000000002901',(SELECT v FROM t WHERE k='eA'),4,'10000000-0000-4000-8000-000000000001',pg_current_xact_id())$q$, 'sync_change_without_open_command');
SELECT pg_temp.expect_message($q$UPDATE sync_internal.account_cursor SET head = head + 1 WHERE user_id='00000000-0000-4000-8000-000000002901'$q$, 'sync_change_without_open_command');
SELECT pg_temp.expect_message($q$INSERT INTO sync_internal.change_feed VALUES ('00000000-0000-4000-8000-000000002901',(SELECT v FROM t WHERE k='eA'),4,'10000000-0000-4000-8000-000000000001','probe','n1',4,false,pg_current_xact_id())$q$, 'sync_change_without_open_command');
SELECT pg_temp.expect_message($q$UPDATE sync_internal.entity_revision SET revision = 9 WHERE entity_id='n1'$q$, 'sync_change_without_open_command');
SELECT pg_temp.expect_message($q$INSERT INTO sync_internal.command_receipt(user_id,operation_id,data_epoch,hash_version,request_hash,domain,kind,entity_id,action,tx,created_at) VALUES ('00000000-0000-4000-8000-000000002901','10000000-0000-4000-8000-000000000011',(SELECT v FROM t WHERE k='eA')+1000,1,repeat('a',64),'probe','probe.write','n5','create',pg_current_xact_id(),now())$q$, 'sync_epoch_mismatch');
SELECT pg_temp.expect_message($q$INSERT INTO sync_internal.command_receipt(user_id,operation_id,data_epoch,hash_version,request_hash,domain,kind,entity_id,action,outcome,revision,change_cursor,tx,created_at) VALUES ('00000000-0000-4000-8000-000000002901','10000000-0000-4000-8000-000000000012',(SELECT v FROM t WHERE k='eA'),1,repeat('a',64),'probe','probe.write','n5','create','applied',9,9,pg_current_xact_id(),now())$q$, 'sync_receipt_must_open');
SELECT pg_temp.expect_message($q$INSERT INTO sync_internal.command_receipt(user_id,operation_id,data_epoch,hash_version,request_hash,domain,kind,entity_id,action,tx,created_at) VALUES ('00000000-0000-4000-8000-000000002901','10000000-0000-4000-8000-000000000013',(SELECT v FROM t WHERE k='eA'),1,repeat('a',64),'probe','probe.write','n5','create','1'::xid8,now())$q$, 'sync_receipt_tx_server_only');
ROLLBACK;

-- 11. An open command cannot touch another account, operation or entity (mismatched identity).
BEGIN;
SELECT sync_internal.begin_command('00000000-0000-4000-8000-000000002901','test-project',(SELECT v FROM t WHERE k='eA'),1,2,
  '10000000-0000-4000-8000-000000000014','probe','probe.write','n6','create',NULL,'{}');
SELECT pg_temp.expect_message($q$INSERT INTO sync_internal.account_cursor(user_id,data_epoch,head,operation_id,changed_tx) VALUES ('00000000-0000-4000-8000-000000002902',(SELECT v FROM t WHERE k='eB'),1,'10000000-0000-4000-8000-000000000014',pg_current_xact_id())$q$, 'sync_change_identity_mismatch');
SELECT pg_temp.expect_message($q$INSERT INTO sync_internal.entity_revision(user_id,data_epoch,domain,entity_id,revision,tombstone,operation_id,changed_tx) VALUES ('00000000-0000-4000-8000-000000002901',(SELECT v FROM t WHERE k='eA'),'probe','other',4,false,'10000000-0000-4000-8000-000000000014',pg_current_xact_id())$q$, 'sync_change_identity_mismatch');
SELECT pg_temp.expect_message($q$INSERT INTO sync_internal.change_feed VALUES ('00000000-0000-4000-8000-000000002901',(SELECT v FROM t WHERE k='eA'),4,'10000000-0000-4000-8000-000000000001','probe','n6',4,false,pg_current_xact_id())$q$, 'sync_change_identity_mismatch');
SELECT pg_temp.expect_message($q$INSERT INTO sync_internal.account_cursor(user_id,data_epoch,head,operation_id,changed_tx) VALUES ('00000000-0000-4000-8000-000000002901',(SELECT v FROM t WHERE k='eA')+1000,1,'10000000-0000-4000-8000-000000000014',pg_current_xact_id())$q$, 'sync_change_identity_mismatch');
ROLLBACK;

-- 12. Hand-made "finishing" that does not match: a revision and cursor without feed (applied, incomplete); a conflict
--     that moved the cursor; an applied receipt whose cursor differs from the allocated one. All refused at the check.
BEGIN;
SELECT sync_internal.begin_command('00000000-0000-4000-8000-000000002901','test-project',(SELECT v FROM t WHERE k='eA'),1,2,
  '10000000-0000-4000-8000-000000000015','probe','probe.write','n7','create',NULL,'{}');
UPDATE sync_internal.account_cursor SET head = head + 1, operation_id = '10000000-0000-4000-8000-000000000015' WHERE user_id = '00000000-0000-4000-8000-000000002901';
INSERT INTO sync_internal.entity_revision(user_id,data_epoch,domain,entity_id,revision,tombstone,operation_id,changed_tx)
  VALUES ('00000000-0000-4000-8000-000000002901',(SELECT v FROM t WHERE k='eA'),'probe','n7',4,false,'10000000-0000-4000-8000-000000000015',pg_current_xact_id());
UPDATE sync_internal.command_receipt SET outcome = 'applied', revision = 4, change_cursor = 4 WHERE tx = pg_current_xact_id();
SELECT pg_temp.expect_message('SET CONSTRAINTS ALL IMMEDIATE', 'sync_applied_change_incomplete');
ROLLBACK;
BEGIN;
SELECT sync_internal.begin_command('00000000-0000-4000-8000-000000002901','test-project',(SELECT v FROM t WHERE k='eA'),1,2,
  '10000000-0000-4000-8000-000000000016','probe','probe.write','n7','create',NULL,'{}');
UPDATE sync_internal.account_cursor SET head = head + 1, operation_id = '10000000-0000-4000-8000-000000000016' WHERE user_id = '00000000-0000-4000-8000-000000002901';
UPDATE sync_internal.command_receipt SET outcome = 'conflict', conflict_reason = 'exists' WHERE tx = pg_current_xact_id();
SELECT pg_temp.expect_message('SET CONSTRAINTS ALL IMMEDIATE', 'sync_conflict_with_changes');
ROLLBACK;
BEGIN;
SELECT sync_internal.begin_command('00000000-0000-4000-8000-000000002901','test-project',(SELECT v FROM t WHERE k='eA'),1,2,
  '10000000-0000-4000-8000-000000000017','probe','probe.write','n7','create',NULL,'{}');
UPDATE sync_internal.account_cursor SET head = head + 1, operation_id = '10000000-0000-4000-8000-000000000017' WHERE user_id = '00000000-0000-4000-8000-000000002901';
INSERT INTO sync_internal.entity_revision(user_id,data_epoch,domain,entity_id,revision,tombstone,operation_id,changed_tx)
  VALUES ('00000000-0000-4000-8000-000000002901',(SELECT v FROM t WHERE k='eA'),'probe','n7',5,false,'10000000-0000-4000-8000-000000000017',pg_current_xact_id());
INSERT INTO sync_internal.change_feed VALUES ('00000000-0000-4000-8000-000000002901',(SELECT v FROM t WHERE k='eA'),5,'10000000-0000-4000-8000-000000000017','probe','n7',5,false,pg_current_xact_id());
UPDATE sync_internal.command_receipt SET outcome = 'applied', revision = 5, change_cursor = 5 WHERE tx = pg_current_xact_id();
SELECT pg_temp.expect_message('SET CONSTRAINTS ALL IMMEDIATE', 'sync_applied_change_mismatch');
ROLLBACK;
-- a second cursor allocation in one transaction is refused at once
BEGIN;
SELECT sync_internal.begin_command('00000000-0000-4000-8000-000000002901','test-project',(SELECT v FROM t WHERE k='eA'),1,2,
  '10000000-0000-4000-8000-000000000018','probe','probe.write','n8','create',NULL,'{}');
UPDATE sync_internal.account_cursor SET head = head + 1, operation_id = '10000000-0000-4000-8000-000000000018' WHERE user_id = '00000000-0000-4000-8000-000000002901';
SELECT pg_temp.expect_message($q$UPDATE sync_internal.account_cursor SET head = head + 1 WHERE user_id = '00000000-0000-4000-8000-000000002901'$q$, 'sync_cursor_already_allocated');
SELECT pg_temp.expect_message($q$UPDATE sync_internal.account_cursor SET head = head + 5, changed_tx = '1'::xid8 WHERE user_id = '00000000-0000-4000-8000-000000002901'$q$, 'sync_cursor_already_allocated');
ROLLBACK;

-- 13. Final receipts, tombstones and the feed are immutable; nothing of a live account is deleted or truncated.
SELECT pg_temp.expect_message($q$UPDATE sync_internal.command_receipt SET outcome = 'conflict', revision = NULL, change_cursor = NULL, conflict_reason = 'exists' WHERE operation_id = '10000000-0000-4000-8000-000000000001'$q$, 'sync_receipt_immutable');
SELECT pg_temp.expect_message($q$DELETE FROM sync_internal.command_receipt WHERE operation_id = '10000000-0000-4000-8000-000000000001'$q$, 'sync_delete_forbidden');
SELECT pg_temp.expect_message($q$DELETE FROM sync_internal.change_feed WHERE user_id = '00000000-0000-4000-8000-000000002901'$q$, 'sync_delete_forbidden');
SELECT pg_temp.expect_message($q$DELETE FROM sync_internal.entity_revision WHERE entity_id = 'n1'$q$, 'sync_delete_forbidden');
SELECT pg_temp.expect_message($q$DELETE FROM sync_internal.account_cursor$q$, 'sync_delete_forbidden');
SELECT pg_temp.expect_message($q$TRUNCATE sync_internal.change_feed$q$, 'sync_truncate_forbidden');
SELECT pg_temp.expect_message($q$TRUNCATE sync_internal.command_receipt CASCADE$q$, 'sync_truncate_forbidden');
BEGIN;
SELECT sync_internal.begin_command('00000000-0000-4000-8000-000000002901','test-project',(SELECT v FROM t WHERE k='eA'),1,2,
  '10000000-0000-4000-8000-000000000019','probe','probe.write','n1','update',3,'{}');
SELECT pg_temp.expect_message($q$UPDATE sync_internal.entity_revision SET tombstone = false, revision = 9, operation_id = '10000000-0000-4000-8000-000000000019' WHERE entity_id = 'n1'$q$, 'sync_entity_tombstoned');
ROLLBACK;

-- 14. Isolation: only READ COMMITTED.
BEGIN ISOLATION LEVEL REPEATABLE READ;
SELECT pg_temp.expect_message($q$SELECT pg_temp.w('00000000-0000-4000-8000-000000002901','eA','10000000-0000-4000-8000-000000000020','n9','create',NULL,'x')$q$, 'sync_isolation_unsupported');
ROLLBACK;
BEGIN ISOLATION LEVEL SERIALIZABLE;
SELECT pg_temp.expect_message($q$SELECT pg_temp.w('00000000-0000-4000-8000-000000002901','eA','10000000-0000-4000-8000-000000000021','n9','create',NULL,'x')$q$, 'sync_isolation_unsupported');
ROLLBACK;

-- 15. Cross-account and cross-epoch isolation; per-epoch cursors (T19 single-session part).
SELECT pg_temp.expect_message($q$SELECT pg_temp.w('00000000-0000-4000-8000-000000002902','eA','10000000-0000-4000-8000-000000000022','n1','create',NULL,'x')$q$, 'sync_epoch_mismatch');
BEGIN; SELECT pg_temp.w('00000000-0000-4000-8000-000000002902','eB','10000000-0000-4000-8000-000000000001','n1','create',NULL,'b'); COMMIT;
SELECT pg_temp.check_true((SELECT head FROM sync_internal.account_cursor WHERE user_id='00000000-0000-4000-8000-000000002902') = 1
  AND (SELECT head FROM sync_internal.account_cursor WHERE user_id='00000000-0000-4000-8000-000000002901') = 3,
  'accounts have their own cursor; the same operation id in another account is another command');
UPDATE sync_internal.account_control SET lifecycle = 'resetting' WHERE user_id = '00000000-0000-4000-8000-000000002901';
SELECT pg_temp.expect_message($q$SELECT pg_temp.w('00000000-0000-4000-8000-000000002901','eA','10000000-0000-4000-8000-000000000023','n1','create',NULL,'x')$q$, 'sync_epoch_mismatch');
UPDATE sync_internal.account_control SET lifecycle = 'active' WHERE user_id = '00000000-0000-4000-8000-000000002901';
INSERT INTO t SELECT 'eA2', data_epoch FROM sync_internal.account_control WHERE user_id = '00000000-0000-4000-8000-000000002901';
SELECT pg_temp.check_true((SELECT v FROM t WHERE k='eA2') > (SELECT v FROM t WHERE k='eA'), 'reset issued a higher epoch');
SELECT pg_temp.expect_message($q$SELECT pg_temp.w('00000000-0000-4000-8000-000000002901','eA','10000000-0000-4000-8000-000000000024','n1','create',NULL,'x')$q$, 'sync_epoch_mismatch');
SELECT pg_temp.expect_message($q$SELECT pg_temp.w('00000000-0000-4000-8000-000000002901','eA2','10000000-0000-4000-8000-000000000001','n1','create',NULL,'first')$q$, 'sync_operation_epoch_mismatch');
BEGIN; SELECT pg_temp.w('00000000-0000-4000-8000-000000002901','eA2','10000000-0000-4000-8000-000000000025','n1','create',NULL,'new epoch'); COMMIT;
SELECT pg_temp.check_true((SELECT head FROM sync_internal.account_cursor WHERE user_id='00000000-0000-4000-8000-000000002901' AND data_epoch=(SELECT v FROM t WHERE k='eA2')) = 1
  AND (SELECT head FROM sync_internal.account_cursor WHERE user_id='00000000-0000-4000-8000-000000002901' AND data_epoch=(SELECT v FROM t WHERE k='eA')) = 3
  AND (SELECT tombstone FROM sync_internal.entity_revision WHERE entity_id='n1' AND data_epoch=(SELECT v FROM t WHERE k='eA')),
  'new epoch: own cursor from 1; the old epoch rows stay as they were');

-- 16. Direct API-role access is refused (table and function).
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000002901',false);
SET ROLE authenticated;
SELECT pg_temp.expect_state($q$SELECT * FROM sync_internal.command_receipt$q$, '42501');
SELECT pg_temp.expect_state($q$SELECT * FROM sync_internal.change_feed$q$, '42501');
SELECT pg_temp.expect_state($q$INSERT INTO sync_internal.account_cursor VALUES (auth.uid(),1,1,gen_random_uuid(),pg_current_xact_id())$q$, '42501');
SELECT pg_temp.expect_state($q$SELECT sync_internal.begin_command(auth.uid(),'test-project',1,1,2,gen_random_uuid(),'probe','probe.write','x','create',NULL,'{}')$q$, '42501');
SELECT pg_temp.expect_state($q$SELECT sync_internal.apply_change()$q$, '42501');
SELECT pg_temp.expect_state($q$SELECT sync_internal.request_hash('probe','probe.write','x','create',NULL,'{}')$q$, '42501');
RESET ROLE;
SET ROLE anon;
SELECT pg_temp.expect_state($q$SELECT * FROM sync_internal.entity_revision$q$, '42501');
RESET ROLE;
SET ROLE service_role;
SELECT pg_temp.expect_state($q$SELECT * FROM sync_internal.account_cursor$q$, '42501');
SELECT pg_temp.expect_state($q$SELECT sync_internal.apply_change()$q$, '42501');
RESET ROLE;

-- 17. Account deletion: after the marker no command starts; the auth cascade removes every SYNC-03A row (T30).
SET ROLE service_role;
SELECT public.account_deletion_begin('00000000-0000-4000-8000-000000002902');
RESET ROLE;
SELECT pg_temp.expect_message($q$SELECT pg_temp.w('00000000-0000-4000-8000-000000002902','eB','10000000-0000-4000-8000-000000000026','n2','create',NULL,'x')$q$, 'sync_account_deleted');
DELETE FROM auth.users WHERE id IN ('00000000-0000-4000-8000-000000002901','00000000-0000-4000-8000-000000002902','00000000-0000-4000-8000-000000002903');
SELECT pg_temp.check_true((SELECT (SELECT count(*) FROM sync_internal.command_receipt) + (SELECT count(*) FROM sync_internal.entity_revision)
  + (SELECT count(*) FROM sync_internal.account_cursor) + (SELECT count(*) FROM sync_internal.change_feed)
  + (SELECT count(*) FROM sync_test_domain.note)) = 0, 'cascade removes every SYNC-03A row');
DROP SCHEMA sync_test_domain CASCADE;
