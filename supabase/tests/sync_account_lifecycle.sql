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
INSERT INTO auth.users(id,email) VALUES
 ('00000000-0000-4000-8000-000000002801','sync-a@test.invalid'),
 ('00000000-0000-4000-8000-000000002802','sync-b@test.invalid'),
 ('00000000-0000-4000-8000-000000002803','sync-missing@test.invalid');
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',1,1)$q$, '42501');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000002801',true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',1,1)$q$, '55000');
RESET ROLE;
INSERT INTO sync_internal.environment(project) VALUES ('test-project');
INSERT INTO sync_internal.account_control(user_id,project,lifecycle) VALUES
 ('00000000-0000-4000-8000-000000002801','test-project','active');
INSERT INTO sync_internal.account_control(user_id,project,data_epoch) VALUES
 ('00000000-0000-4000-8000-000000002802','test-project',9007199254740993);
SET LOCAL ROLE authenticated;
SELECT pg_temp.check_true((SELECT count(*) = 1 FROM sync_internal.account_control), 'RLS only own row');
SELECT pg_temp.check_true((SELECT count(*) = 0 FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002802'), 'A cannot read B');
SELECT pg_temp.check_true(public.sync_account_control('test-project',1,1)->>'dataEpoch' = '0','known zero wire string');
SELECT pg_temp.expect_error($q$UPDATE sync_internal.account_control SET lifecycle='active' WHERE user_id='00000000-0000-4000-8000-000000002802'$q$,'42501');
SELECT pg_temp.expect_error($q$INSERT INTO sync_internal.account_control(user_id,project) VALUES(auth.uid(),'test-project')$q$,'42501');
SELECT pg_temp.expect_error($q$DELETE FROM sync_internal.account_control$q$,'42501');
SELECT pg_temp.expect_error($q$SELECT sync_internal.lock_account(auth.uid(),'test-project',0,1,1)$q$,'42501');
SELECT pg_temp.expect_error($q$SELECT * FROM sync_internal.environment$q$,'42501');
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('another-project',1,1)$q$,'42501');
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',2,1)$q$,'22023');
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',NULL,1)$q$,'22023');
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',1,2)$q$,'22023');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000002802',true);
SELECT pg_temp.check_true(public.sync_account_control('test-project',1,1)->>'dataEpoch'='9007199254740993','bigint never rounded');
SELECT pg_temp.check_true(public.sync_account_control('test-project',1,1)->>'lifecycle'='migration_required','no auto activation');
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000002803',true);
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',1,1)$q$,'55000');
RESET ROLE;
SELECT pg_temp.check_true((SELECT count(*)=2 FROM sync_internal.account_control),'read never provisions');
SELECT pg_temp.expect_error($q$UPDATE sync_internal.environment SET project='other'$q$,'42501');
SELECT pg_temp.expect_error($q$UPDATE sync_internal.account_control SET lifecycle='unknown'$q$,'23514');
SELECT pg_temp.expect_error($q$UPDATE sync_internal.account_control SET data_epoch=1 WHERE user_id='00000000-0000-4000-8000-000000002801'$q$,'22023');
SELECT pg_temp.expect_error($q$UPDATE sync_internal.account_control SET lifecycle='resetting' WHERE user_id='00000000-0000-4000-8000-000000002801'$q$,'22023');
SELECT sync_internal.lock_account('00000000-0000-4000-8000-000000002801','test-project',0,1,1);
UPDATE sync_internal.account_control SET lifecycle='resetting',data_epoch=1 WHERE user_id='00000000-0000-4000-8000-000000002801';
SELECT pg_temp.expect_error($q$SELECT sync_internal.lock_account('00000000-0000-4000-8000-000000002801','test-project',0,1,1)$q$,'42501');
SELECT pg_temp.expect_error($q$SELECT sync_internal.lock_account('00000000-0000-4000-8000-000000002801','test-project',1,1,1)$q$,'42501');
UPDATE sync_internal.account_control SET lifecycle='active' WHERE user_id='00000000-0000-4000-8000-000000002801';
SELECT sync_internal.lock_account('00000000-0000-4000-8000-000000002801','test-project',1,1,1);
SELECT pg_temp.expect_error($q$UPDATE sync_internal.account_control SET data_epoch=0 WHERE user_id='00000000-0000-4000-8000-000000002801'$q$,'22023');
-- All non-active states block a future domain write even with the current epoch.
DO $$ DECLARE state text; BEGIN
  FOREACH state IN ARRAY ARRAY['migration_required','clean_start_required'] LOOP
    UPDATE sync_internal.account_control SET lifecycle=state WHERE user_id='00000000-0000-4000-8000-000000002801';
    PERFORM pg_temp.expect_error($q$SELECT sync_internal.lock_account('00000000-0000-4000-8000-000000002801','test-project',1,1,1)$q$,'42501');
  END LOOP;
END $$;
UPDATE sync_internal.account_control SET lifecycle='active' WHERE user_id='00000000-0000-4000-8000-000000002801';
UPDATE sync_internal.account_control SET lifecycle='deleted' WHERE user_id='00000000-0000-4000-8000-000000002802';
SELECT pg_temp.expect_error($q$UPDATE sync_internal.account_control SET lifecycle='active' WHERE user_id='00000000-0000-4000-8000-000000002802'$q$,'42501');
SET LOCAL ROLE anon;
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',1,1)$q$,'42501');
RESET ROLE;
SET LOCAL ROLE service_role;
SELECT pg_temp.expect_error($q$SELECT public.sync_account_control('test-project',1,1)$q$,'42501');
SELECT public.account_deletion_begin('00000000-0000-4000-8000-000000002801');
RESET ROLE;
SELECT set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000002801',true);
SET LOCAL ROLE authenticated;
SELECT pg_temp.check_true(public.sync_account_control('test-project',1,1)->>'lifecycle'='deleted','existing deletion closes control');
RESET ROLE;
SELECT pg_temp.expect_error($q$SELECT sync_internal.lock_account('00000000-0000-4000-8000-000000002801','test-project',1,1,1)$q$,'42501');
SELECT pg_temp.expect_error($q$UPDATE sync_internal.account_control SET lifecycle='active' WHERE user_id='00000000-0000-4000-8000-000000002801'$q$,'42501');
DELETE FROM auth.users WHERE id='00000000-0000-4000-8000-000000002801';
SELECT pg_temp.check_true((SELECT count(*)=0 FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002801'),'deletion cascade');
SELECT pg_temp.check_true((SELECT count(*)=1 FROM sync_internal.account_control WHERE user_id='00000000-0000-4000-8000-000000002802'),'B preserved');
SELECT pg_temp.check_true((SELECT count(*)=0 FROM public.account_deletion_coverage()),'new table deletion coverage');
ROLLBACK;
