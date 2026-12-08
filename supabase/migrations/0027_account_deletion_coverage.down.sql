-- AYRA Trading — Rollback of 0027: back to 0023's own guards (tables of `public` only).
-- Data loss: none (0027 writes no row). Removes only what 0027 added: the triggers named tr_account_deletion_guard
-- (0023's tr_<table>_account_deletion stay) and the three functions. After this, `risk_internal` is written again during a
-- deletion (journal_risk_cas), and later tables get no guard by themselves.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
DECLARE t RECORD;
BEGIN
  FOR t IN SELECT g.tgrelid::regclass AS tbl FROM pg_trigger g WHERE g.tgname = 'tr_account_deletion_guard' AND NOT g.tgisinternal LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS tr_account_deletion_guard ON %s', t.tbl);
  END LOOP;
END $$;

DROP FUNCTION IF EXISTS public.account_deletion_coverage();
DROP FUNCTION IF EXISTS public.account_deletion_protect_all();
DROP FUNCTION IF EXISTS public.account_deletion_person_tables();

COMMIT;
