-- JOURNAL-02. Prepared only; manual Production application requires separate owner approval (supabase/PRODUCTION.md).
-- Requires: migrations/0004_journal_sync.sql, migrations/0005_journal_attachments.sql. Independent of 0014–0033.
-- Contract: docs/journal-02-revisions-proposal.md (owner decisions J1–J4, 2026-12-24). Safe to run more than once.
--
-- The defect it closes (JOURNAL-01): 0004 compares only the clients' times, so a change made from an old version of a
-- record overwrites a change the cloud has already acknowledged. Here every journal record carries a revision, and a
-- write says which revision it was made from:
--   * revision          — set by the server only; +1 with every change of the row;
--   * expected_revision — sent by the client with a write, never kept: 0 = «there is no such record yet», N = «made from N»;
--       the revision is another one, the record is already there (0) or is not there (N) -> the row is NOT taken: it is
--       missing from RETURNING, exactly like a version that 0004 finds older. Nothing else of the request changes;
--       NULL = a client from before this migration. NULL is never treated as 0.
--   * user_features.journal_revision_required — the owner's switch, per account, off by default. Off: old clients write as
--     before (their writes still advance the revision). On: an old client's change of an EXISTING record fails with
--     journal_revision_required (it stays queued on the device); it may still add a record that does not exist.
-- The rule lives in a trigger on the tables, so no path through the API goes around it. 0004's own rules (own rows only,
-- cloud flag, size, reward keys, no older time, no DELETE) are unchanged and still apply after it.
--
-- Existing rows keep their data and times. They start at a revision taken from the clock (milliseconds), not at 1: if this
-- migration is ever rolled back and applied again, no revision a device remembers can come back for another version.
-- A maintenance UPDATE by the owner on an account whose switch is on must also set expected_revision = revision.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- Preconditions: the ten journal tables with 0004's trigger, and the per-account flags.
DO $$
DECLARE t text;
BEGIN
  IF to_regclass('public.user_features') IS NULL OR to_regprocedure('public.journal_row_before_write()') IS NULL THEN
    RAISE EXCEPTION 'journal02_requires_0004';
  END IF;
  FOREACH t IN ARRAY ARRAY['journal_accounts','journal_trades','journal_strategies','journal_no_trades','journal_day_plans',
    'journal_week_plans','journal_notes','journal_import_batches','journal_settings','journal_attachments'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_trigger WHERE tgrelid = to_regclass('public.' || t)
        AND tgname = 'tr_' || t || '_before_write' AND NOT tgisinternal) THEN
      RAISE EXCEPTION 'journal02_requires_0004_0005: % has no before_write trigger', t;
    END IF;
  END LOOP;
END $$;

ALTER TABLE public.user_features ADD COLUMN IF NOT EXISTS journal_revision_required boolean NOT NULL DEFAULT false;

-- Runs as the writing role: it reads only the caller's own rows (RLS), like the write itself.
CREATE OR REPLACE FUNCTION public.journal_row_revision() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE v_exists boolean; v_required boolean;
BEGIN
  IF NEW.expected_revision < 0 THEN RAISE EXCEPTION 'journal_revision_invalid' USING ERRCODE = '22023'; END IF;

  IF TG_OP = 'INSERT' THEN
    -- INSERT … ON CONFLICT DO UPDATE runs this branch first, also for a record that exists, and passes the row on as
    -- EXCLUDED. One creation at a time per account and table: the second of two devices creating one id must see the
    -- first one's row here. One key per statement (the API writes one table per transaction), so batches cannot deadlock.
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('journal_revision:' || TG_TABLE_NAME || ':' || NEW.user_id::text, 0));
    EXECUTE pg_catalog.format('SELECT EXISTS (SELECT 1 FROM public.%I WHERE user_id = $1 AND id = $2)', TG_TABLE_NAME)
      INTO v_exists USING NEW.user_id, NEW.id;
    IF NOT v_exists THEN
      IF NEW.expected_revision > 0 THEN RETURN NULL; END IF; -- made from a record that is not there
      NEW.expected_revision := NULL;
    END IF;
    NEW.revision := 1;
    RETURN NEW;
  END IF;

  IF NEW.expected_revision IS NULL THEN
    SELECT f.journal_revision_required INTO v_required FROM public.user_features f WHERE f.user_id = OLD.user_id;
    IF COALESCE(v_required, false) THEN RAISE EXCEPTION 'journal_revision_required'; END IF;
  ELSIF NEW.expected_revision <> OLD.revision THEN
    RETURN NULL; -- made from another version (or «no such record», 0): not taken
  END IF;
  NEW.revision := OLD.revision + 1;
  NEW.expected_revision := NULL;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.journal_row_revision() FROM PUBLIC, anon, authenticated, service_role;

DO $$
DECLARE
  t text;
  v_start bigint := (extract(epoch FROM clock_timestamp()) * 1000)::bigint;
BEGIN
  FOREACH t IN ARRAY ARRAY['journal_accounts','journal_trades','journal_strategies','journal_no_trades','journal_day_plans',
    'journal_week_plans','journal_notes','journal_import_batches','journal_settings','journal_attachments'] LOOP
    -- a constant default: existing rows are not rewritten and no trigger runs for them
    EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS revision bigint NOT NULL DEFAULT %s,
      ADD COLUMN IF NOT EXISTS expected_revision bigint', t, v_start);
    EXECUTE format('ALTER TABLE public.%I ALTER COLUMN revision SET DEFAULT 1', t);
    EXECUTE format('GRANT INSERT (expected_revision), UPDATE (expected_revision) ON public.%I TO authenticated', t);
    -- triggers run by name: a_revision before before_write (0004), files (0005), first_seen (0016) and the deletion guard
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', 'tr_' || t || '_a_revision', t);
    EXECUTE format('CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.journal_row_revision()',
      'tr_' || t || '_a_revision', t);
  END LOOP;
END $$;

-- Postconditions: clients can state what they expect and read the revision, but never write it or the switch.
DO $$
DECLARE t text; r text;
BEGIN
  FOREACH t IN ARRAY ARRAY['journal_accounts','journal_trades','journal_strategies','journal_no_trades','journal_day_plans',
    'journal_week_plans','journal_notes','journal_import_batches','journal_settings','journal_attachments'] LOOP
    IF NOT (has_column_privilege('authenticated', 'public.' || t, 'expected_revision', 'INSERT')
        AND has_column_privilege('authenticated', 'public.' || t, 'expected_revision', 'UPDATE')
        AND has_column_privilege('authenticated', 'public.' || t, 'revision', 'SELECT')) THEN
      RAISE EXCEPTION 'journal02_postcondition: rights on %', t;
    END IF;
    FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
      IF has_column_privilege(r, 'public.' || t, 'revision', 'INSERT') OR has_column_privilege(r, 'public.' || t, 'revision', 'UPDATE') THEN
        RAISE EXCEPTION 'journal02_postcondition: % may write %.revision', r, t;
      END IF;
    END LOOP;
    -- the first BEFORE row trigger of the table (triggers fire in name order)
    IF (SELECT tgname FROM pg_catalog.pg_trigger WHERE tgrelid = to_regclass('public.' || t) AND NOT tgisinternal
          AND (tgtype & 3) = 3 ORDER BY tgname LIMIT 1) <> 'tr_' || t || '_a_revision' THEN
      RAISE EXCEPTION 'journal02_postcondition: another trigger of % runs first', t;
    END IF;
  END LOOP;
  IF has_column_privilege('authenticated', 'public.user_features', 'journal_revision_required', 'UPDATE')
     OR has_column_privilege('anon', 'public.user_features', 'journal_revision_required', 'UPDATE') THEN
    RAISE EXCEPTION 'journal02_postcondition: clients may write the switch';
  END IF;
END $$;
COMMIT;
