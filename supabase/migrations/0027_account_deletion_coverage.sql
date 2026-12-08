-- AYRA Trading — Migration 0027 (Foundation F2-A): the account-deletion guard on EVERY table of a person's data, in every
-- application schema — now and for tables added later.
-- Requires (supabase/PRODUCTION.md): 0023_account_deletion, 0024_account_deletion_reauth (both unchanged). Written
-- against the Production chain (0001–0013, review/0014_ons, 0017, review/0025, 0026) + 0023 + 0024; also runs on the full
-- main chain. Safe to run more than once. Manual application only, after owner approval. Changes no row.
--
-- Why: 0023 puts its guard (no INSERT/UPDATE once the person's deletion is requested) on the tables of the schema
-- `public` only, once. Production also has `risk_internal` (review/0025: heads, objects, operations): journal_risk_cas
-- checks user_features.cloud_sync, not cloud_sync_enabled(), so without a guard the personal risk records would still be
-- written during a deletion. And a table added later (AYRA Core, a new schema) gets no guard by itself.
--
-- What:
--   * account_deletion_person_tables() — every base table of an application schema holding a person's data, found by
--     structure, not by a column name: a column `user_id`, a single-column foreign key to auth.users or to
--     public.profiles under ANY name (owner_id, author_id, sender_id … — each such column is an owner column), or being
--     emptied by the auth user's deletion through ON DELETE CASCADE (a child table; without an owner column it cannot be
--     guarded and is reported). The procedure's own tables are excluded: account_deletions, account_deletion_objects,
--     account_deletion_challenges;
--   * account_deletion_guarded(table, column) — an ENABLED row-level BEFORE INSERT OR UPDATE trigger of 0023's
--     account_deletion_guard on that column;
--   * account_deletion_protect_all() — puts 0023's guard on every owner column that has none yet (trigger
--     tr_account_deletion_guard_<column>); idempotent. EVERY LATER MIGRATION THAT CREATES A TABLE OF A PERSON'S DATA ENDS
--     WITH `SELECT public.account_deletion_protect_all();` (rule in supabase/PRODUCTION.md; CI fails without it);
--   * account_deletion_coverage() — the problems, one row each: an owner column without the guard, a person table with no
--     owner column, without RLS, or not emptied with the auth user; storage.objects without its guard; a Storage bucket
--     outside account_deletion_buckets() (its uploads would not stop and its files would outlive the account). Empty =
--     covered. CI runs it on the chain Production will have; the owner can run it read-only after applying.
-- Not detectable by structure: a person's data with no link at all to auth.users (e.g. keyed by e-mail) — the rule
-- forbids such tables. None of the four functions is callable from the API (owner only).

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- Preconditions: 0023 and 0024 are applied (nothing is created or replaced blindly).
DO $$
BEGIN
  IF to_regprocedure('public.account_deletion_guard()') IS NULL OR to_regprocedure('public.account_deleting(uuid)') IS NULL
     OR to_regprocedure('public.account_deletion_storage_guard()') IS NULL THEN
    RAISE EXCEPTION 'f2_precondition: the guard of 0023 is missing (apply 0023 first)';
  END IF;
  IF to_regclass('public.account_deletions') IS NULL OR to_regclass('public.account_deletion_objects') IS NULL THEN
    RAISE EXCEPTION 'f2_precondition: the tables of 0023 are missing';
  END IF;
  IF to_regclass('public.account_deletion_challenges') IS NULL THEN
    RAISE EXCEPTION 'f2_precondition: account_deletion_challenges is missing (apply 0024 first)';
  END IF;
END $$;

-- The application schemas: everything but PostgreSQL's and the Supabase platform's own (the same list as
-- supabase/checks/production_snapshot.sql).
-- A table holds a person's data when it has a column `user_id`, a (single-column) foreign key to auth.users or to
-- public.profiles — whatever the column is called — or when the deletion of the auth user empties it through ON DELETE
-- CASCADE foreign keys (a child of a person's table). One row per owner column; a table with none gets one row with
-- column_name NULL (it cannot be guarded until it has one — reported by account_deletion_coverage).
CREATE OR REPLACE FUNCTION public.account_deletion_person_tables()
RETURNS TABLE (table_oid oid, schema_name text, table_name text, column_name text, excluded boolean)
LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH RECURSIVE app AS (
    SELECT c.oid, n.nspname::text AS nsp, c.relname::text AS rel
    FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r', 'p') AND NOT c.relispartition
      AND n.nspname NOT LIKE 'pg\_%'
      AND n.nspname NOT IN ('information_schema', 'auth', 'storage', 'extensions', 'graphql', 'graphql_public', 'pgsodium',
                            'pgsodium_masks', 'realtime', 'supabase_functions', 'supabase_migrations', 'vault', 'net', 'cron',
                            'pgbouncer', '_realtime', '_analytics', 'pgtle')
  ),
  reach(oid) AS (
    SELECT con.conrelid FROM pg_catalog.pg_constraint con
    WHERE con.contype = 'f' AND con.confdeltype = 'c' AND con.confrelid = 'auth.users'::pg_catalog.regclass
    UNION
    SELECT con.conrelid FROM pg_catalog.pg_constraint con JOIN reach r ON con.confrelid = r.oid
    WHERE con.contype = 'f' AND con.confdeltype = 'c'
  ),
  owner_cols AS (
    SELECT a.attrelid AS oid, a.attname::text AS col FROM pg_catalog.pg_attribute a JOIN app ON app.oid = a.attrelid
    WHERE a.attname = 'user_id' AND a.attnum > 0 AND NOT a.attisdropped
    UNION
    SELECT con.conrelid, a.attname::text FROM pg_catalog.pg_constraint con
    JOIN app ON app.oid = con.conrelid
    JOIN pg_catalog.pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = con.conkey[1]
    WHERE con.contype = 'f' AND pg_catalog.array_length(con.conkey, 1) = 1
      AND (con.confrelid = 'auth.users'::pg_catalog.regclass OR con.confrelid = pg_catalog.to_regclass('public.profiles'))
  )
  SELECT app.oid, app.nsp, app.rel, o.col,
         (app.nsp = 'public' AND app.rel IN ('account_deletions', 'account_deletion_objects', 'account_deletion_challenges'))
  FROM app LEFT JOIN owner_cols o ON o.oid = app.oid
  WHERE o.col IS NOT NULL OR app.oid IN (SELECT oid FROM reach)
$$;

-- Is this column of this table guarded by 0023's guard: an enabled BEFORE INSERT OR UPDATE row trigger with that column?
CREATE OR REPLACE FUNCTION public.account_deletion_guarded(p_table oid, p_column text)
RETURNS BOOLEAN
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1 FROM pg_catalog.pg_trigger g
    WHERE g.tgrelid = p_table AND NOT g.tgisinternal AND g.tgenabled <> 'D'
      AND g.tgfoid = 'public.account_deletion_guard()'::pg_catalog.regprocedure
      AND (g.tgtype & 1) = 1 AND (g.tgtype & 2) = 2 AND (g.tgtype & 4) = 4 AND (g.tgtype & 16) = 16  -- row, before, insert, update
      AND pg_catalog.split_part(pg_catalog.encode(g.tgargs, 'escape'), '\000', 1) = p_column)
$$;

CREATE OR REPLACE FUNCTION public.account_deletion_protect_all()
RETURNS INTEGER
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  t RECORD;
  n INTEGER := 0;
BEGIN
  FOR t IN
    SELECT DISTINCT p.table_oid, p.column_name FROM public.account_deletion_person_tables() p
    WHERE NOT p.excluded AND p.column_name IS NOT NULL AND NOT public.account_deletion_guarded(p.table_oid, p.column_name)
  LOOP
    -- 0023 names its triggers tr_<table>_account_deletion; these are tr_account_deletion_guard_<column> (unique per table)
    EXECUTE pg_catalog.format(
      'CREATE TRIGGER %I BEFORE INSERT OR UPDATE ON %s FOR EACH ROW EXECUTE FUNCTION public.account_deletion_guard(%L)',
      'tr_account_deletion_guard_' || t.column_name, t.table_oid::pg_catalog.regclass, t.column_name);
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$$;

CREATE OR REPLACE FUNCTION public.account_deletion_coverage()
RETURNS TABLE (table_name text, problem text)
LANGUAGE sql STABLE SET search_path = '' AS $$
  WITH RECURSIVE reach(oid) AS (
    SELECT con.conrelid FROM pg_catalog.pg_constraint con
    WHERE con.contype = 'f' AND con.confdeltype = 'c' AND con.confrelid = 'auth.users'::pg_catalog.regclass
    UNION
    SELECT con.conrelid FROM pg_catalog.pg_constraint con JOIN reach r ON con.confrelid = r.oid
    WHERE con.contype = 'f' AND con.confdeltype = 'c'
  ),
  p AS (SELECT * FROM public.account_deletion_person_tables()),
  t AS (SELECT DISTINCT p.table_oid, p.schema_name, p.table_name, p.excluded, c.relrowsecurity AS rls
        FROM p JOIN pg_catalog.pg_class c ON c.oid = p.table_oid)
  SELECT p.schema_name || '.' || p.table_name, 'no deletion guard on ' || p.column_name FROM p
  WHERE NOT p.excluded AND p.column_name IS NOT NULL AND NOT public.account_deletion_guarded(p.table_oid, p.column_name)
  UNION ALL
  SELECT p.schema_name || '.' || p.table_name, 'deleted with a person but no owner column to guard (add user_id)' FROM p
  WHERE NOT p.excluded AND p.column_name IS NULL
    AND NOT EXISTS (SELECT 1 FROM p q WHERE q.table_oid = p.table_oid AND q.column_name IS NOT NULL)
  UNION ALL
  SELECT t.schema_name || '.' || t.table_name, 'no row level security' FROM t WHERE NOT t.rls
  UNION ALL
  SELECT t.schema_name || '.' || t.table_name, 'not emptied with the auth user (no ON DELETE CASCADE path)' FROM t
  WHERE t.table_oid NOT IN (SELECT oid FROM reach)
  UNION ALL
  SELECT 'storage.objects', 'no deletion guard'
  WHERE NOT EXISTS (SELECT 1 FROM pg_catalog.pg_trigger g WHERE g.tgrelid = 'storage.objects'::pg_catalog.regclass
                      AND NOT g.tgisinternal AND g.tgenabled <> 'D'
                      AND g.tgfoid = 'public.account_deletion_storage_guard()'::pg_catalog.regprocedure)
  UNION ALL
  -- a bucket outside the list: its uploads are not stopped by a deletion and its files are not deleted with the account
  SELECT 'storage.buckets.' || b.id, 'bucket not in account_deletion_buckets()' FROM storage.buckets b
  WHERE NOT (b.id = ANY (public.account_deletion_buckets()))
  ORDER BY 1, 2
$$;

REVOKE ALL ON FUNCTION public.account_deletion_person_tables() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.account_deletion_guarded(oid, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.account_deletion_protect_all() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.account_deletion_coverage() FROM PUBLIC, anon, authenticated, service_role;

SELECT public.account_deletion_protect_all();

-- Postcondition: every table of a person's data is covered; otherwise roll everything back and name the tables.
DO $$
DECLARE v TEXT;
BEGIN
  SELECT string_agg(table_name || ': ' || problem, '; ') INTO v FROM public.account_deletion_coverage();
  IF v IS NOT NULL THEN
    RAISE EXCEPTION 'f2_postcondition: not covered — %', v;
  END IF;
END $$;

COMMIT;
