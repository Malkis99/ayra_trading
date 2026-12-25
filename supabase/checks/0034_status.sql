-- AYRA Trading — is migration 0034 applied? (read-only)
-- Expected after applying: revision_columns = 20, revision_triggers = 10, client_revision_writes = 0, trigger_function and
-- switch_column true. accounts_required = how many accounts have the switch on (0 right after applying).
SELECT
  (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name LIKE 'journal\_%'
    AND column_name IN ('revision', 'expected_revision'))::int AS revision_columns,
  (SELECT count(*) FROM pg_trigger WHERE tgname LIKE 'tr\_journal\_%\_a\_revision' AND NOT tgisinternal AND tgenabled = 'O')::int AS revision_triggers,
  (SELECT count(*) FROM information_schema.column_privileges WHERE table_schema = 'public' AND table_name LIKE 'journal\_%'
    AND column_name = 'revision' AND grantee IN ('anon', 'authenticated') AND privilege_type IN ('INSERT', 'UPDATE'))::int AS client_revision_writes,
  EXISTS (SELECT 1 FROM pg_proc WHERE proname = 'journal_row_revision') AS trigger_function,
  EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'user_features'
    AND column_name = 'journal_revision_required') AS switch_column,
  -- read through to_jsonb so that the query also runs before the migration
  (SELECT count(*) FROM public.user_features f WHERE (to_jsonb(f) ->> 'journal_revision_required')::boolean)::int AS accounts_required;
