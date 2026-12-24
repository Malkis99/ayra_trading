-- AYRA Trading — test for migration 0034 (run on a TEST project; everything is rolled back at the end).
-- Every check raises an exception when it fails, so a clean run means all passed.
BEGIN;
INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-0000-0000-0000000340a1', 'rev-a@example.com'),
  ('00000000-0000-0000-0000-0000000340b1', 'rev-b@example.com'),
  ('00000000-0000-0000-0000-0000000340c1', 'rev-c@example.com');
INSERT INTO public.user_features (user_id, cloud_sync) VALUES
  ('00000000-0000-0000-0000-0000000340a1', TRUE), ('00000000-0000-0000-0000-0000000340b1', TRUE)
ON CONFLICT (user_id) DO UPDATE SET cloud_sync = EXCLUDED.cloud_sync;

-- The upsert the app sends (PostgREST: only the columns of the payload are set). p_expected NULL = an old client, which
-- does not know the column at all. Returns the new revision, or NULL when the row was not taken.
CREATE FUNCTION pg_temp.put(p_table text, p_data jsonb, p_id text, p_expected bigint, p_time timestamptz) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE r bigint; d jsonb := p_data || jsonb_build_object('updatedAt', p_time);
BEGIN
  IF p_expected IS NULL THEN
    EXECUTE format('INSERT INTO public.%I (id, data, device_id) VALUES ($1, $2, ''old'') ON CONFLICT (user_id, id)
      DO UPDATE SET id = EXCLUDED.id, data = EXCLUDED.data, device_id = EXCLUDED.device_id RETURNING revision', p_table) INTO r USING p_id, d;
  ELSE
    EXECUTE format('INSERT INTO public.%I (id, data, device_id, expected_revision) VALUES ($1, $2, ''new'', $3) ON CONFLICT (user_id, id)
      DO UPDATE SET id = EXCLUDED.id, data = EXCLUDED.data, device_id = EXCLUDED.device_id, expected_revision = EXCLUDED.expected_revision
      RETURNING revision', p_table) INTO r USING p_id, d, p_expected;
  END IF;
  RETURN r;
END $$;
-- «revision|marker» of the stored row
CREATE FUNCTION pg_temp.now_is(p_table text, p_id text) RETURNS text LANGUAGE plpgsql AS $$
DECLARE r text;
BEGIN
  EXECUTE format('SELECT revision || ''|'' || (data ->> ''m'') || COALESCE(''|kept expected '' || expected_revision, '''')
    FROM public.%I WHERE user_id = auth.uid() AND id = $1', p_table) INTO r USING p_id;
  RETURN r;
END $$;
CREATE FUNCTION pg_temp.eq(p_what text, p_got anyelement, p_want anyelement) RETURNS void LANGUAGE plpgsql AS $$ BEGIN
  IF p_got IS DISTINCT FROM p_want THEN RAISE EXCEPTION '%: got %, expected %', p_what, p_got, p_want; END IF;
END $$;

SET LOCAL ROLE authenticated;
DO $$
DECLARE
  A CONSTANT text := '00000000-0000-0000-0000-0000000340a1';
  B CONSTANT text := '00000000-0000-0000-0000-0000000340b1';
  C CONSTANT text := '00000000-0000-0000-0000-0000000340c1';
  t0 CONSTANT timestamptz := '2026-10-01T10:00:00Z';
  s record; d jsonb; v_blocked boolean; v_n int;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', A, true);
  -- 1. The whole table of rules (docs/journal-02-revisions-proposal.md §3) on every journal table
  FOR s IN SELECT * FROM (VALUES
      ('journal_accounts',       'r1',         '{"id":"r1","type":"personal"}'::jsonb),
      ('journal_trades',         'r1',         '{"id":"r1","accountId":"a","instrument":"EURUSD","direction":"long","result":"win","openedAt":"2026-10-01T09:00:00Z"}'),
      ('journal_strategies',     'r1',         '{"id":"r1","rules":[]}'),
      ('journal_no_trades',      'r1',         '{"id":"r1","date":"2026-10-01T09:00:00Z"}'),
      ('journal_day_plans',      '2026-10-01', '{"date":"2026-10-01","bias":[]}'),
      ('journal_week_plans',     '2026-09-28', '{"weekStartDate":"2026-09-28"}'),
      ('journal_notes',          'r1',         '{"id":"r1","body":"x"}'),
      ('journal_import_batches', 'r1',         '{"id":"r1","accountId":"a","createdAt":"2026-10-01T09:00:00Z"}'),
      ('journal_settings',       'journal',    '{"id":"journal"}'),
      ('journal_attachments',    'r1',         '{"id":"r1","tradeId":"r1","mime":"image/webp","bytes":10}')) AS x(t, id, d) LOOP
    d := s.d;
    PERFORM pg_temp.eq(s.t || ' N, no record',            pg_temp.put(s.t, d || '{"m":"ghost"}', s.id, 7, t0), NULL::bigint);
    PERFORM pg_temp.eq(s.t || ' N, no record: stored',    pg_temp.now_is(s.t, s.id), NULL::text);
    PERFORM pg_temp.eq(s.t || ' 0, no record',            pg_temp.put(s.t, d || '{"m":"v0"}', s.id, 0, t0), 1::bigint);
    PERFORM pg_temp.eq(s.t || ' 0, record exists',        pg_temp.put(s.t, d || '{"m":"again"}', s.id, 0, t0 + interval '9 min'), NULL::bigint);
    PERFORM pg_temp.eq(s.t || ' N = revision',            pg_temp.put(s.t, d || '{"m":"A"}', s.id, 1, t0 + interval '1 min'), 2::bigint);
    -- JOURNAL-01: made from the old version, later by the client's clock
    PERFORM pg_temp.eq(s.t || ' N <> revision',           pg_temp.put(s.t, d || '{"m":"B"}', s.id, 1, t0 + interval '2 min'), NULL::bigint);
    PERFORM pg_temp.eq(s.t || ' N ahead of the revision', pg_temp.put(s.t, d || '{"m":"B"}', s.id, 3, t0 + interval '2 min'), NULL::bigint);
    PERFORM pg_temp.eq(s.t || ' the acknowledged change stays', pg_temp.now_is(s.t, s.id), '2|A');
    -- 0004's time rule still applies after the revision matched, and does not advance it
    PERFORM pg_temp.eq(s.t || ' right revision, older time', pg_temp.put(s.t, d || '{"m":"slow clock"}', s.id, 2, t0), NULL::bigint);
    -- an old client while the switch is off: as before 0034, and the revision advances, so a new client notices
    PERFORM pg_temp.eq(s.t || ' old client, switch off',  pg_temp.put(s.t, d || '{"m":"old"}', s.id, NULL, t0 + interval '3 min'), 3::bigint);
    PERFORM pg_temp.eq(s.t || ' new client did not see it', pg_temp.put(s.t, d || '{"m":"C"}', s.id, 2, t0 + interval '4 min'), NULL::bigint);
    PERFORM pg_temp.eq(s.t || ' stored',                  pg_temp.now_is(s.t, s.id), '3|old');
    -- a soft deletion and a deliberate return are changes like any other
    PERFORM pg_temp.eq(s.t || ' deletion from an old version', pg_temp.put(s.t, d || '{"m":"D","deletedAt":"2026-10-01T10:05:00Z"}', s.id, 1, t0 + interval '5 min'), NULL::bigint);
    PERFORM pg_temp.eq(s.t || ' deletion',                pg_temp.put(s.t, d || '{"m":"D","deletedAt":"2026-10-01T10:05:00Z"}', s.id, 3, t0 + interval '5 min'), 4::bigint);
    PERFORM pg_temp.eq(s.t || ' edit made before the deletion', pg_temp.put(s.t, d || '{"m":"E"}', s.id, 3, t0 + interval '6 min'), NULL::bigint);
    PERFORM pg_temp.eq(s.t || ' brought back on purpose',  pg_temp.put(s.t, d || '{"m":"E"}', s.id, 4, t0 + interval '6 min'), 5::bigint);
    PERFORM pg_temp.eq(s.t || ' stored at the end',       pg_temp.now_is(s.t, s.id), '5|E');
  END LOOP;

  -- 2. One request, several records: each is decided on its own
  INSERT INTO public.journal_notes (id, data, expected_revision) VALUES
    ('m1', '{"id":"m1","m":"1","updatedAt":"2026-10-01T10:00:00Z"}', 0), ('r1', '{"id":"r1","m":"stale","updatedAt":"2026-10-02T10:00:00Z"}', 2),
    ('m2', '{"id":"m2","m":"2","updatedAt":"2026-10-01T10:00:00Z"}', 0)
  ON CONFLICT (user_id, id) DO UPDATE SET data = EXCLUDED.data, expected_revision = EXCLUDED.expected_revision;
  PERFORM pg_temp.eq('batch', pg_temp.now_is('journal_notes', 'm1') || ' ' || pg_temp.now_is('journal_notes', 'r1') || ' ' || pg_temp.now_is('journal_notes', 'm2'), '1|1 5|E 1|2');

  -- 3. Plain UPDATE through the API: the same rule; the server's columns stay the server's
  UPDATE public.journal_notes SET data = data || '{"m":"patch","updatedAt":"2026-10-03T10:00:00Z"}', expected_revision = 4 WHERE id = 'r1';
  GET DIAGNOSTICS v_n = ROW_COUNT; PERFORM pg_temp.eq('PATCH from an old version', v_n, 0);
  UPDATE public.journal_notes SET data = data || '{"m":"patch","updatedAt":"2026-10-03T10:00:00Z"}', expected_revision = 5 WHERE id = 'r1';
  PERFORM pg_temp.eq('PATCH', pg_temp.now_is('journal_notes', 'r1'), '6|patch');
  v_blocked := FALSE;
  BEGIN UPDATE public.journal_notes SET revision = 100 WHERE id = 'r1'; EXCEPTION WHEN insufficient_privilege THEN v_blocked := TRUE; END;
  PERFORM pg_temp.eq('revision is not writable (UPDATE)', v_blocked, TRUE);
  v_blocked := FALSE;
  BEGIN INSERT INTO public.journal_notes (id, data, revision) VALUES ('m3', '{"id":"m3","updatedAt":"2026-10-01T10:00:00Z"}', 100);
  EXCEPTION WHEN insufficient_privilege THEN v_blocked := TRUE; END;
  PERFORM pg_temp.eq('revision is not writable (INSERT)', v_blocked, TRUE);
  v_blocked := FALSE;
  BEGIN PERFORM pg_temp.put('journal_notes', '{"id":"r1"}', 'r1', -1, t0); EXCEPTION WHEN invalid_parameter_value THEN v_blocked := (SQLERRM = 'journal_revision_invalid'); END;
  PERFORM pg_temp.eq('a negative expectation is an error', v_blocked, TRUE);
  v_blocked := FALSE;
  BEGIN UPDATE public.user_features SET journal_revision_required = FALSE; EXCEPTION WHEN insufficient_privilege THEN v_blocked := TRUE; END;
  PERFORM pg_temp.eq('the switch is the owner''s', v_blocked, TRUE);
  v_blocked := FALSE;
  BEGIN PERFORM pg_temp.put('journal_notes', '{"id":"other"}', 'r1', 6, now()); EXCEPTION WHEN raise_exception THEN v_blocked := (SQLERRM = 'journal_row_id_mismatch'); END;
  PERFORM pg_temp.eq('0004 checks still run', v_blocked, TRUE);

  -- 4. Another account: the same ids are its own records; A's are neither seen nor changed
  PERFORM set_config('request.jwt.claim.sub', B, true);
  PERFORM pg_temp.eq('B creates its own r1', pg_temp.put('journal_notes', '{"id":"r1","m":"B"}', 'r1', 0, t0), 1::bigint);
  UPDATE public.journal_notes SET data = data || '{"m":"hacked"}', expected_revision = 6 WHERE user_id = A::uuid;
  GET DIAGNOSTICS v_n = ROW_COUNT; PERFORM pg_temp.eq('B cannot change A''s rows', v_n, 0);
  v_blocked := FALSE;
  BEGIN INSERT INTO public.journal_notes (user_id, id, data, expected_revision) VALUES (A::uuid, 'r1', '{"id":"r1","updatedAt":"2026-10-09T10:00:00Z"}', 6)
    ON CONFLICT (user_id, id) DO UPDATE SET data = EXCLUDED.data, expected_revision = EXCLUDED.expected_revision;
  EXCEPTION WHEN insufficient_privilege THEN v_blocked := TRUE;
  END;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  PERFORM set_config('request.jwt.claim.sub', A, true);
  PERFORM pg_temp.eq('A''s record is untouched', pg_temp.now_is('journal_notes', 'r1'), '6|patch');
  -- 5. Cloud off: still no writes
  PERFORM set_config('request.jwt.claim.sub', C, true);
  v_blocked := FALSE;
  BEGIN PERFORM pg_temp.put('journal_notes', '{"id":"c1"}', 'c1', 0, t0); EXCEPTION WHEN insufficient_privilege THEN v_blocked := TRUE; END;
  PERFORM pg_temp.eq('cloud off', v_blocked, TRUE);
END $$;

-- 6. The switch on for A only
RESET ROLE;
UPDATE public.user_features SET journal_revision_required = TRUE WHERE user_id = '00000000-0000-0000-0000-0000000340a1';
SET LOCAL ROLE authenticated;
DO $$
DECLARE v_blocked boolean := FALSE; t9 CONSTANT timestamptz := '2026-10-09T10:00:00Z';
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000340a1', true);
  BEGIN PERFORM pg_temp.put('journal_notes', '{"id":"r1","m":"old tab"}', 'r1', NULL, t9);
  EXCEPTION WHEN raise_exception THEN v_blocked := (SQLERRM = 'journal_revision_required'); END;
  PERFORM pg_temp.eq('old client, switch on', v_blocked, TRUE);
  PERFORM pg_temp.eq('nothing changed', pg_temp.now_is('journal_notes', 'r1'), '6|patch');
  PERFORM pg_temp.eq('old client adds a new record', pg_temp.put('journal_notes', '{"id":"n9","m":"n"}', 'n9', NULL, t9), 1::bigint);
  PERFORM pg_temp.eq('new client goes on', pg_temp.put('journal_notes', '{"id":"r1","m":"new"}', 'r1', 6, t9), 7::bigint);
  PERFORM set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000340b1', true);
  PERFORM pg_temp.eq('B''s switch is off: old client as before', pg_temp.put('journal_notes', '{"id":"r1","m":"B2"}', 'r1', NULL, t9), 2::bigint);
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ DECLARE v_blocked boolean := FALSE; BEGIN
  BEGIN PERFORM revision FROM public.journal_notes; EXCEPTION WHEN insufficient_privilege THEN v_blocked := TRUE; END;
  IF NOT v_blocked THEN RAISE EXCEPTION 'anon must not read journal tables'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
