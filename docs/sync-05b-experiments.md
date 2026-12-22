# SYNC-05B — эксперименты на PostgreSQL 16.16 (приложение к `sync-05b-eligibility-proposal.md`)

**Назначение.** Подтвердить или опровергнуть свойства PostgreSQL, на которых стоит архитектура ревизии 3 (FIX-06…09). Это **синтетические** схемы в изолированном
локальном контейнере `postgres:16` (PostgreSQL 16.16) и in-memory PGlite с **реальными** миграциями репозитория. Ни одна удалённая база не использовалась, действующие миграции
0028–0030 не менялись, в репозиторий кода/CI/тестов ничего не добавлено — только этот документ. Скрипты воспроизводимы: контейнер `docker run -d --name sync05b-pg -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16`; `run.sh` — обёртка `docker exec -i sync05b-pg psql -U postgres -d "$1" -q -X`; `colpriv.mjs` — тот же скрипт E-AUD, ограниченный цепочкой Production и запросом `has_any_column_privilege`.

**Что это не доказывает.** Объектов 0031/0032 не существует; здесь проверены свойства PostgreSQL и каталог текущих миграций. Реальные RPC/helpers/политики проверят сценарии §12 основного документа.

| ID | Эксперимент | Файл/блок ниже |
|---|---|---|
| X1 | FIX-06: `TRUE → FALSE` при открытой транзакции писателя, архитектура ревизии 2 | «Фикстура», «X1–X4» |
| X2 | то же с `writer_history` + fence; удаление строки `user_features`; выключенный триггер | «X1–X4» |
| X3 | включение флага во время транзакции provisioner (fence ждёт) | «X1–X4» |
| X4 | fence отказывает для provisioned-аккаунта | «X1–X4» |
| M-1…M-7 | FIX-07: единый snapshot, `VOLATILE`/`STABLE`, динамический `EXECUTE`, lock/чтение (M-1 VOLATILE helper; M-2 STABLE; M-3 STABLE+dynamic EXECUTE+EXCEPTION; M-4 VOLATILE+dynamic; M-5 RPC из двух операторов; M-6 RPC из одного оператора + STABLE; M-7 lock и чтение раздельно/слитно) | «M» |
| C-1 | `ON CONFLICT` и sequence: 40 сессий × 3 вызова на UID | «C-1» |
| E-AUD | FIX-09: итоговые grants/политики/EXECUTE по реальным миграциям обеих цепочек (PGlite) | «E-AUD» |


### Фикстура: общая схема (имитирует 0004: `user_features`, `cloud_sync_enabled()` STABLE SECURITY DEFINER, RLS INSERT)

```sql
CREATE SCHEMA IF NOT EXISTS auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ select nullif(current_setting('app.uid',true),'')::uuid $$;
CREATE ROLE app NOLOGIN;
GRANT USAGE ON SCHEMA public, auth TO app;
GRANT EXECUTE ON FUNCTION auth.uid() TO app;
CREATE TABLE user_features(user_id uuid PRIMARY KEY, cloud_sync boolean NOT NULL DEFAULT false);
CREATE FUNCTION cloud_sync_enabled() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS
$$ SELECT COALESCE((SELECT cloud_sync FROM public.user_features WHERE user_id=auth.uid()),false) $$;
GRANT EXECUTE ON FUNCTION cloud_sync_enabled() TO app;
CREATE TABLE journal_trades(id serial PRIMARY KEY, user_id uuid NOT NULL DEFAULT auth.uid(), v text);
ALTER TABLE journal_trades ENABLE ROW LEVEL SECURITY;
CREATE POLICY ins ON journal_trades FOR INSERT TO app WITH CHECK (auth.uid()=user_id AND cloud_sync_enabled());
GRANT INSERT ON journal_trades TO app;
GRANT USAGE ON SEQUENCE journal_trades_id_seq TO app;
CREATE TABLE account_control(user_id uuid PRIMARY KEY, lifecycle text NOT NULL);
CREATE FUNCTION provision_key(u uuid) RETURNS bigint LANGUAGE sql IMMUTABLE AS $$ select hashtextextended('sync_provision:'||u::text,0) $$;
```

### Фикстура: fence, `writer_history`, `provision_v1`

```sql
CREATE TABLE writer_history(user_id uuid PRIMARY KEY, first_enabled_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE FUNCTION uf_fence() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock_shared(provision_key(NEW.user_id));
  INSERT INTO writer_history(user_id) VALUES (NEW.user_id) ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
CREATE TRIGGER uf_fence BEFORE INSERT OR UPDATE OF cloud_sync ON user_features FOR EACH ROW WHEN (NEW.cloud_sync) EXECUTE FUNCTION uf_fence();
CREATE FUNCTION provision_v1(u uuid, hold numeric DEFAULT 0) RETURNS text LANGUAGE plpgsql AS $$
DECLARE f boolean; t boolean; h boolean; g text;
BEGIN
  PERFORM pg_advisory_xact_lock(provision_key(u));
  SELECT COALESCE((SELECT cloud_sync FROM user_features WHERE user_id=u),false),
         EXISTS(SELECT 1 FROM journal_trades WHERE user_id=u),
         EXISTS(SELECT 1 FROM writer_history WHERE user_id=u),
         (SELECT tgenabled::text FROM pg_trigger WHERE tgrelid='user_features'::regclass AND tgname='uf_fence')
  INTO f,t,h,g;
  IF g IS DISTINCT FROM 'O' THEN RETURN 'undetermined(fence_not_enabled:'||COALESCE(g,'missing')||')'; END IF;
  IF h THEN RETURN 'legacy(writers_ever_enabled)'; END IF;
  IF f OR t THEN RETURN 'legacy(flag_or_trace)'; END IF;
  IF hold > 0 THEN PERFORM pg_sleep(hold); END IF;
  INSERT INTO account_control VALUES (u,'active') ON CONFLICT DO NOTHING;
  RETURN 'provisioned';
END $$;
```

### X1–X4: сценарий (bash, `docker exec … psql`)

```bash
#!/bin/bash
# FIX-06 synthetic experiments on PostgreSQL 16 (isolated container, no project database).
cd /d/AYRA/tmp/sync05b/pg
U1=11111111-1111-1111-1111-111111111111
newdb() { docker exec sync05b-pg psql -U postgres -qc "DROP DATABASE IF EXISTS $1" -c "CREATE DATABASE $1" 2>/dev/null; ./run.sh "$1" < common.sql 2>/dev/null; }
q() { ./run.sh "$1" | grep -v '^$\|row)\|^---\|?column?' | sed 's/^ *//'; }

echo "### X1  current design (flag gate + fence on enable only): TRUE -> FALSE while a writer transaction is open"
newdb x1
./run.sh x1 <<'SQL'
CREATE FUNCTION provision_v0(u uuid) RETURNS text LANGUAGE plpgsql AS $$
DECLARE f boolean; t boolean;
BEGIN
  PERFORM pg_advisory_xact_lock(provision_key(u));
  SELECT COALESCE((SELECT cloud_sync FROM user_features WHERE user_id=u),false), EXISTS(SELECT 1 FROM journal_trades WHERE user_id=u) INTO f,t;
  IF f OR t THEN RETURN 'legacy'; END IF;
  INSERT INTO account_control VALUES (u,'active') ON CONFLICT DO NOTHING;
  RETURN 'provisioned';
END $$;
INSERT INTO user_features VALUES ('11111111-1111-1111-1111-111111111111', true);
SQL
( q x1 <<'SQL'
SET ROLE app; SET app.uid='11111111-1111-1111-1111-111111111111';
BEGIN; INSERT INTO journal_trades(v) VALUES('in-flight'); SELECT 'W  t=0s  INSERT done (RLS saw cloud_sync=TRUE), transaction stays open'; SELECT pg_sleep(4); COMMIT; SELECT 'W  t=4s  COMMIT';
SQL
) &
sleep 1; q x1 <<'SQL'
UPDATE user_features SET cloud_sync=false WHERE user_id='11111111-1111-1111-1111-111111111111'; SELECT 'O  t=1s  cloud_sync set to FALSE, committed';
SQL
sleep 1; q x1 <<'SQL'
SELECT 'P  t=2s  provision_v0 -> ' || provision_v0('11111111-1111-1111-1111-111111111111');
SQL
wait; sleep 1
q x1 <<'SQL'
SELECT 'RESULT: account_control rows='||(SELECT count(*) FROM account_control)||', journal_trades rows='||(SELECT count(*) FROM journal_trades)||', cloud_sync='||(SELECT cloud_sync FROM user_features);
SQL

echo; echo "### X2  same race with writer_history + fence (+ row deleted, + trigger disabled)"
newdb x2; ./run.sh x2 < fence.sql
./run.sh x2 <<'SQL'
INSERT INTO user_features VALUES ('11111111-1111-1111-1111-111111111111', true);
SQL
( q x2 <<'SQL'
SET ROLE app; SET app.uid='11111111-1111-1111-1111-111111111111';
BEGIN; INSERT INTO journal_trades(v) VALUES('in-flight'); SELECT pg_sleep(4); COMMIT;
SQL
) >/dev/null &
sleep 1; ./run.sh x2 <<'SQL'
UPDATE user_features SET cloud_sync=false WHERE user_id='11111111-1111-1111-1111-111111111111';
SQL
sleep 1; q x2 <<'SQL'
SELECT 'P  (flag FALSE, writer transaction uncommitted) -> ' || provision_v1('11111111-1111-1111-1111-111111111111');
SQL
wait; sleep 1
q x2 <<'SQL'
SELECT 'RESULT: account_control rows='||(SELECT count(*) FROM account_control)||', journal_trades rows='||(SELECT count(*) FROM journal_trades)||', writer_history rows='||(SELECT count(*) FROM writer_history);
DELETE FROM user_features;
SELECT 'after DELETE of the user_features row -> '||provision_v1('11111111-1111-1111-1111-111111111111');
ALTER TABLE user_features DISABLE TRIGGER uf_fence;
SELECT 'fence trigger DISABLED (fresh uid) -> '||provision_v1('22222222-2222-2222-2222-222222222222');
ALTER TABLE user_features ENABLE TRIGGER uf_fence;
SELECT 'fence trigger ENABLED (fresh uid) -> '||provision_v1('22222222-2222-2222-2222-222222222222');
SQL

echo; echo "### X3  flag enable racing a provisioner transaction (fence waits; control already committed afterwards)"
newdb x3; ./run.sh x3 < fence.sql
( q x3 <<'SQL'
BEGIN; SELECT 'P  provision_v1 -> '||provision_v1('33333333-3333-3333-3333-333333333333', 3); COMMIT; SELECT 'P  COMMIT at '||to_char(clock_timestamp(),'SS.MS');
SQL
) &
sleep 1; q x3 <<'SQL'
SELECT 'O  enabling flag at '||to_char(clock_timestamp(),'SS.MS');
INSERT INTO user_features VALUES ('33333333-3333-3333-3333-333333333333', true);
SELECT 'O  enable returned at '||to_char(clock_timestamp(),'SS.MS');
SQL
wait

echo; echo "### X4  fence also refuses to enable writers for an already provisioned account"
newdb x4; ./run.sh x4 < fence.sql
./run.sh x4 <<'SQL'
CREATE OR REPLACE FUNCTION uf_fence() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock_shared(provision_key(NEW.user_id));
  IF EXISTS (SELECT 1 FROM account_control WHERE user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'sync_writers_forbidden_for_provisioned_account' USING ERRCODE='42501';
  END IF;
  INSERT INTO writer_history(user_id) VALUES (NEW.user_id) ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
SQL
( q x4 <<'SQL'
BEGIN; SELECT 'P  provision_v1 -> '||provision_v1('44444444-4444-4444-4444-444444444444', 3); COMMIT;
SQL
) &
sleep 1; ./run.sh x4 <<'SQL' 2>&1 | grep -E "ERROR" | sed 's/^/O  /'
INSERT INTO user_features VALUES ('44444444-4444-4444-4444-444444444444', true);
SQL
wait
q x4 <<'SQL'
SELECT 'RESULT: account_control rows='||(SELECT count(*) FROM account_control)||', user_features rows='||(SELECT count(*) FROM user_features)||', writer_history rows='||(SELECT count(*) FROM writer_history);
SQL
```

### X1–X4: вывод

```text
### X1  current design (flag gate + fence on enable only): TRUE -> FALSE while a writer transaction is open
O  t=1s  cloud_sync set to FALSE, committed
P  t=2s  provision_v0 -> provisioned
W  t=0s  INSERT done (RLS saw cloud_sync=TRUE), transaction stays open
pg_sleep 

W  t=4s  COMMIT
RESULT: account_control rows=1, journal_trades rows=1, cloud_sync=false

### X2  same race with writer_history + fence (+ row deleted, + trigger disabled)
P  (flag FALSE, writer transaction uncommitted) -> legacy(writers_ever_enabled)
RESULT: account_control rows=0, journal_trades rows=1, writer_history rows=1
after DELETE of the user_features row -> legacy(writers_ever_enabled)
fence trigger DISABLED (fresh uid) -> undetermined(fence_not_enabled:D)
fence trigger ENABLED (fresh uid) -> provisioned

### X3  flag enable racing a provisioner transaction (fence waits; control already committed afterwards)
P  provision_v1 -> provisioned
P  COMMIT at 33.700
O  enabling flag at 31.814
O  enable returned at 33.704

### X4  fence also refuses to enable writers for an already provisioned account
P  provision_v1 -> provisioned
O  ERROR:  sync_writers_forbidden_for_provisioned_account
RESULT: account_control rows=1, user_features rows=0, writer_history rows=0
```

### M: сценарий FIX-07

```bash
#!/bin/bash
cd /d/AYRA/tmp/sync05b/pg
docker exec sync05b-pg psql -U postgres -qc "DROP DATABASE IF EXISTS m1" -c "CREATE DATABASE m1" 2>/dev/null
./run.sh m1 <<'SQL'
CREATE TABLE ta(id int PRIMARY KEY, v text); CREATE TABLE tb(id int PRIMARY KEY, v text); CREATE TABLE marker(user_id int PRIMARY KEY);
INSERT INTO ta VALUES (1,'old'); INSERT INTO tb VALUES (1,'old');
-- helpers: same body, different volatility; all SECURITY DEFINER with SET search_path like the real RPC/helpers
CREATE FUNCTION h_vol()  RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$ BEGIN PERFORM pg_sleep(2); RETURN (SELECT v FROM public.tb WHERE id=1); END $$;
CREATE FUNCTION h_stb()  RETURNS text LANGUAGE plpgsql STABLE   SECURITY DEFINER SET search_path='' AS $$ BEGIN PERFORM pg_sleep(2); RETURN (SELECT v FROM public.tb WHERE id=1); END $$;
CREATE FUNCTION h_dyn()  RETURNS text LANGUAGE plpgsql STABLE   SECURITY DEFINER SET search_path='' AS $$
DECLARE r text; BEGIN PERFORM pg_sleep(2);
  BEGIN EXECUTE format('SELECT v FROM %s WHERE id=1', 'public.tb') INTO r; EXCEPTION WHEN OTHERS THEN r := 'unknown'; END;
  RETURN r; END $$;
CREATE FUNCTION h_dyn_vol() RETURNS text LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE r text; BEGIN PERFORM pg_sleep(2);
  BEGIN EXECUTE format('SELECT v FROM %s WHERE id=1', 'public.tb') INTO r; EXCEPTION WHEN OTHERS THEN r := 'unknown'; END;
  RETURN r; END $$;
-- an RPC: two statements vs one statement
CREATE FUNCTION rpc_two() RETURNS text LANGUAGE plpgsql VOLATILE AS $$ DECLARE a text; b text; BEGIN SELECT v INTO a FROM ta WHERE id=1; PERFORM pg_sleep(2); SELECT v INTO b FROM tb WHERE id=1; RETURN a||'/'||b; END $$;
CREATE FUNCTION rpc_one() RETURNS text LANGUAGE plpgsql VOLATILE AS $$ DECLARE r text; BEGIN SELECT (SELECT v FROM ta WHERE id=1)||'/'||h_stb() INTO r; RETURN r; END $$;
CREATE FUNCTION reset_ab() RETURNS void LANGUAGE sql AS $$ UPDATE ta SET v='old'; UPDATE tb SET v='old' $$;
SQL
run_case() { # label, reader SQL
  ./run.sh m1 <<< "SELECT reset_ab();" >/dev/null
  ( sleep 1; ./run.sh m1 <<< "BEGIN; UPDATE ta SET v='new'; UPDATE tb SET v='new'; COMMIT;" >/dev/null ) &
  printf '%-58s ' "$1"; ./run.sh m1 <<< "$2" | sed -n 3p | tr -d ' '
  wait
}
echo "(a,b) = ta read first, tb read later; a concurrent tx commits BOTH to 'new' between the reads. Consistent = old/old."
run_case "one statement, VOLATILE helper (negative test)"       "SELECT (SELECT v FROM ta WHERE id=1)||'/'||h_vol();"
run_case "one statement, STABLE helper"                          "SELECT (SELECT v FROM ta WHERE id=1)||'/'||h_stb();"
run_case "one statement, STABLE helper with dynamic EXECUTE"     "SELECT (SELECT v FROM ta WHERE id=1)||'/'||h_dyn();"
run_case "one statement, VOLATILE helper with dynamic EXECUTE"   "SELECT (SELECT v FROM ta WHERE id=1)||'/'||h_dyn_vol();"
run_case "RPC: two reading statements (negative test)"           "SELECT rpc_two();"
run_case "RPC: ONE reading statement + STABLE helper"            "SELECT rpc_one();"
echo
echo "--- lock then read (deletion marker): S1 holds exclusive lock + uncommitted marker for 3 s"
for variant in "separate statements" "merged statement"; do
  ./run.sh m1 <<< "DELETE FROM marker;" >/dev/null
  ( ./run.sh m1 <<< "BEGIN; SELECT pg_advisory_xact_lock(42); INSERT INTO marker VALUES (1); SELECT pg_sleep(3); COMMIT;" >/dev/null ) &
  sleep 0.7
  if [ "$variant" = "separate statements" ]; then
    ./run.sh m1 > /tmp/m1.out <<'SQL'
CREATE OR REPLACE FUNCTION rpc_sep() RETURNS text LANGUAGE plpgsql VOLATILE AS $$ DECLARE m boolean; BEGIN PERFORM pg_advisory_xact_lock_shared(42); SELECT EXISTS(SELECT 1 FROM marker WHERE user_id=1) INTO m; RETURN CASE WHEN m THEN 'blocked(deleted)' ELSE 'active' END; END $$;
SELECT rpc_sep();
SQL
  else
    ./run.sh m1 > /tmp/m1.out <<'SQL'
CREATE OR REPLACE FUNCTION rpc_merged() RETURNS text LANGUAGE plpgsql VOLATILE AS $$ DECLARE r text; BEGIN SELECT CASE WHEN (SELECT true FROM pg_advisory_xact_lock_shared(42) LIMIT 1) AND EXISTS(SELECT 1 FROM marker WHERE user_id=1) THEN 'blocked(deleted)' ELSE 'active' END INTO r; RETURN r; END $$;
SELECT rpc_merged();
SQL
  fi
  wait
  printf '%-24s -> %s\n' "$variant" "$(grep -E 'blocked|active' /tmp/m1.out | tr -d ' ')"
done
echo
echo "--- static: helper volatility catalogue"
./run.sh m1 <<< "SELECT proname, provolatile FROM pg_proc WHERE proname LIKE 'h\_%' ORDER BY 1;"
```

### M: вывод

```text
(a,b) = ta read first, tb read later; a concurrent tx commits BOTH to 'new' between the reads. Consistent = old/old.
one statement, VOLATILE helper (negative test)             old/new
one statement, STABLE helper                               old/old
one statement, STABLE helper with dynamic EXECUTE          old/old
one statement, VOLATILE helper with dynamic EXECUTE        old/new
RPC: two reading statements (negative test)                old/new
RPC: ONE reading statement + STABLE helper                 old/old

--- lock then read (deletion marker): S1 holds exclusive lock + uncommitted marker for 3 s
separate statements      -> blocked(deleted)
merged statement         -> active

--- static: helper volatility catalogue
  proname  | provolatile 
-----------+-------------
 h_dyn     | s
 h_dyn_vol | v
 h_stb     | s
 h_vol     | v
(4 rows)
```

### C-1: сценарий (pgbench 40 клиентов × 3)

```bash
#!/bin/bash
cd /d/AYRA/tmp/sync05b/pg
docker exec sync05b-pg psql -U postgres -qc "DROP DATABASE IF EXISTS c1" -c "CREATE DATABASE c1" 2>/dev/null
./run.sh c1 <<'SQL'
CREATE SEQUENCE epoch_seq;
CREATE TABLE account_control(user_id uuid PRIMARY KEY, epoch bigint NOT NULL DEFAULT nextval('epoch_seq'), lifecycle text NOT NULL);
CREATE TABLE provision_audit(user_id uuid PRIMARY KEY, at timestamptz NOT NULL DEFAULT clock_timestamp());
-- with the lock (design): existing control => replay before any INSERT
CREATE FUNCTION prov_locked(u uuid) RETURNS text LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('sync_provision:'||u::text,0));
  IF EXISTS (SELECT 1 FROM account_control WHERE user_id=u) THEN RETURN 'replay'; END IF;
  INSERT INTO account_control(user_id, lifecycle) VALUES (u,'active') ON CONFLICT (user_id) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 1 THEN INSERT INTO provision_audit(user_id) VALUES (u); RETURN 'created'; END IF;
  RETURN 'replay';
END $$;
-- without the lock (only the primary key): last line of defence
CREATE FUNCTION prov_pk_only(u uuid) RETURNS text LANGUAGE plpgsql AS $$
DECLARE n int;
BEGIN
  INSERT INTO account_control(user_id, lifecycle) VALUES (u,'active') ON CONFLICT (user_id) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 1 THEN INSERT INTO provision_audit(user_id) VALUES (u) ON CONFLICT DO NOTHING; RETURN 'created'; END IF;
  RETURN 'replay';
END $$;
SQL
echo "SELECT prov_locked('aaaaaaaa-0000-0000-0000-000000000001');" > pb_locked.sql
echo "SELECT prov_pk_only('bbbbbbbb-0000-0000-0000-000000000002');" > pb_pk.sql
docker cp pb_locked.sql sync05b-pg:/tmp/pb_locked.sql; docker cp pb_pk.sql sync05b-pg:/tmp/pb_pk.sql
docker exec sync05b-pg pgbench -U postgres -d c1 -c 40 -j 8 -t 3 -n -f /tmp/pb_locked.sql 2>&1 | grep -E "actually processed|failed|ERROR"
docker exec sync05b-pg pgbench -U postgres -d c1 -c 40 -j 8 -t 3 -n -f /tmp/pb_pk.sql 2>&1 | grep -E "actually processed|failed|ERROR"
./run.sh c1 <<'SQL'
SELECT 'locked  uid: control='||(SELECT count(*) FROM account_control WHERE user_id::text LIKE 'aaaa%')||' audit='||(SELECT count(*) FROM provision_audit WHERE user_id::text LIKE 'aaaa%')||' epoch='||(SELECT epoch FROM account_control WHERE user_id::text LIKE 'aaaa%');
SELECT 'pk-only uid: control='||(SELECT count(*) FROM account_control WHERE user_id::text LIKE 'bbbb%')||' audit='||(SELECT count(*) FROM provision_audit WHERE user_id::text LIKE 'bbbb%')||' epoch='||(SELECT epoch FROM account_control WHERE user_id::text LIKE 'bbbb%');
SELECT 'sequence last_value='||last_value||' (rows committed: '||(SELECT count(*) FROM account_control)||') -> gaps from ON CONFLICT: '||(last_value-(SELECT count(*) FROM account_control)) FROM epoch_seq;
SQL
```

### C-1: вывод

```text
number of transactions actually processed: 120/120
number of failed transactions: 0 (0.000%)
number of transactions actually processed: 120/120
number of failed transactions: 0 (0.000%)
 locked  uid: control=1 audit=1 epoch=1
 pk-only uid: control=1 audit=1 epoch=3
 sequence last_value=121 (rows committed: 2) -> gaps from ON CONFLICT: 119
```

### E-AUD: скрипт (Node + PGlite, применяет обе цепочки целиком и читает каталоги)

```js
import { readFileSync, readdirSync } from "node:fs";
import { createRequire } from "node:module";
const repo = "D:/AYRA/workspace/ayra_trading-claude/";
const require = createRequire(repo + "package.json");
const { PGlite } = await import("file:///" + require.resolve("@electric-sql/pglite").replace(/\\/g, "/"));
const src = readFileSync(repo + "scripts/test-migrations.mjs", "utf8");
const grab = (name) => new RegExp("const " + name + " = `([\\s\\S]*?)`;").exec(src)[1];
const STUB = grab("STUB"), STORAGE = grab("STORAGE_STUB"), DEFAULTS = grab("SUPABASE_DEFAULTS");
const read = (p) => readFileSync(repo + p, "utf8").replace(/CREATE EXTENSION IF NOT EXISTS "uuid-ossp";/, "");
const PROD = ["migrations/0001_init","migrations/0002_profile_defaults","migrations/0003_nickname_cooldown","migrations/0004_journal_sync","migrations/0005_journal_attachments","migrations/0008_market_sync","migrations/0009_market_feeds","migrations/0010_market_feeds_sources","migrations/0011_notifications","migrations/0012_market_event_integrity","migrations/0013_market_release_checks","review/0014_ons_request_budget","migrations/0017_watchlist_meta","review/0025_journal_personal_risk"];
const later = readdirSync(repo + "supabase/migrations").filter(f => /^\d{4}_.*\.sql$/.test(f) && !f.endsWith(".down.sql") && Number(f.slice(0,4)) >= 27).map(f => "migrations/" + f.slice(0,-4)).sort();
const FUTURE = [...PROD, "migrations/0026_age_group_rpc_only", "migrations/0023_account_deletion", "migrations/0024_account_deletion_reauth", ...later];
const allNum = readdirSync(repo + "supabase/migrations").filter(f => /^\d{4}_.*\.sql$/.test(f) && !f.endsWith(".down.sql")).sort().map(f => "migrations/" + f.slice(0,-4));
const chains = { "Production-future (C)": FUTURE, "Full Q4 (Q)": allNum };
const TRACE_RE = /^(journal_(accounts|trades|strategies|no_trades|day_plans|week_plans|notes|import_batches|settings|attachments)|market_user_data|game_(accounts|profile|ledger|source_claims|days|imports|reconciliations|legacy_reviews|migration_audit|migration_windows|achievements)|heads|objects|operations)$/;
const ROLES = ["anon", "authenticated", "service_role"];
for (const [label, chain] of Object.entries(chains)) {
  const db = new PGlite(); await db.exec(STUB); await db.exec(STORAGE); await db.exec(DEFAULTS);
  let failed = null;
  for (const f of chain) { try { await db.exec(read("supabase/" + f + ".sql")); } catch (e) { failed = f + ": " + e.message.slice(0, 160); break; } }
  console.log("\n=== " + label + " - " + chain.length + " files" + (failed ? " - STOPPED AT " + failed : " - applied"));
  const tabs = (await db.query("SELECT n.nspname s, c.relname t FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relkind='r' AND n.nspname IN ('public','risk_internal') ORDER BY 1,2")).rows.filter(r => TRACE_RE.test(r.t));
  console.log("trace tables present: " + tabs.map(r => r.s + "." + r.t).join(", "));
  console.log("-- direct table privileges of API roles and the gating policy");
  for (const r of tabs) {
    const q = "SELECT " + ROLES.map(ro => "has_table_privilege('" + ro + "','" + r.s + "." + r.t + "','INSERT') AS i_" + ro + ", has_table_privilege('" + ro + "','" + r.s + "." + r.t + "','UPDATE') AS u_" + ro).join(", ");
    const p = (await db.query(q)).rows[0];
    const pol = (await db.query("SELECT policyname, cmd, roles::text, COALESCE(with_check,'') wc, COALESCE(qual,'') q FROM pg_policies WHERE schemaname=$1 AND tablename=$2 AND cmd IN ('INSERT','UPDATE','ALL')", [r.s, r.t])).rows;
    const gated = pol.map(x => (x.wc + x.q).includes("cloud_sync_enabled") ? "cloud_sync_enabled" : (x.wc + x.q).includes("game_sync") ? "game_sync" : "UNGATED:" + x.policyname + "/" + x.cmd + "/" + x.roles);
    const rls = (await db.query("SELECT relrowsecurity FROM pg_class WHERE oid=$1::regclass", [r.s + "." + r.t])).rows[0].relrowsecurity;
    const b = (v) => (v ? 1 : 0);
    console.log((r.s + "." + r.t).padEnd(34) + " rls=" + rls + " ins[anon/auth/svc]=" + b(p.i_anon) + "/" + b(p.i_authenticated) + "/" + b(p.i_service_role) + " upd=" + b(p.u_anon) + "/" + b(p.u_authenticated) + "/" + b(p.u_service_role) + " policies=[" + (gated.join(",") || "none") + "]");
  }
  console.log("-- functions EXECUTE-able by an API role that write a trace table");
  const fn = (await db.query("SELECT n.nspname s, p.proname, pg_get_function_identity_arguments(p.oid) a, p.prosecdef sd, p.prosrc src, has_function_privilege('anon',p.oid,'EXECUTE') ea, has_function_privilege('authenticated',p.oid,'EXECUTE') eau, has_function_privilege('service_role',p.oid,'EXECUTE') esr FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('public','risk_internal') AND p.prokind='f' AND (has_function_privilege('anon',p.oid,'EXECUTE') OR has_function_privilege('authenticated',p.oid,'EXECUTE') OR has_function_privilege('service_role',p.oid,'EXECUTE')) ORDER BY 1,2")).rows;
  const writeRe = /(INSERT\s+INTO|UPDATE|MERGE\s+INTO)\s+(public\.|risk_internal\.)?(journal_[a-z_]+|market_user_data|game_(accounts|profile|ledger|source_claims|days|imports|reconciliations|legacy_reviews|migration_audit|migration_windows|achievements)|heads|objects|operations)\b/i;
  for (const f of fn) {
    const m = writeRe.exec(f.src); if (!m) continue;
    const gate = /cloud_sync/.test(f.src) ? "cloud_sync" : /game_sync/.test(f.src) ? "game_sync" : /game_session_check|game_lock_account/.test(f.src) ? "session/state" : "NO FLAG";
    const b = (v) => (v ? 1 : 0);
    console.log((f.s + "." + f.proname + "(" + f.a + ")").slice(0, 80).padEnd(80) + " definer=" + b(f.sd) + " exec[anon/auth/svc]=" + b(f.ea) + "/" + b(f.eau) + "/" + b(f.esr) + " writes=" + m[3] + " gate=" + gate);
  }
  const st = (await db.query("SELECT policyname, cmd, roles::text, with_check FROM pg_policies WHERE schemaname='storage' AND tablename='objects' AND cmd IN ('INSERT','UPDATE','ALL')")).rows;
  console.log("-- storage.objects write policies: " + st.map(x => x.policyname + "[" + x.cmd + "] gated=" + (x.with_check || "").includes("cloud_sync_enabled")).join("; "));
  const roles = (await db.query("SELECT rolname, rolcanlogin FROM pg_roles WHERE rolname IN ('game_migration_admin','game_economy_owner')")).rows;
  console.log("-- Q4 admin roles: " + roles.map(r => r.rolname + " login=" + r.rolcanlogin).join(", "));
  await db.close();
}
```

### E-AUD: вывод (строки обрезаны до 250 символов)

```text

=== Production-future (C) - 21 files - applied
trace tables present: public.journal_accounts, public.journal_attachments, public.journal_day_plans, public.journal_import_batches, public.journal_no_trades, public.journal_notes, public.journal_settings, public.journal_strategies, public.journal_tra
-- direct table privileges of API roles and the gating policy
public.journal_accounts            rls=true ins[anon/auth/svc]=0/0/1 upd=0/0/1 policies=[cloud_sync_enabled,cloud_sync_enabled]
public.journal_attachments         rls=true ins[anon/auth/svc]=0/0/1 upd=0/0/1 policies=[cloud_sync_enabled,cloud_sync_enabled]
public.journal_day_plans           rls=true ins[anon/auth/svc]=0/0/1 upd=0/0/1 policies=[cloud_sync_enabled,cloud_sync_enabled]
public.journal_import_batches      rls=true ins[anon/auth/svc]=0/0/1 upd=0/0/1 policies=[cloud_sync_enabled,cloud_sync_enabled]
public.journal_no_trades           rls=true ins[anon/auth/svc]=0/0/1 upd=0/0/1 policies=[cloud_sync_enabled,cloud_sync_enabled]
public.journal_notes               rls=true ins[anon/auth/svc]=0/0/1 upd=0/0/1 policies=[cloud_sync_enabled,cloud_sync_enabled]
public.journal_settings            rls=true ins[anon/auth/svc]=0/0/1 upd=0/0/1 policies=[cloud_sync_enabled,cloud_sync_enabled]
public.journal_strategies          rls=true ins[anon/auth/svc]=0/0/1 upd=0/0/1 policies=[cloud_sync_enabled,cloud_sync_enabled]
public.journal_trades              rls=true ins[anon/auth/svc]=0/0/1 upd=0/0/1 policies=[cloud_sync_enabled,cloud_sync_enabled]
public.journal_week_plans          rls=true ins[anon/auth/svc]=0/0/1 upd=0/0/1 policies=[cloud_sync_enabled,cloud_sync_enabled]
public.market_user_data            rls=true ins[anon/auth/svc]=0/0/1 upd=0/0/1 policies=[cloud_sync_enabled,cloud_sync_enabled]
risk_internal.heads                rls=true ins[anon/auth/svc]=0/0/0 upd=0/0/0 policies=[none]
risk_internal.objects              rls=true ins[anon/auth/svc]=0/0/0 upd=0/0/0 policies=[none]
risk_internal.operations           rls=true ins[anon/auth/svc]=0/0/0 upd=0/0/0 policies=[none]
-- functions EXECUTE-able by an API role that write a trace table
public.journal_risk_cas(p_expected_revision bigint, p_operation_id uuid, p_chang definer=1 exec[anon/auth/svc]=0/1/0 writes=heads gate=cloud_sync
-- storage.objects write policies: journal_attachments_files_insert[INSERT] gated=true
-- Q4 admin roles: 

=== Full Q4 (Q) - 27 files - applied
trace tables present: public.game_accounts, public.game_achievements, public.game_days, public.game_imports, public.game_ledger, public.game_legacy_reviews, public.game_migration_audit, public.game_migration_windows, public.game_profile, public.game_
-- direct table privileges of API roles and the gating policy
public.game_accounts               rls=true ins[anon/auth/svc]=0/0/0 upd=0/0/0 policies=[none]
public.game_achievements           rls=true ins[anon/auth/svc]=0/0/0 upd=0/0/0 policies=[none]
public.game_days                   rls=true ins[anon/auth/svc]=0/0/0 upd=0/0/0 policies=[none]
public.game_imports                rls=true ins[anon/auth/svc]=0/0/0 upd=0/0/0 policies=[none]
public.game_ledger                 rls=true ins[anon/auth/svc]=0/0/0 upd=0/0/0 policies=[none]
public.game_legacy_reviews         rls=true ins[anon/auth/svc]=0/0/0 upd=0/0/0 policies=[none]
public.game_migration_audit        rls=true ins[anon/auth/svc]=0/0/0 upd=0/0/0 policies=[none]
public.game_migration_windows      rls=true ins[anon/auth/svc]=0/0/0 upd=0/0/0 policies=[none]
public.game_profile                rls=true ins[anon/auth/svc]=0/0/0 upd=0/0/0 policies=[none]
public.game_reconciliations        rls=true ins[anon/auth/svc]=0/0/0 upd=0/0/0 policies=[none]
public.game_source_claims          rls=true ins[anon/auth/svc]=0/0/0 upd=0/0/0 policies=[none]
public.journal_accounts            rls=true ins[anon/auth/svc]=0/0/1 upd=0/0/1 policies=[cloud_sync_enabled,cloud_sync_enabled]
public.journal_attachments         rls=true ins[anon/auth/svc]=0/0/1 upd=0/0/1 policies=[cloud_sync_enabled,cloud_sync_enabled]
public.journal_day_plans           rls=true ins[anon/auth/svc]=0/0/1 upd=0/0/1 policies=[UNGATED:journal_day_plans_game_owner_lock/UPDATE/{game_economy_owner},cloud_sync_enabled,cloud_sync_enabled]
public.journal_import_batches      rls=true ins[anon/auth/svc]=0/0/1 upd=0/0/1 policies=[cloud_sync_enabled,cloud_sync_enabled]
public.journal_no_trades           rls=true ins[anon/auth/svc]=0/0/1 upd=0/0/1 policies=[cloud_sync_enabled,cloud_sync_enabled,UNGATED:journal_no_trades_game_owner_lock/UPDATE/{game_economy_owner}]
public.journal_notes               rls=true ins[anon/auth/svc]=0/0/1 upd=0/0/1 policies=[cloud_sync_enabled,cloud_sync_enabled,UNGATED:journal_notes_game_owner_lock/UPDATE/{game_economy_owner}]
public.journal_settings            rls=true ins[anon/auth/svc]=0/0/1 upd=0/0/1 policies=[cloud_sync_enabled,cloud_sync_enabled]
public.journal_strategies          rls=true ins[anon/auth/svc]=0/0/1 upd=0/0/1 policies=[cloud_sync_enabled,cloud_sync_enabled]
public.journal_trades              rls=true ins[anon/auth/svc]=0/0/1 upd=0/0/1 policies=[cloud_sync_enabled,cloud_sync_enabled,UNGATED:journal_trades_game_owner_lock/UPDATE/{game_economy_owner}]
public.journal_week_plans          rls=true ins[anon/auth/svc]=0/0/1 upd=0/0/1 policies=[cloud_sync_enabled,cloud_sync_enabled,UNGATED:journal_week_plans_game_owner_lock/UPDATE/{game_economy_owner}]
public.market_user_data            rls=true ins[anon/auth/svc]=0/0/1 upd=0/0/1 policies=[cloud_sync_enabled,cloud_sync_enabled]
-- functions EXECUTE-able by an API role that write a trace table
public.game_import_snapshot(p_user uuid, p_session uuid, p_iat bigint, p_claim t definer=1 exec[anon/auth/svc]=0/0/1 writes=game_accounts gate=session/state
public.game_rebuild_profile(p_user uuid)                                         definer=1 exec[anon/auth/svc]=0/0/1 writes=game_profile gate=NO FLAG
-- storage.objects write policies: journal_attachments_files_insert[INSERT] gated=true
-- Q4 admin roles: game_economy_owner login=false, game_migration_admin login=false
```

### E-AUD: column-level права `authenticated` (цепочка Production-будущая)

```text
journal_accounts         authenticated: insert(any col)=1 update(any col)=1 delete=0
journal_attachments      authenticated: insert(any col)=1 update(any col)=1 delete=0
journal_day_plans        authenticated: insert(any col)=1 update(any col)=1 delete=0
journal_import_batches   authenticated: insert(any col)=1 update(any col)=1 delete=0
journal_limits           authenticated: insert(any col)=0 update(any col)=0 delete=0
journal_no_trades        authenticated: insert(any col)=1 update(any col)=1 delete=0
journal_notes            authenticated: insert(any col)=1 update(any col)=1 delete=0
journal_settings         authenticated: insert(any col)=1 update(any col)=1 delete=0
journal_strategies       authenticated: insert(any col)=1 update(any col)=1 delete=0
journal_trades           authenticated: insert(any col)=1 update(any col)=1 delete=0
journal_week_plans       authenticated: insert(any col)=1 update(any col)=1 delete=0
market_user_data         authenticated: insert(any col)=1 update(any col)=1 delete=0
```

