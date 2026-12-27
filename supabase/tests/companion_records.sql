-- AYRA Trading — test for migration 0035 (run on a TEST project; everything is rolled back at the end).
-- Every check raises an exception when it fails, so a clean run means all passed.
BEGIN;
INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-0000000035a1', 'companion-a@example.com'),
  ('00000000-0000-0000-0000-0000000035b1', 'companion-b@example.com'),
  ('00000000-0000-0000-0000-0000000035c1', 'companion-c@example.com')
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_features (user_id, cloud_sync) VALUES
  ('00000000-0000-0000-0000-0000000035a1', TRUE), ('00000000-0000-0000-0000-0000000035b1', TRUE)
ON CONFLICT (user_id) DO UPDATE SET cloud_sync = EXCLUDED.cloud_sync;
INSERT INTO public.companion_records (user_id, id, data) VALUES ('00000000-0000-0000-0000-0000000035b1', 'main', '{"set.skin":"owl"}');

SET LOCAL ROLE authenticated;
DO $$
DECLARE
  c_a CONSTANT text := '00000000-0000-0000-0000-0000000035a1';
  v_n int; v_first bigint; v_rev bigint; v_blocked boolean; v_sql text;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', c_a, true);
  -- 1. own rows, the server counts the revision
  INSERT INTO public.companion_records (id, data) VALUES ('main', '{"set.skin":"bot"}'), ('days-2026-12', '{}');
  SELECT revision INTO v_first FROM public.companion_records WHERE id = 'main';
  IF v_first < 1700000000000 THEN RAISE EXCEPTION 'C1: a new row starts at the clock, got %', v_first; END IF;
  -- 2. another person's row is not visible and not changed
  SELECT count(*) INTO v_n FROM public.companion_records;
  IF v_n <> 2 THEN RAISE EXCEPTION 'C2: only own rows, sees %', v_n; END IF;
  UPDATE public.companion_records SET data = '{}' WHERE user_id = '00000000-0000-0000-0000-0000000035b1';
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'C2: changed another person''s row'; END IF;
  -- 3. a change made from the read revision passes once; the second one made from the same revision matches nothing
  UPDATE public.companion_records SET data = '{"set.skin":"fox"}' WHERE id = 'main' AND revision = v_first;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 1 THEN RAISE EXCEPTION 'C3: the first change must pass'; END IF;
  UPDATE public.companion_records SET data = '{"set.skin":"octo"}' WHERE id = 'main' AND revision = v_first;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 0 THEN RAISE EXCEPTION 'C3: a change from an old revision must not pass'; END IF;
  SELECT revision INTO v_rev FROM public.companion_records WHERE id = 'main' AND data ->> 'set.skin' = 'fox';
  IF v_rev IS DISTINCT FROM v_first + 1 THEN RAISE EXCEPTION 'C3: the next revision expected, got %', v_rev; END IF;
  -- 4. what is refused: foreign owner, server columns, a new name of a row, deleting, wrong ids, wrong or huge data, rewards
  FOREACH v_sql IN ARRAY ARRAY[
    'INSERT INTO public.companion_records (user_id, id, data) VALUES (''00000000-0000-0000-0000-0000000035b1'', ''days-2026-11'', ''{}'')',
    'INSERT INTO public.companion_records (id, data, revision) VALUES (''days-2026-10'', ''{}'', 9)',
    'UPDATE public.companion_records SET revision = 9',
    'UPDATE public.companion_records SET id = ''days-2026-09'' WHERE id = ''main''',
    'UPDATE public.companion_records SET user_id = ''00000000-0000-0000-0000-0000000035b1''',
    'DELETE FROM public.companion_records',
    'INSERT INTO public.companion_records (id, data) VALUES (''days-2026-13'', ''{}'')',
    'INSERT INTO public.companion_records (id, data) VALUES (''other'', ''{}'')',
    'INSERT INTO public.companion_records (id, data) VALUES (''main'', ''{}'')',
    'UPDATE public.companion_records SET data = ''[]''',
    'UPDATE public.companion_records SET data = ''{"xp":5}''',
    'UPDATE public.companion_records SET data = jsonb_build_object(''a'', repeat(''x'', 524289))'
  ] LOOP
    v_blocked := false;
    BEGIN EXECUTE v_sql; EXCEPTION WHEN insufficient_privilege OR check_violation OR unique_violation THEN v_blocked := true; END;
    IF NOT v_blocked THEN RAISE EXCEPTION 'C4: must be refused: %', v_sql; END IF;
  END LOOP;
  -- 5. cloud sync is off for the account: nothing is written
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000035c1', true);
  v_blocked := false;
  BEGIN INSERT INTO public.companion_records (id, data) VALUES ('main', '{}'); EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'C5: a write without cloud sync must fail'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$
DECLARE v_blocked boolean := false;
BEGIN
  BEGIN PERFORM 1 FROM public.companion_records; EXCEPTION WHEN insufficient_privilege THEN v_blocked := true; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'C6: a visitor must see nothing'; END IF;
END $$;
RESET ROLE;
-- 7. the rows go away with the account
DELETE FROM auth.users WHERE id = '00000000-0000-0000-0000-0000000035b1';
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM public.companion_records WHERE user_id = '00000000-0000-0000-0000-0000000035b1') THEN RAISE EXCEPTION 'C7: rows outlived the account'; END IF;
END $$;
ROLLBACK;
