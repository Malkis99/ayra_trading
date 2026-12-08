-- AYRA — IDENTITY FOUNDATION F0: read-only catalog snapshot (2026-12-07)
-- ONE SELECT statement, no DML/DDL. Reads only system catalogs and metadata (schemas, tables, columns, privileges,
-- policies, triggers, function signatures and body HASHES, bucket settings). Reads NO user rows, no auth.users,
-- no tokens, no secrets, no object names from Storage. Output: one JSON cell -> save it as f0-live-result.json.
-- The only dynamic part: the migration history table, read only if it exists (versions only).
WITH
sys AS (SELECT unnest(ARRAY['pg_catalog','information_schema','pg_toast','auth','extensions','graphql','graphql_public',
                            'pgsodium','pgsodium_masks','realtime','supabase_functions','supabase_migrations','vault',
                            'net','cron','pgbouncer','_realtime','_analytics','pgtle','storage']) AS s),
app_schemas AS (
  SELECT n.nspname FROM pg_namespace n
  WHERE n.nspname NOT LIKE 'pg\_%' AND n.nspname NOT IN (SELECT s FROM sys)),
rels AS (
  SELECT c.oid, n.nspname AS schema, c.relname AS name, c.relkind, c.relrowsecurity AS rls, c.relforcerowsecurity AS force_rls,
         pg_get_userbyid(c.relowner) AS owner
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE c.relkind IN ('r','p','v','m') AND (n.nspname IN (SELECT nspname FROM app_schemas) OR n.nspname = 'storage')),
tables AS (
  SELECT jsonb_object_agg(r.schema || '.' || r.name, jsonb_build_object(
    'kind', r.relkind, 'rls', r.rls, 'force_rls', r.force_rls, 'owner', r.owner,
    'priv', (SELECT jsonb_object_agg(role, privs) FROM (
        SELECT role, string_agg(p, ',' ORDER BY p) AS privs
        FROM unnest(ARRAY['anon','authenticated','service_role']) role,
             unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p
        WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role) AND has_table_privilege(role, r.oid, p)
        GROUP BY role) x),
    'user_cols', (SELECT jsonb_agg(a.attname ORDER BY a.attname) FROM pg_attribute a
                  WHERE a.attrelid = r.oid AND a.attnum > 0 AND NOT a.attisdropped AND a.attname IN ('user_id','id','owner','owner_id'))
  )) AS v FROM rels r),
col_priv AS (
  SELECT jsonb_object_agg(k, v) AS v FROM (
    SELECT r.schema || '.' || r.name || '.' || a.attname || ':' || role AS k,
           (SELECT string_agg(p, ',' ORDER BY p) FROM unnest(ARRAY['SELECT','INSERT','UPDATE']) p
             WHERE has_column_privilege(role, r.oid, a.attnum, p)) AS v
    FROM rels r JOIN pg_attribute a ON a.attrelid = r.oid AND a.attnum > 0 AND NOT a.attisdropped
    CROSS JOIN unnest(ARRAY['anon','authenticated']) role
    WHERE r.relkind = 'r' AND r.schema = 'public'
      AND (r.name IN ('profiles','user_features','game_accounts','game_profile','game_ledger','account_deletions')
           OR r.name LIKE 'journal\_%' OR r.name = 'market_user_data' OR r.name LIKE 'notification%')
  ) x WHERE v IS NOT NULL),
policies AS (
  SELECT jsonb_object_agg(schemaname || '.' || tablename || '.' || policyname, jsonb_build_object(
    'cmd', cmd, 'roles', roles, 'permissive', permissive, 'using', qual, 'check', with_check)) AS v
  FROM pg_policies WHERE schemaname IN (SELECT nspname FROM app_schemas) OR schemaname = 'storage'),
funcs AS (
  SELECT jsonb_object_agg(n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')', jsonb_build_object(
    'secdef', p.prosecdef, 'config', p.proconfig, 'owner', pg_get_userbyid(p.proowner), 'lang', l.lanname,
    'body_md5', md5(coalesce(p.prosrc, '')),
    'exec', (SELECT string_agg(role, ',' ORDER BY role) FROM unnest(ARRAY['anon','authenticated','service_role','supabase_auth_admin']) role
             WHERE EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role) AND has_function_privilege(role, p.oid, 'EXECUTE'))
  )) AS v
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace JOIN pg_language l ON l.oid = p.prolang
  WHERE n.nspname IN (SELECT nspname FROM app_schemas)),
trig AS (
  SELECT jsonb_object_agg(n.nspname || '.' || c.relname || '.' || t.tgname,
    pf.proname || '|' || t.tgenabled::text || '|' || pg_get_triggerdef(t.oid)) AS v
  FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_proc pf ON pf.oid = t.tgfoid
  WHERE NOT t.tgisinternal AND (n.nspname IN (SELECT nspname FROM app_schemas) OR n.nspname = 'storage'
        OR (n.nspname = 'auth' AND c.relname = 'users'))),
fks AS (
  SELECT jsonb_object_agg(n.nspname || '.' || c.relname || '.' || con.conname, jsonb_build_object(
    'ref', fn.nspname || '.' || fc.relname, 'on_delete', con.confdeltype::text, 'def', pg_get_constraintdef(con.oid))) AS v
  FROM pg_constraint con JOIN pg_class c ON c.oid = con.conrelid JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_class fc ON fc.oid = con.confrelid JOIN pg_namespace fn ON fn.oid = fc.relnamespace
  WHERE con.contype = 'f' AND n.nspname IN (SELECT nspname FROM app_schemas)),
idx AS (
  SELECT jsonb_object_agg(schemaname || '.' || indexname, md5(indexdef)) AS v
  FROM pg_indexes WHERE schemaname IN (SELECT nspname FROM app_schemas)),
-- every table (any app schema) holding a person's rows, and whether the 0023 deletion guard covers it
deletion_cover AS (
  SELECT jsonb_object_agg(r.schema || '.' || r.name, jsonb_build_object(
    'col', a.attname,
    'guard', EXISTS (SELECT 1 FROM pg_trigger t JOIN pg_proc pf ON pf.oid = t.tgfoid
                     WHERE t.tgrelid = r.oid AND NOT t.tgisinternal AND pf.proname = 'account_deletion_guard'),
    'fk_cascade_auth_users', EXISTS (SELECT 1 FROM pg_constraint con WHERE con.conrelid = r.oid AND con.contype = 'f'
                     AND con.confdeltype = 'c' AND (con.confrelid = 'auth.users'::regclass
                       OR con.confrelid IN (SELECT oid FROM pg_class WHERE relname = 'profiles'))))) AS v
  FROM rels r JOIN pg_attribute a ON a.attrelid = r.oid AND a.attnum > 0 AND NOT a.attisdropped
  WHERE r.relkind IN ('r','p') AND r.schema <> 'storage'
    AND (a.attname = 'user_id' OR (r.name = 'profiles' AND a.attname = 'id'))),
buckets AS (
  SELECT coalesce(jsonb_object_agg(id, jsonb_build_object('public', public, 'size_limit', file_size_limit,
    'mime', allowed_mime_types)), '{}'::jsonb) AS v
  FROM storage.buckets),
roles AS (
  SELECT jsonb_object_agg(r.rolname, jsonb_build_object('login', r.rolcanlogin, 'bypassrls', r.rolbypassrls,
    'member_of', (SELECT jsonb_agg(g.rolname ORDER BY g.rolname) FROM pg_auth_members m JOIN pg_roles g ON g.oid = m.roleid WHERE m.member = r.oid),
    'members', (SELECT jsonb_agg(u.rolname ORDER BY u.rolname) FROM pg_auth_members m JOIN pg_roles u ON u.oid = m.member WHERE m.roleid = r.oid))) AS v
  FROM pg_roles r WHERE r.rolname IN ('anon','authenticated','service_role','supabase_auth_admin','game_economy_owner','game_migration_admin','authenticator')),
schema_priv AS (
  SELECT jsonb_object_agg(s.nspname || ':' || role, has_schema_privilege(role, s.oid, 'CREATE')) AS v
  FROM pg_namespace s CROSS JOIN unnest(ARRAY['anon','authenticated','game_economy_owner','game_migration_admin']) role
  WHERE s.nspname IN (SELECT nspname FROM app_schemas) AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role))
SELECT jsonb_build_object(
  'meta', jsonb_build_object('server_version', current_setting('server_version'), 'captured_at', now()),
  'app_schemas', (SELECT jsonb_agg(nspname ORDER BY nspname) FROM app_schemas),
  'extensions', (SELECT jsonb_object_agg(extname, extversion) FROM pg_extension),
  'migration_history', CASE WHEN to_regclass('supabase_migrations.schema_migrations') IS NULL THEN NULL
    ELSE query_to_xml('SELECT string_agg(version, '','' ORDER BY version) AS versions FROM supabase_migrations.schema_migrations', false, true, '')::text END,
  'tables', (SELECT v FROM tables), 'column_privileges', (SELECT v FROM col_priv), 'policies', (SELECT v FROM policies),
  'functions', (SELECT v FROM funcs), 'triggers', (SELECT v FROM trig), 'foreign_keys', (SELECT v FROM fks),
  'indexes', (SELECT v FROM idx), 'deletion_cover', (SELECT v FROM deletion_cover), 'buckets', (SELECT v FROM buckets),
  'roles', (SELECT v FROM roles), 'schema_create', (SELECT v FROM schema_priv)
) AS f0_snapshot;
