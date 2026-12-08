-- AYRA Trading — Rollback of 0027: back to 0023's own guards (tables of `public` only).
-- Data loss: none (0027 writes no row). Removes only what 0027 added: the triggers named tr_account_deletion_guard_<column>
-- (0023's tr_<table>_account_deletion stay) and the four functions. After this, `risk_internal` is written again during
-- a deletion (journal_risk_cas), and later tables get no guard by themselves.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
DECLARE t RECORD;
BEGIN
  FOR t IN SELECT g.tgrelid::regclass AS tbl, g.tgname FROM pg_trigger g
           WHERE g.tgname LIKE 'tr\_account\_deletion\_guard\_%' AND NOT g.tgisinternal LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %s', t.tgname, t.tbl);
  END LOOP;
END $$;

DROP FUNCTION IF EXISTS public.account_deletion_coverage();
DROP FUNCTION IF EXISTS public.account_deletion_protect_all();
DROP FUNCTION IF EXISTS public.account_deletion_guarded(oid, text);
DROP FUNCTION IF EXISTS public.account_deletion_person_tables();

COMMIT;
