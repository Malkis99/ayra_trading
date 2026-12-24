-- Prepared rollback only. NOT automatic. Requires explicit owner approval.
-- Back to 0004/0005: the trigger, its function, the two columns and the switch go. No journal record is changed or deleted.
-- After it, a change made from an old version overwrites an acknowledged one again (JOURNAL-01).
-- First turn the switch off for every account (refused otherwise) and make sure the app in use copes without the columns.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
DO $$
DECLARE t text; v_on boolean := false;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_attribute WHERE attrelid = to_regclass('public.user_features')
      AND attname = 'journal_revision_required' AND NOT attisdropped) THEN
    EXECUTE 'SELECT EXISTS (SELECT 1 FROM public.user_features WHERE journal_revision_required)' INTO v_on;
  END IF;
  IF v_on THEN RAISE EXCEPTION 'journal02_rollback_requires_switch_off'; END IF;
  FOREACH t IN ARRAY ARRAY['journal_accounts','journal_trades','journal_strategies','journal_no_trades','journal_day_plans',
    'journal_week_plans','journal_notes','journal_import_batches','journal_settings','journal_attachments'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I ON public.%I', 'tr_' || t || '_a_revision', t);
    EXECUTE format('ALTER TABLE public.%I DROP COLUMN IF EXISTS revision, DROP COLUMN IF EXISTS expected_revision', t);
  END LOOP;
END $$;
DROP FUNCTION IF EXISTS public.journal_row_revision();
ALTER TABLE public.user_features DROP COLUMN IF EXISTS journal_revision_required;
COMMIT;
