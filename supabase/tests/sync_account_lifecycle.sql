-- Synthetic rollback-only tests. Works on the Production-shaped AND full Q4 test chains.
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
SELECT pg_temp.check_true((SELECT bool_and(NOT has_function_privilege(r,'sync_internal.mark_deleting()','EXECUTE'))
  FROM unnest(ARRAY['anon','authenticated','service_role']) r),'deletion metadata trigger helper not API callable');
INSERT INTO auth.users(id,email) VALUES
 ('00000000-0000-4000-8000-000000002801','sync-a@test.invalid'),
 ('00000000-0000-4000-8000-000000002802','sync-b@test.invalid'),
 ('00000000-0000-4000-8000-000000002803','sync-missing@test.invalid');
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',1,2)$q$, '42501');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000002801',true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',1,2)$q$, '55000');
RESET ROLE;
INSERT INTO sync_internal.environment(project) VALUES ('test-project');
INSERT INTO sync_internal.account_control(user_id,project,lifecycle) VALUES
 ('00000000-0000-4000-8000-000000002801','test-project','active');
INSERT INTO sync_internal.account_control(user_id,project,data_epoch) VALUES
 ('00000000-0000-4000-8000-000000002802','test-project',9007199254740993);
SET LOCAL ROLE authenticated;
SELECT pg_temp.check_true((SELECT count(*) = 1 FROM sync_internal.account_control), 'RLS only own row');
SELECT pg_temp.check_true((SELECT count(*) = 0 FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002802'), 'A cannot read B');
SELECT pg_temp.check_true(public.sync_account_control('test-project',1,2)->>'dataEpoch' = '0','known zero wire string');
SELECT pg_temp.expect_error($q$UPDATE sync_internal.account_control SET lifecycle='active' WHERE user_id='00000000-0000-4000-8000-000000002802'$q$,'42501');
SELECT pg_temp.expect_error($q$INSERT INTO sync_internal.account_control(user_id,project) VALUES(auth.uid(),'test-project')$q$,'42501');
SELECT pg_temp.expect_error($q$DELETE FROM sync_internal.account_control$q$,'42501');
SELECT pg_temp.expect_error($q$SELECT sync_internal.lock_account(auth.uid(),'test-project',0,1,2)$q$,'42501');
SELECT pg_temp.expect_error($q$SELECT * FROM sync_internal.environment$q$,'42501');
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('another-project',1,2)$q$,'42501');
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',2,2)$q$,'22023');
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',NULL,2)$q$,'22023');
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',1,3)$q$,'22023');
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',1,1)$q$,'22023');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000002802',true);
SELECT pg_temp.check_true(public.sync_account_control('test-project',1,2)->>'dataEpoch'='9007199254740993','bigint never rounded');
SELECT pg_temp.check_true(public.sync_account_control('test-project',1,2)->>'lifecycle'='migration_required','no auto activation');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000002803',true);
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',1,2)$q$,'55000');
RESET ROLE;
SELECT pg_temp.check_true((SELECT count(*)=2 FROM sync_internal.account_control),'read never provisions');
INSERT INTO sync_internal.account_control(user_id,project,control_revision) VALUES ('00000000-0000-4000-8000-000000002803','test-project',999);
SELECT pg_temp.check_true((SELECT control_revision=0 FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002803'),'initial revision supplied only by server');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000002801',true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.check_true(jsonb_typeof(public.sync_account_control('test-project',1,2)->'controlRevision')='string','revision wire is decimal string');
RESET ROLE;
SELECT pg_temp.expect_error($q$UPDATE sync_internal.environment SET project='other'$q$,'42501');
SELECT pg_temp.expect_error($q$UPDATE sync_internal.account_control SET lifecycle='unknown'$q$,'23514');
SELECT pg_temp.expect_error($q$UPDATE sync_internal.account_control SET data_epoch=1 WHERE user_id='00000000-0000-4000-8000-000000002801'$q$,'22023');
SELECT pg_temp.expect_error($q$UPDATE sync_internal.account_control SET lifecycle='resetting' WHERE user_id='00000000-0000-4000-8000-000000002801'$q$,'22023');
SELECT pg_temp.check_true((SELECT control_revision=0 FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801'),'server initial revision');
SELECT pg_temp.expect_error($q$UPDATE sync_internal.account_control SET control_revision=20 WHERE user_id='00000000-0000-4000-8000-000000002801'$q$,'42501');
UPDATE sync_internal.account_control SET lifecycle='active' WHERE user_id='00000000-0000-4000-8000-000000002801';
SELECT pg_temp.check_true((SELECT control_revision=0 FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801'),'no-op preserves revision');
SAVEPOINT revision_abort;
UPDATE sync_internal.account_control SET lifecycle='migration_required' WHERE user_id='00000000-0000-4000-8000-000000002801';
SELECT pg_temp.check_true((SELECT control_revision=1 FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801'),'lifecycle advances revision');
ROLLBACK TO SAVEPOINT revision_abort;
SELECT pg_temp.check_true((SELECT control_revision=0 AND lifecycle='active' FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801'),'revision and state rollback together');
SELECT sync_internal.lock_account('00000000-0000-4000-8000-000000002801','test-project',0,1,2);
UPDATE sync_internal.account_control SET lifecycle='resetting',data_epoch=1 WHERE user_id='00000000-0000-4000-8000-000000002801';
SELECT pg_temp.expect_error($q$SELECT sync_internal.lock_account('00000000-0000-4000-8000-000000002801','test-project',0,1,2)$q$,'42501');
SELECT pg_temp.expect_error($q$SELECT sync_internal.lock_account('00000000-0000-4000-8000-000000002801','test-project',1,1,2)$q$,'42501');
UPDATE sync_internal.account_control SET lifecycle='active' WHERE user_id='00000000-0000-4000-8000-000000002801';
SELECT pg_temp.check_true((SELECT control_revision=2 AND data_epoch=1 FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801'),'reset completion advances revision, not epoch');
SELECT sync_internal.lock_account('00000000-0000-4000-8000-000000002801','test-project',1,1,2);
SELECT pg_temp.expect_error($q$UPDATE sync_internal.account_control SET data_epoch=0 WHERE user_id='00000000-0000-4000-8000-000000002801'$q$,'22023');
-- All non-active states block a future domain write even with the current epoch.
DO $$ DECLARE state text; BEGIN
  FOREACH state IN ARRAY ARRAY['migration_required','clean_start_required'] LOOP
    UPDATE sync_internal.account_control SET lifecycle=state WHERE user_id='00000000-0000-4000-8000-000000002801';
    PERFORM pg_temp.expect_error($q$SELECT sync_internal.lock_account('00000000-0000-4000-8000-000000002801','test-project',1,1,2)$q$,'42501');
  END LOOP;
END $$;
UPDATE sync_internal.account_control SET lifecycle='active' WHERE user_id='00000000-0000-4000-8000-000000002801';
UPDATE sync_internal.account_control SET lifecycle='deleted' WHERE user_id='00000000-0000-4000-8000-000000002802';
SELECT pg_temp.expect_error($q$UPDATE sync_internal.account_control SET lifecycle='active' WHERE user_id='00000000-0000-4000-8000-000000002802'$q$,'42501');
SET LOCAL ROLE anon;
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',1,2)$q$,'42501');
RESET ROLE;
SELECT control_revision AS revision_before_deletion INTO TEMP revision_before_deletion FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801';
SET LOCAL ROLE service_role;
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',1,2)$q$,'42501');
SELECT public.account_deletion_begin('00000000-0000-4000-8000-000000002801');
SELECT public.account_deletion_begin('00000000-0000-4000-8000-000000002801');
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000002801',true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.check_true(public.sync_account_control('test-project',1,2)->>'lifecycle'='deleted','existing deletion closes control');
RESET ROLE;
SELECT pg_temp.check_true((SELECT control_revision=(SELECT revision_before_deletion+1 FROM revision_before_deletion) FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801'),'deletion revision exactly once including retry');
RESET ROLE;
SELECT pg_temp.expect_error($q$SELECT sync_internal.lock_account('00000000-0000-4000-8000-000000002801','test-project',1,1,2)$q$,'42501');
SELECT pg_temp.expect_error($q$UPDATE sync_internal.account_control SET lifecycle='active' WHERE user_id='00000000-0000-4000-8000-000000002801'$q$,'42501');
DELETE FROM auth.users WHERE id='00000000-0000-4000-8000-000000002801';
SELECT pg_temp.check_true((SELECT count(*)=0 FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801'),'deletion cascade');
SELECT pg_temp.check_true((SELECT count(*)=1 FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002802'),'B preserved');
SELECT pg_temp.check_true((SELECT count(*)=0 FROM public.account_deletion_coverage()),'new table deletion coverage');
ROLLBACK;
