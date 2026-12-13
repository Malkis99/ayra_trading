-- Synthetic rollback-only tests. Works on the Production-shaped AND full Q4 test chains.
-- Sequences are not rolled back: assertions compare order and equality, never absolute counter values.
BEGIN;
CREATE FUNCTION pg_temp.check_true(v boolean, message text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN
  IF v IS DISTINCT FROM true THEN RAISE EXCEPTION 'ASSERT: %', message; END IF;
END $$;
CREATE FUNCTION pg_temp.expect_error(statement text, expected text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE actual text;
BEGIN
  BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN actual := SQLSTATE; END;
  IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'expected %, got % for %',expected,actual,statement; END IF;
END $$;
CREATE FUNCTION pg_temp.expect_message(statement text, expected text) RETURNS void LANGUAGE plpgsql AS $$
DECLARE actual text;
BEGIN
  BEGIN EXECUTE statement; EXCEPTION WHEN OTHERS THEN actual := SQLERRM; END;
  IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'expected "%", got "%" for %',expected,actual,statement; END IF;
END $$;
CREATE TEMP TABLE seen(k text PRIMARY KEY, v bigint NOT NULL);

-- Objects and privileges.
SELECT pg_temp.check_true((SELECT bool_and(NOT has_function_privilege(r,f,'EXECUTE'))
  FROM unnest(ARRAY['anon','authenticated','service_role']) r,
       unnest(ARRAY['sync_internal.control_invariants()','sync_internal.control_delete_guard()','sync_internal.refuse_truncate()',
                    'sync_internal.lock_account(uuid,text,bigint,integer,integer)','sync_internal.require_read_committed()']) f),'internal helpers not API callable');
SELECT pg_temp.check_true((SELECT bool_and(NOT has_function_privilege(r,'public.sync_account_control(text,integer,integer)','EXECUTE'))
  FROM unnest(ARRAY['anon','service_role']) r),'read RPC only for authenticated');
SELECT pg_temp.check_true((SELECT bool_and(NOT has_sequence_privilege(r,s,'USAGE') AND NOT has_sequence_privilege(r,s,'UPDATE'))
  FROM unnest(ARRAY['anon','authenticated','service_role']) r,
       unnest(ARRAY['sync_internal.data_epoch_seq','sync_internal.control_revision_seq']) s),'counters not reachable from the API');
SELECT pg_temp.check_true(to_regprocedure('sync_internal.mark_deleting()') IS NULL
  AND NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.account_deletions'::regclass AND tgname LIKE 'sync%'),
  'Account Deletion tables carry no sync trigger: deleted is derived from the marker');

INSERT INTO auth.users(id,email) VALUES
 ('00000000-0000-4000-8000-000000002801','sync-a@test.invalid'),
 ('00000000-0000-4000-8000-000000002802','sync-b@test.invalid'),
 ('00000000-0000-4000-8000-000000002803','sync-c@test.invalid');
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',1,2)$q$, '42501');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000002801',true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_message($q$SELECT public.sync_account_control('test-project',1,2)$q$, 'sync_environment_unconfigured');
RESET ROLE;
INSERT INTO sync_internal.environment(project) VALUES ('test-project');

-- Provisioning: counters come only from the server.
INSERT INTO sync_internal.account_control(user_id,project,lifecycle) VALUES ('00000000-0000-4000-8000-000000002801','test-project','active');
SELECT pg_temp.expect_message($q$INSERT INTO sync_internal.account_control(user_id,project,data_epoch) VALUES ('00000000-0000-4000-8000-000000002802','test-project',5)$q$,'sync_epoch_server_only');
SELECT pg_temp.expect_message($q$INSERT INTO sync_internal.account_control(user_id,project,control_revision) VALUES ('00000000-0000-4000-8000-000000002802','test-project',999)$q$,'sync_control_revision_server_only');
SELECT pg_temp.expect_message($q$INSERT INTO sync_internal.account_control(user_id,project,lifecycle) VALUES ('00000000-0000-4000-8000-000000002802','test-project','deleted')$q$,'sync_deleted_requires_account_deletion');
INSERT INTO sync_internal.account_control(user_id,project) VALUES ('00000000-0000-4000-8000-000000002802','test-project');
SELECT pg_temp.check_true((SELECT b.data_epoch > a.data_epoch AND b.control_revision > a.control_revision
  AND a.control_revision % 2 = 0 AND b.control_revision % 2 = 0 AND a.data_epoch >= 1
  FROM sync_internal.account_control a, sync_internal.account_control b
  WHERE a.user_id='00000000-0000-4000-8000-000000002801' AND b.user_id='00000000-0000-4000-8000-000000002802'),
  'global increasing counters; issued revisions are even');

SET LOCAL ROLE authenticated;
SELECT pg_temp.check_true((SELECT count(*) = 1 FROM sync_internal.account_control), 'RLS only own row');
SELECT pg_temp.check_true((SELECT count(*) = 0 FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002802'), 'A cannot read B');
SELECT pg_temp.check_true(public.sync_account_control('test-project',1,2)->>'dataEpoch' = (SELECT data_epoch::text FROM sync_internal.account_control),'epoch wire string');
SELECT pg_temp.check_true(public.sync_account_control('test-project',1,2)->>'controlRevision' = (SELECT control_revision::text FROM sync_internal.account_control),'revision wire string');
SELECT pg_temp.check_true(jsonb_typeof(public.sync_account_control('test-project',1,2)->'controlRevision')='string','revision wire is decimal string');
SELECT pg_temp.expect_error($q$UPDATE sync_internal.account_control SET lifecycle='active' WHERE user_id='00000000-0000-4000-8000-000000002802'$q$,'42501');
SELECT pg_temp.expect_error($q$INSERT INTO sync_internal.account_control(user_id,project) VALUES(auth.uid(),'test-project')$q$,'42501');
SELECT pg_temp.expect_error($q$DELETE FROM sync_internal.account_control$q$,'42501');
SELECT pg_temp.expect_error($q$TRUNCATE sync_internal.account_control$q$,'42501');
SELECT pg_temp.expect_error($q$SELECT nextval('sync_internal.data_epoch_seq')$q$,'42501');
SELECT pg_temp.expect_error($q$SELECT setval('sync_internal.control_revision_seq',1)$q$,'42501');
SELECT pg_temp.expect_error($q$SELECT sync_internal.lock_account(auth.uid(),'test-project',0,1,2)$q$,'42501');
SELECT pg_temp.expect_error($q$SELECT * FROM sync_internal.environment$q$,'42501');
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('another-project',1,2)$q$,'42501');
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',2,2)$q$,'22023');
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',NULL,2)$q$,'22023');
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',1,3)$q$,'22023');
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',1,1)$q$,'22023');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000002802',true);
SELECT pg_temp.check_true(public.sync_account_control('test-project',1,2)->>'lifecycle'='migration_required','no auto activation');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000002803',true);
SELECT pg_temp.expect_message($q$SELECT public.sync_account_control('test-project',1,2)$q$,'sync_control_missing');
RESET ROLE;
SELECT pg_temp.check_true((SELECT count(*)=2 FROM sync_internal.account_control),'read never provisions');

-- bigint exactness above 2^53: move the counter forward (never backwards) and provision C.
SELECT setval('sync_internal.data_epoch_seq', GREATEST((SELECT last_value FROM sync_internal.data_epoch_seq), 9007199254740992));
INSERT INTO sync_internal.account_control(user_id,project) VALUES ('00000000-0000-4000-8000-000000002803','test-project');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000002803',true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.check_true((SELECT data_epoch > 9007199254740992 AND public.sync_account_control('test-project',1,2)->>'dataEpoch' = data_epoch::text
  FROM sync_internal.account_control),'bigint never rounded');
RESET ROLE;

-- Updates: identity and counters are server-owned; revision advances only with lifecycle/epoch.
INSERT INTO seen SELECT 'e0', data_epoch FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801';
INSERT INTO seen SELECT 'r0', control_revision FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801';
SELECT pg_temp.expect_error($q$UPDATE sync_internal.account_control SET lifecycle='unknown'$q$,'23514');
SELECT pg_temp.expect_message($q$UPDATE sync_internal.account_control SET data_epoch=data_epoch+1 WHERE user_id='00000000-0000-4000-8000-000000002801'$q$,'sync_epoch_server_only');
SELECT pg_temp.expect_message($q$UPDATE sync_internal.account_control SET lifecycle='resetting',data_epoch=data_epoch+1 WHERE user_id='00000000-0000-4000-8000-000000002801'$q$,'sync_epoch_server_only');
SELECT pg_temp.expect_message($q$UPDATE sync_internal.account_control SET control_revision=control_revision+100 WHERE user_id='00000000-0000-4000-8000-000000002801'$q$,'sync_control_revision_server_only');
SELECT pg_temp.expect_message($q$UPDATE sync_internal.account_control SET schema_version=3 WHERE user_id='00000000-0000-4000-8000-000000002801'$q$,'sync_control_identity_immutable');
SELECT pg_temp.expect_message($q$UPDATE sync_internal.environment SET project='other'$q$,'sync_environment_immutable');
UPDATE sync_internal.account_control SET lifecycle='active' WHERE user_id='00000000-0000-4000-8000-000000002801';
SELECT pg_temp.check_true((SELECT control_revision=(SELECT v FROM seen WHERE k='r0') FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801'),'no-op preserves revision');
SAVEPOINT revision_abort;
UPDATE sync_internal.account_control SET lifecycle='migration_required' WHERE user_id='00000000-0000-4000-8000-000000002801';
SELECT pg_temp.check_true((SELECT control_revision>(SELECT v FROM seen WHERE k='r0') AND data_epoch=(SELECT v FROM seen WHERE k='e0') FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801'),'lifecycle advances revision, not epoch');
ROLLBACK TO SAVEPOINT revision_abort;
SELECT pg_temp.check_true((SELECT control_revision=(SELECT v FROM seen WHERE k='r0') AND lifecycle='active' FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801'),'revision and state rollback together');

-- Reset: the server draws a new epoch above every epoch ever issued (also above C's).
SELECT sync_internal.lock_account('00000000-0000-4000-8000-000000002801','test-project',(SELECT v FROM seen WHERE k='e0'),1,2);
UPDATE sync_internal.account_control SET lifecycle='resetting' WHERE user_id='00000000-0000-4000-8000-000000002801';
INSERT INTO seen SELECT 'e1', data_epoch FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801';
INSERT INTO seen SELECT 'r1', control_revision FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801';
SELECT pg_temp.check_true((SELECT v FROM seen WHERE k='e1') > (SELECT max(data_epoch) FROM sync_internal.account_control WHERE user_id<>'00000000-0000-4000-8000-000000002801')
  AND (SELECT v FROM seen WHERE k='r1') > (SELECT v FROM seen WHERE k='r0'),'reset epoch above every issued epoch, revision advances');
SELECT pg_temp.expect_message($q$SELECT sync_internal.lock_account('00000000-0000-4000-8000-000000002801','test-project',(SELECT v FROM pg_temp.seen WHERE k='e0'),1,2)$q$,'sync_epoch_mismatch');
SELECT pg_temp.expect_message($q$SELECT sync_internal.lock_account('00000000-0000-4000-8000-000000002801','test-project',(SELECT v FROM pg_temp.seen WHERE k='e1'),1,2)$q$,'sync_lifecycle_blocked');
UPDATE sync_internal.account_control SET lifecycle='active' WHERE user_id='00000000-0000-4000-8000-000000002801';
SELECT pg_temp.check_true((SELECT control_revision>(SELECT v FROM seen WHERE k='r1') AND data_epoch=(SELECT v FROM seen WHERE k='e1') FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801'),'reset completion advances revision, not epoch');
SELECT sync_internal.lock_account('00000000-0000-4000-8000-000000002801','test-project',(SELECT v FROM seen WHERE k='e1'),1,2);
-- All non-active states block a future domain write even with the current epoch.
DO $$ DECLARE state text; BEGIN
  FOREACH state IN ARRAY ARRAY['migration_required','clean_start_required'] LOOP
    UPDATE sync_internal.account_control SET lifecycle=state WHERE user_id='00000000-0000-4000-8000-000000002801';
    PERFORM pg_temp.expect_message($q$SELECT sync_internal.lock_account('00000000-0000-4000-8000-000000002801','test-project',(SELECT v FROM pg_temp.seen WHERE k='e1'),1,2)$q$,'sync_lifecycle_blocked');
  END LOOP;
END $$;
UPDATE sync_internal.account_control SET lifecycle='active' WHERE user_id='00000000-0000-4000-8000-000000002801';

-- FIX-02: a live account never becomes deleted outside Account Deletion.
SELECT pg_temp.expect_message($q$UPDATE sync_internal.account_control SET lifecycle='deleted' WHERE user_id='00000000-0000-4000-8000-000000002801'$q$,'sync_deleted_requires_account_deletion');
SELECT pg_temp.check_true((SELECT lifecycle='active' FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801'),'live account unchanged');

-- FIX-01: no DELETE of a live user's row, no TRUNCATE (also not through CASCADE).
SELECT pg_temp.expect_message($q$DELETE FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801'$q$,'sync_control_delete_forbidden');
SELECT pg_temp.expect_message($q$TRUNCATE sync_internal.account_control$q$,'sync_truncate_forbidden');
SELECT pg_temp.expect_message($q$TRUNCATE sync_internal.environment CASCADE$q$,'sync_truncate_forbidden');
SELECT pg_temp.expect_message($q$DELETE FROM sync_internal.environment$q$,'sync_environment_immutable');
SELECT pg_temp.check_true((SELECT count(*)=3 FROM sync_internal.account_control),'no control row removed');

SET LOCAL ROLE anon;
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',1,2)$q$,'42501');
RESET ROLE;

-- Existing Account Deletion: the marker alone makes the account deleted, atomically and idempotently.
INSERT INTO seen SELECT 'ed', data_epoch FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801';
INSERT INTO seen SELECT 'rd', control_revision FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801';
SET LOCAL ROLE service_role;
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',1,2)$q$,'42501');
SELECT public.account_deletion_begin('00000000-0000-4000-8000-000000002801');
SELECT public.account_deletion_begin('00000000-0000-4000-8000-000000002801');
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000002801',true);
SELECT set_config('sync_test.expected', jsonb_build_object('lifecycle','deleted',
  'controlRevision',((SELECT v FROM seen WHERE k='rd')+1)::text,'dataEpoch',(SELECT v FROM seen WHERE k='ed')::text)::text, true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.check_true(public.sync_account_control('test-project',1,2) @> current_setting('sync_test.expected')::jsonb,'deleted at revision + 1, epoch kept');
RESET ROLE;
SELECT pg_temp.check_true((SELECT lifecycle='active' AND control_revision=(SELECT v FROM seen WHERE k='rd') AND data_epoch=(SELECT v FROM seen WHERE k='ed')
  FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801'),'stored row frozen; retry changes nothing');
SELECT pg_temp.check_true(((SELECT v FROM seen WHERE k='rd') + 1) % 2 = 1,'derived deleted revision is never an issued revision');
SELECT pg_temp.expect_message($q$UPDATE sync_internal.account_control SET lifecycle='migration_required' WHERE user_id='00000000-0000-4000-8000-000000002801'$q$,'account_deletion_in_progress');
SELECT pg_temp.expect_message($q$SELECT sync_internal.lock_account('00000000-0000-4000-8000-000000002801','test-project',(SELECT v FROM pg_temp.seen WHERE k='ed'),1,2)$q$,'sync_account_deleted');
SELECT pg_temp.expect_message($q$DELETE FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801'$q$,'sync_control_delete_forbidden');
DELETE FROM auth.users WHERE id='00000000-0000-4000-8000-000000002801';
SELECT pg_temp.check_true((SELECT count(*)=0 FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801'),'deletion cascade');
SELECT pg_temp.check_true((SELECT count(*)=2 FROM sync_internal.account_control),'B and C preserved');

-- Re-created auth user with the same UUID: old counters never become current again.
INSERT INTO auth.users(id,email) VALUES ('00000000-0000-4000-8000-000000002801','sync-a2@test.invalid');
INSERT INTO sync_internal.account_control(user_id,project,lifecycle) VALUES ('00000000-0000-4000-8000-000000002801','test-project','active');
SELECT pg_temp.check_true((SELECT data_epoch > (SELECT v FROM seen WHERE k='ed') AND control_revision > (SELECT v FROM seen WHERE k='rd') + 1
  FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801'),'re-created control starts above every old counter');
SELECT pg_temp.expect_message($q$SELECT sync_internal.lock_account('00000000-0000-4000-8000-000000002801','test-project',(SELECT v FROM pg_temp.seen WHERE k='ed'),1,2)$q$,'sync_epoch_mismatch');
SELECT pg_temp.check_true((SELECT count(*)=0 FROM public.account_deletion_coverage()),'new table deletion coverage');
ROLLBACK;
