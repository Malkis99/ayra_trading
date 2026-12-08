-- AYRA Trading — tests for 0026 (Identity F1: the age group changes only through set_age_group). Run on a TEST database
-- (scripts/test-migrations.mjs); everything is rolled back. Synthetic users only. Every failed check raises.
--   A — an adult: first choice, the 24 hours, into 16-17 and the way back.
--   M — starts in 16-17 and tries to leave at once.
--   L — the 24 hours count only from audit rows: ordinary profile edits never block; a privileged direct write is audited.
--   (Groups set before 0026 get their frozen anchor from the migration itself: scripts/test-migrations.mjs, section Y.)
--   O — another person: never touched by A's calls.
-- The concurrent case (two calls at the same moment) is in scripts/test-age-group-concurrency.sh (real PostgreSQL).
BEGIN;

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-0000000f1a0a', 'f1-a@example.com'),
  ('00000000-0000-0000-0000-0000000f1a0b', 'f1-m@example.com'),
  ('00000000-0000-0000-0000-0000000f1a0c', 'f1-l@example.com'),
  ('00000000-0000-0000-0000-0000000f1a0d', 'f1-o@example.com');

CREATE OR REPLACE FUNCTION pg_temp.err(p_sql TEXT) RETURNS TEXT AS $$
BEGIN
  EXECUTE p_sql;
  RETURN 'ok';
EXCEPTION WHEN OTHERS THEN
  RETURN SQLERRM;
END $$ LANGUAGE plpgsql;
GRANT EXECUTE ON FUNCTION pg_temp.err(TEXT) TO PUBLIC;
-- the audit rows of a person, and moving their time back (the 24 hours pass)
CREATE OR REPLACE FUNCTION pg_temp.audits(p_user UUID) RETURNS BIGINT AS $$
  SELECT count(*) FROM public.audit_log WHERE user_id = p_user AND event = 'age_group_changed' $$ LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.age_back(p_user UUID) RETURNS VOID AS $$
  UPDATE public.audit_log SET created_at = created_at - INTERVAL '25 hours' WHERE user_id = p_user AND event = 'age_group_changed' $$
  LANGUAGE sql;
CREATE OR REPLACE FUNCTION pg_temp.group_of(p_user UUID) RETURNS TEXT AS $$
  SELECT coalesce(age_group, '<null>') || '/' || minor_mode::text FROM public.profiles WHERE id = p_user $$ LANGUAGE sql;

--------------------------------------------------------------------------------
-- R. Rights: no direct write of age_group; the other profile columns as before; the function for signed-in people only
--------------------------------------------------------------------------------
DO $$
BEGIN
  IF has_column_privilege('authenticated', 'public.profiles', 'age_group', 'UPDATE')
     OR has_column_privilege('anon', 'public.profiles', 'age_group', 'UPDATE') THEN
    RAISE EXCEPTION 'R1: no API role may UPDATE profiles.age_group';
  END IF;
  IF NOT (has_column_privilege('authenticated', 'public.profiles', 'nickname', 'UPDATE')
          AND has_column_privilege('authenticated', 'public.profiles', 'locale', 'UPDATE')
          AND has_column_privilege('authenticated', 'public.profiles', 'timezone', 'UPDATE')
          AND has_column_privilege('authenticated', 'public.profiles', 'consent_at', 'UPDATE')
          AND has_column_privilege('authenticated', 'public.profiles', 'consent_version', 'UPDATE')
          AND has_column_privilege('authenticated', 'public.profiles', 'age_group', 'SELECT')) THEN
    RAISE EXCEPTION 'R2: the other profile columns keep their rights (and age_group stays readable)';
  END IF;
  IF has_function_privilege('anon', 'public.set_age_group(text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.set_age_group(text)', 'EXECUTE') THEN
    RAISE EXCEPTION 'R3: set_age_group is for signed-in people only';
  END IF;
END $$;
SET LOCAL ROLE anon;
DO $$
BEGIN
  IF pg_temp.err($q$SELECT public.set_age_group('18-24')$q$) NOT LIKE '%permission denied%' THEN
    RAISE EXCEPTION 'R4: anon cannot call set_age_group';
  END IF;
END $$;
RESET ROLE;

--------------------------------------------------------------------------------
-- V. Validation: signed out, wrong value
--------------------------------------------------------------------------------
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '', true);
  IF pg_temp.err($q$SELECT public.set_age_group('18-24')$q$) <> 'age_group_not_authenticated' THEN
    RAISE EXCEPTION 'V1: without a signed-in person the function refuses';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000f1a0a', true);
  IF pg_temp.err($q$SELECT public.set_age_group('12-15')$q$) <> 'age_group_invalid'
     OR pg_temp.err($q$SELECT public.set_age_group(NULL)$q$) <> 'age_group_invalid' THEN
    RAISE EXCEPTION 'V2: only the four groups are accepted';
  END IF;
END $$;
RESET ROLE;

--------------------------------------------------------------------------------
-- A. Adult: first choice at once; same value is nothing; 24 hours between changes; into 16-17 at once, out of it not
--------------------------------------------------------------------------------
DO $$
DECLARE
  c_a CONSTANT UUID := '00000000-0000-0000-0000-0000000f1a0a';
  v_meta JSONB;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', c_a::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.set_age_group('25-34');
  RESET ROLE;
  IF pg_temp.group_of(c_a) <> '25-34/false' OR pg_temp.audits(c_a) <> 1 THEN
    RAISE EXCEPTION 'A1: the first choice is at once (got %, % audit rows)', pg_temp.group_of(c_a), pg_temp.audits(c_a);
  END IF;
  SELECT meta INTO v_meta FROM public.audit_log WHERE user_id = c_a AND event = 'age_group_changed';
  IF v_meta <> '{"old_age_group": null, "new_age_group": "25-34", "source": "set_age_group"}'::jsonb THEN
    RAISE EXCEPTION 'A1b: the audit row names the old and the new group: %', v_meta;
  END IF;

  SET LOCAL ROLE authenticated;
  PERFORM public.set_age_group('25-34');
  RESET ROLE;
  IF pg_temp.audits(c_a) <> 1 THEN RAISE EXCEPTION 'A2: the same value changes nothing and writes no audit row'; END IF;

  SET LOCAL ROLE authenticated;
  IF pg_temp.err($q$SELECT public.set_age_group('18-24')$q$) <> 'age_group_cooldown' THEN
    RAISE EXCEPTION 'A3: a second change within 24 hours is refused';
  END IF;
  RESET ROLE;
  IF pg_temp.group_of(c_a) <> '25-34/false' OR pg_temp.audits(c_a) <> 1 THEN RAISE EXCEPTION 'A3b: a refused change leaves no trace'; END IF;

  PERFORM pg_temp.age_back(c_a);
  SET LOCAL ROLE authenticated;
  PERFORM public.set_age_group('18-24');
  RESET ROLE;
  IF pg_temp.group_of(c_a) <> '18-24/false' OR pg_temp.audits(c_a) <> 2 THEN
    RAISE EXCEPTION 'A4: after 24 hours the change goes through (got %)', pg_temp.group_of(c_a);
  END IF;

  -- into 16-17: at once, even right after a change
  SET LOCAL ROLE authenticated;
  PERFORM public.set_age_group('16-17');
  RESET ROLE;
  IF pg_temp.group_of(c_a) <> '16-17/true' OR pg_temp.audits(c_a) <> 3 THEN
    RAISE EXCEPTION 'A5: the move into 16-17 is at once and switches minor_mode on (got %)', pg_temp.group_of(c_a);
  END IF;
  -- (all rows of this test share the transaction time, so the row is found by its content, not by its time)
  IF NOT EXISTS (SELECT 1 FROM public.audit_log WHERE user_id = c_a AND event = 'age_group_changed'
                 AND meta = '{"old_age_group": "18-24", "new_age_group": "16-17", "source": "set_age_group"}'::jsonb) THEN
    RAISE EXCEPTION 'A5b: the move into 16-17 is audited with the old and the new group';
  END IF;

  SET LOCAL ROLE authenticated;
  IF pg_temp.err($q$SELECT public.set_age_group('18-24')$q$) <> 'age_group_cooldown' THEN
    RAISE EXCEPTION 'A6: leaving 16-17 at once is refused';
  END IF;
  RESET ROLE;
  IF pg_temp.group_of(c_a) <> '16-17/true' THEN RAISE EXCEPTION 'A6b: still in 16-17'; END IF;
END $$;

--------------------------------------------------------------------------------
-- M. Starts in 16-17: the first choice is at once; leaving needs 24 hours, then minor_mode goes off
--------------------------------------------------------------------------------
DO $$
DECLARE
  c_m CONSTANT UUID := '00000000-0000-0000-0000-0000000f1a0b';
BEGIN
  PERFORM set_config('request.jwt.claim.sub', c_m::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.set_age_group('16-17');
  IF pg_temp.err($q$SELECT public.set_age_group('35+')$q$) <> 'age_group_cooldown' THEN
    RAISE EXCEPTION 'M1: leaving 16-17 right after the first choice is refused';
  END IF;
  RESET ROLE;
  IF pg_temp.group_of(c_m) <> '16-17/true' THEN RAISE EXCEPTION 'M1b: still 16-17 (got %)', pg_temp.group_of(c_m); END IF;
  PERFORM pg_temp.age_back(c_m);
  SET LOCAL ROLE authenticated;
  PERFORM public.set_age_group('35+');
  RESET ROLE;
  IF pg_temp.group_of(c_m) <> '35+/false' OR pg_temp.audits(c_m) <> 2 THEN
    RAISE EXCEPTION 'M2: after 24 hours the person leaves 16-17 and minor_mode goes off (got %)', pg_temp.group_of(c_m);
  END IF;
END $$;

--------------------------------------------------------------------------------
-- D. Direct writes are refused; the other profile fields are edited as before; another person is never touched
--------------------------------------------------------------------------------
DO $$
DECLARE
  c_a CONSTANT UUID := '00000000-0000-0000-0000-0000000f1a0a';
  c_o CONSTANT UUID := '00000000-0000-0000-0000-0000000f1a0d';
BEGIN
  PERFORM set_config('request.jwt.claim.sub', c_a::text, true);
  SET LOCAL ROLE authenticated;
  IF pg_temp.err(format($q$UPDATE public.profiles SET age_group = '35+' WHERE id = '%s'$q$, c_a)) NOT LIKE '%permission denied%' THEN
    RAISE EXCEPTION 'D1: a direct UPDATE of age_group is refused';
  END IF;
  IF pg_temp.err(format($q$UPDATE public.profiles SET locale = 'en', age_group = '35+' WHERE id = '%s'$q$, c_a)) NOT LIKE '%permission denied%' THEN
    RAISE EXCEPTION 'D2: an UPDATE mixing age_group with other columns is refused whole';
  END IF;
  -- the ordinary profile edits of the app (nickname, language, time zone, consent)
  UPDATE public.profiles SET nickname = 'F1_Adult' WHERE id = c_a;
  UPDATE public.profiles SET locale = 'en', timezone = 'Europe/Berlin' WHERE id = c_a;
  UPDATE public.profiles SET consent_at = now(), consent_version = '1.0-draft' WHERE id = c_a;
  RESET ROLE;
  IF (SELECT nickname || '/' || locale || '/' || timezone || '/' || consent_version || '/' || age_group FROM public.profiles WHERE id = c_a)
     <> 'F1_Adult/en/Europe/Berlin/1.0-draft/16-17' THEN
    RAISE EXCEPTION 'D3: the ordinary profile edits still work and age_group did not move';
  END IF;
  IF pg_temp.group_of(c_o) <> '<null>/false' OR pg_temp.audits(c_o) <> 0 THEN
    RAISE EXCEPTION 'D4: another person is never touched';
  END IF;

  -- defence in depth: a later mistaken grant still does not let a direct write move age_group
  GRANT UPDATE (age_group) ON public.profiles TO authenticated;
  SET LOCAL ROLE authenticated;
  IF pg_temp.err(format($q$UPDATE public.profiles SET age_group = '35+' WHERE id = '%s'$q$, c_a)) <> 'age_group_rpc_only' THEN
    RAISE EXCEPTION 'D5: the guard trigger stops a direct write even with the column right';
  END IF;
  RESET ROLE;
  REVOKE UPDATE (age_group) ON public.profiles FROM authenticated;
END $$;

--------------------------------------------------------------------------------
-- L. Only audit rows count: ordinary edits (nickname, language, time zone) right before a change never block it;
--    a direct write by a privileged role is audited, so the 24 hours count from it too
--------------------------------------------------------------------------------
DO $$
DECLARE
  c_l CONSTANT UUID := '00000000-0000-0000-0000-0000000f1a0c';
BEGIN
  PERFORM set_config('request.jwt.claim.sub', c_l::text, true);
  SET LOCAL ROLE authenticated;
  PERFORM public.set_age_group('25-34');
  RESET ROLE;
  PERFORM pg_temp.age_back(c_l);
  -- what the app does on every sign-in (time zone, language) and in the profile (nickname), a moment before the change
  SET LOCAL ROLE authenticated;
  UPDATE public.profiles SET locale = 'en', timezone = 'Asia/Tbilisi' WHERE id = c_l;
  UPDATE public.profiles SET nickname = 'F1_Legacy' WHERE id = c_l;
  PERFORM public.set_age_group('35+');
  RESET ROLE;
  IF pg_temp.group_of(c_l) <> '35+/false' OR pg_temp.audits(c_l) <> 2 THEN
    RAISE EXCEPTION 'L1: an ordinary profile edit must not start the 24 hours (got %)', pg_temp.group_of(c_l);
  END IF;

  -- the owner (SQL Editor) or the service role writes the column directly: allowed to them, and audited
  PERFORM pg_temp.age_back(c_l);
  UPDATE public.profiles SET age_group = '16-17' WHERE id = c_l;
  IF pg_temp.audits(c_l) <> 3 OR NOT EXISTS (SELECT 1 FROM public.audit_log WHERE user_id = c_l AND event = 'age_group_changed'
       AND meta = '{"old_age_group": "35+", "new_age_group": "16-17", "source": "direct"}'::jsonb) THEN
    RAISE EXCEPTION 'L2: a privileged direct change is audited (source direct)';
  END IF;
  SET LOCAL ROLE authenticated;
  IF pg_temp.err($q$SELECT public.set_age_group('18-24')$q$) <> 'age_group_cooldown' THEN
    RAISE EXCEPTION 'L3: the 24 hours count from a privileged direct change too';
  END IF;
  RESET ROLE;
  IF pg_temp.group_of(c_l) <> '16-17/true' THEN RAISE EXCEPTION 'L3b: still 16-17'; END IF;
END $$;

ROLLBACK;
