-- AYRA Trading — is migration 0035 applied? (read-only)
-- Expected after applying: records_table, rls_enabled and write_trigger true, policies = 3, client_forbidden_grants = 0.
SELECT
  to_regclass('public.companion_records') IS NOT NULL AS records_table,
  COALESCE((SELECT relrowsecurity FROM pg_class WHERE oid = to_regclass('public.companion_records')), false) AS rls_enabled,
  EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'tr_companion_records_before_write' AND NOT tgisinternal AND tgenabled = 'O') AS write_trigger,
  (SELECT count(*) FROM pg_policies WHERE schemaname = 'public' AND tablename = 'companion_records')::int AS policies,
  (SELECT count(*) FROM information_schema.column_privileges WHERE table_schema = 'public' AND table_name = 'companion_records'
    AND grantee IN ('anon', 'authenticated') AND ((column_name IN ('revision', 'updated_at') AND privilege_type IN ('INSERT', 'UPDATE'))
      OR (column_name IN ('id', 'user_id') AND privilege_type = 'UPDATE') OR grantee = 'anon'))::int AS client_forbidden_grants;
