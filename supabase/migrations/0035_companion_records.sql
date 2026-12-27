-- COMPANION-09. Prepared only; manual Production application requires separate owner approval (supabase/PRODUCTION.md).
-- Requires: migrations/0004_journal_sync.sql (user_features, cloud_sync_enabled). Independent of 0005–0034.
-- Contract: docs/companion-09.md. Safe to run more than once. Creates one new table, changes no existing row.
--
-- The companion's own records of a person (its look, reminders, calendar entries, alarms) on all their devices.
--   * One row per part: 'main', and 'days-YYYY-MM' for the calendar entries of a month.
--   * `revision` is set by the server only: from the clock (milliseconds) for a new row, so that a table made anew never
--     repeats a revision some device remembers, then +1 with every change. A client changes a row only where the revision is
--     the one it has read (`… AND revision = n`): made from an older one, the UPDATE matches no row and the client reads
--     and merges again. So a change of one device never wipes out a change of another one it has not seen.
--   * Own rows only, writes only while cloud sync is on for the account; no DELETE for clients (an emptied part is {});
--     the rows go away with the account.
--   * Preferences and notes only: no XP, coins or anything a reward is counted from.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
  IF to_regclass('public.user_features') IS NULL OR to_regprocedure('public.cloud_sync_enabled()') IS NULL THEN
    RAISE EXCEPTION 'companion09_requires_0004';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.companion_records (
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  id text NOT NULL CHECK (id ~ '^(main|days-20[2-9][0-9]-(0[1-9]|1[0-2]))$'),
  data jsonb NOT NULL CHECK (
    jsonb_typeof(data) = 'object' AND octet_length(data::text) <= 524288
    AND NOT (data ?| ARRAY['xp', 'coins', 'xpAwarded', 'coinsAwarded', 'reward', 'rewards'])),
  revision bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

CREATE OR REPLACE FUNCTION public.companion_record_before_write() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'companion_record_identity_immutable';
    END IF;
    NEW.revision := OLD.revision + 1;
  ELSE
    NEW.revision := (extract(epoch FROM clock_timestamp()) * 1000)::bigint;
  END IF;
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.companion_record_before_write() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS tr_companion_records_before_write ON public.companion_records;
CREATE TRIGGER tr_companion_records_before_write BEFORE INSERT OR UPDATE ON public.companion_records
  FOR EACH ROW EXECUTE FUNCTION public.companion_record_before_write();

ALTER TABLE public.companion_records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.companion_records FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.companion_records TO authenticated;
GRANT INSERT (user_id, id, data) ON public.companion_records TO authenticated;
GRANT UPDATE (data) ON public.companion_records TO authenticated;

DROP POLICY IF EXISTS companion_records_select_own ON public.companion_records;
CREATE POLICY companion_records_select_own ON public.companion_records FOR SELECT TO authenticated USING (auth.uid() = user_id);
DROP POLICY IF EXISTS companion_records_insert_own ON public.companion_records;
CREATE POLICY companion_records_insert_own ON public.companion_records FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id AND public.cloud_sync_enabled());
DROP POLICY IF EXISTS companion_records_update_own ON public.companion_records;
CREATE POLICY companion_records_update_own ON public.companion_records FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id AND public.cloud_sync_enabled());

-- The account-deletion guard (rule in supabase/PRODUCTION.md), under the name 0023 gives it. Before 0023 is applied there
-- is nothing to attach: 0023 itself then covers every table with user_id that exists.
DO $$
BEGIN
  IF to_regprocedure('public.account_deletion_guard()') IS NOT NULL THEN
    DROP TRIGGER IF EXISTS tr_companion_records_account_deletion ON public.companion_records;
    CREATE TRIGGER tr_companion_records_account_deletion BEFORE INSERT OR UPDATE ON public.companion_records
      FOR EACH ROW EXECUTE FUNCTION public.account_deletion_guard('user_id');
  END IF;
  IF to_regprocedure('public.account_deletion_protect_all()') IS NOT NULL THEN
    PERFORM public.account_deletion_protect_all();
  END IF;
END $$;

-- Postconditions: clients cannot write what the server decides, and a visitor sees nothing.
DO $$
BEGIN
  IF has_column_privilege('authenticated', 'public.companion_records', 'revision', 'INSERT')
     OR has_column_privilege('authenticated', 'public.companion_records', 'revision', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.companion_records', 'id', 'UPDATE')
     OR has_table_privilege('authenticated', 'public.companion_records', 'DELETE')
     OR has_table_privilege('anon', 'public.companion_records', 'SELECT') THEN
    RAISE EXCEPTION 'companion09_postcondition: rights';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.companion_records'::regclass) THEN
    RAISE EXCEPTION 'companion09_postcondition: RLS';
  END IF;
END $$;
COMMIT;
