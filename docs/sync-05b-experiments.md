# SYNC-05B — эксперименты на PostgreSQL 16.16 (приложение к `sync-05b-eligibility-proposal.md`)

**Назначение.** Подтвердить или опровергнуть свойства PostgreSQL, на которых стоит архитектура ревизии 3 (FIX-06…09). Это **синтетические** схемы в изолированном
локальном контейнере `postgres:16` (PostgreSQL 16.16) и in-memory PGlite с **реальными** миграциями репозитория. Ни одна удалённая база не использовалась, действующие миграции
0028–0030 не менялись, в репозиторий кода/CI/тестов ничего не добавлено — только этот документ. Скрипты воспроизводимы: контейнер `docker run -d -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16`.

**Что это не доказывает.** Объектов 0031/0032 не существует; здесь проверены свойства PostgreSQL и каталог текущих миграций. Реальные RPC/helpers/политики проверят сценарии §12 основного документа.

| ID | Эксперимент | Файл/блок ниже |
|---|---|---|
| X1 | FIX-06: `TRUE → FALSE` при открытой транзакции писателя, архитектура ревизии 2 | «Фикстура», «X1–X4» |
| X2 | то же с `writer_history` + fence; удаление строки `user_features`; выключенный триггер | «X1–X4» |
| X3 | включение флага во время транзакции provisioner (fence ждёт) | «X1–X4» |
| X4 | fence отказывает для provisioned-аккаунта | «X1–X4» |
| M-1…M-7 | FIX-07: единый snapshot, `VOLATILE`/`STABLE`, динамический `EXECUTE`, lock/чтение (M-1 VOLATILE helper; M-2 STABLE; M-3 STABLE+dynamic EXECUTE+EXCEPTION; M-4 VOLATILE+dynamic; M-5 RPC из двух операторов; M-6 RPC из одного оператора + STABLE; M-7 lock и чтение раздельно/слитно) | «M» |
| C-1 | `ON CONFLICT` и sequence: 40 сессий × 3 вызова на UID | «C-1» |
| D-1…D-4 | Порядок блокировок fence-триггера вместе с `account_deletion_begin` и provisioner: детерминированная схема из трёх сессий (D-1/D-2) и нагрузка pgbench (D-3/D-4) | «D», «D-3/D-4» |
| E-AUD | FIX-09: итоговые grants/политики/EXECUTE по реальным миграциям обеих цепочек (PGlite) | «E-AUD» |
| E-AUD-2 | FIX-09: граф вызовов функций API-ролей до записей в таблицы следов (PGlite, статический разбор тел функций) | «E-AUD-2» |
| F-1 | FIX-10: восемь шагов ревью на контракте ревизии 3 (`tgenabled='O'` сейчас) — **RED** | «F» |
| F-2, F-2b, F-2c | FIX-10: те же шаги на контракте ревизии 4 (эпоха + отпечаток каталога + `ENABLE ALWAYS`), повторные включения, DISABLE+ENABLE в одной транзакции, no-op замена функции, переустановка | «F» |
| F-3 | FIX-10: xmin/oid строк `pg_trigger`/`pg_proc` при DISABLE/ENABLE/no-op/`VACUUM FREEZE`/`VACUUM FULL`/`CREATE OR REPLACE` | «F» |
| F-4 | FIX-10: `session_replication_role=replica` для триггера `O` и `A`; право установки параметра | «F» |
| F-5 | FIX-10: переустановка во время разрыва ждёт открытую запись флага | «F» |
| F-6 | FIX-10: rollback (down) и reapply миграции fence | «F» |
| G-1…G-7 | FIX-12: control/audit — конкурентная control другим путём (commit/rollback), потеря ACK, control без audit, audit без control, расхождение project, параллельный audit | «G» |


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
q() { ./run.sh "$1" | grep --line-buffered -v '^$\|row)\|^---\|?column?\|pg_sleep' | sed -u 's/^ *//'; }

[ -z "$ONLY" -o "$ONLY" = x1 ] && echo "### X1  current design (flag gate + fence on enable only): TRUE -> FALSE while a writer transaction is open"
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
BEGIN; INSERT INTO journal_trades(v) VALUES('in-flight'); SELECT 'W  '||to_char(clock_timestamp(),'SS.MS')||'  INSERT done (RLS saw cloud_sync=TRUE), transaction stays open, xid='||txid_current_if_assigned(); SELECT pg_sleep(4); COMMIT; SELECT 'W  '||to_char(clock_timestamp(),'SS.MS')||'  COMMIT';
SQL
) &
sleep 1; q x1 <<'SQL'
UPDATE user_features SET cloud_sync=false WHERE user_id='11111111-1111-1111-1111-111111111111'; SELECT 'O  '||to_char(clock_timestamp(),'SS.MS')||'  cloud_sync set to FALSE, committed';
SQL
sleep 1; q x1 <<'SQL'
SELECT 'P  '||to_char(clock_timestamp(),'SS.MS')||'  open transactions holding an xid (writer W): '||(SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND backend_xid IS NOT NULL AND pid<>pg_backend_pid());
SELECT 'P  '||to_char(clock_timestamp(),'SS.MS')||'  provision_v0 -> ' || provision_v0('11111111-1111-1111-1111-111111111111');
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

### X1–X4: вывод (сырой; метки `SS.MS` — серверное `clock_timestamp()`; X1 — в порядке получения, `xid=763` и счётчик открытых транзакций с xid показывают, что транзакция писателя W открыта в момент проверки provisioner)

```text
### X1  current design (flag gate + fence on enable only): TRUE -> FALSE while a writer transaction is open
W  42.525  INSERT done (RLS saw cloud_sync=TRUE), transaction stays open, xid=763
O  43.565  cloud_sync set to FALSE, committed
P  44.867  open transactions holding an xid (writer W): 1
P  44.868  provision_v0 -> provisioned

W  46.545  COMMIT
RESULT: account_control rows=1, journal_trades rows=1, cloud_sync=false

### X2  same race with writer_history + fence (+ row deleted, + trigger disabled)
P  (flag FALSE, writer transaction uncommitted) -> legacy(writers_ever_enabled)
RESULT: account_control rows=0, journal_trades rows=1, writer_history rows=1
after DELETE of the user_features row -> legacy(writers_ever_enabled)
fence trigger DISABLED (fresh uid) -> undetermined(fence_not_enabled:D)
fence trigger ENABLED (fresh uid) -> provisioned

### X3  flag enable racing a provisioner transaction (fence waits; control already committed afterwards)
O  enabling flag at 57.028
P  provision_v1 -> provisioned
P  COMMIT at 59.074
O  enable returned at 59.075

### X4  fence also refuses to enable writers for an already provisioned account
P  provision_v1 -> provisioned
O  ERROR:  sync_writers_forbidden_for_provisioned_account
RESULT: account_control rows=1, user_features rows=0, writer_history rows=0
```

### D-1/D-2: порядок блокировок fence (три сессии, расписание по абсолютному времени контейнера)

```bash
#!/bin/bash
cd /d/AYRA/tmp/sync05b/pg
export MSYS_NO_PATHCONV=1
ORDER=${1:-wrong}
T0=$(docker exec sync05b-pg date +%s.%N | awk '{printf "%.3f", $1+5}')
w() { echo "SELECT pg_sleep(GREATEST(0, $T0 + $1 - extract(epoch from clock_timestamp())));"; }
if [ "$ORDER" = wrong ]; then
  F1="SELECT 'F got provS at '||to_char(clock_timestamp(),'SS.MS') FROM pg_advisory_xact_lock_shared(prov_key(1)); SELECT pg_sleep(3); SELECT 'F wants delS at '||to_char(clock_timestamp(),'SS.MS'); SELECT pg_advisory_xact_lock_shared(del_key(1));"
else
  F1="SELECT 'F got delS at '||to_char(clock_timestamp(),'SS.MS') FROM pg_advisory_xact_lock_shared(del_key(1)); SELECT pg_sleep(3); SELECT 'F wants provS at '||to_char(clock_timestamp(),'SS.MS'); SELECT pg_advisory_xact_lock_shared(prov_key(1));"
fi
( ./run.sh d1 <<< "SET deadlock_timeout='200ms'; $(w 0) BEGIN; $F1 COMMIT; SELECT 'F done '||to_char(clock_timestamp(),'SS.MS');" 2>&1 | grep -E "^ [FPD] |ERROR|deadlock" ) &
( ./run.sh d1 <<< "SET deadlock_timeout='200ms'; $(w 0.5) BEGIN; SELECT 'P got delS at '||to_char(clock_timestamp(),'SS.MS') FROM pg_advisory_xact_lock_shared(del_key(1)); SELECT pg_sleep(1); SELECT 'P wants provX at '||to_char(clock_timestamp(),'SS.MS'); SELECT pg_advisory_xact_lock(prov_key(1)); COMMIT; SELECT 'P done '||to_char(clock_timestamp(),'SS.MS');" 2>&1 | grep -E "^ [FPD] |ERROR|deadlock" ) &
( ./run.sh d1 <<< "SET deadlock_timeout='200ms'; $(w 1) BEGIN; SELECT 'D wants delX at '||to_char(clock_timestamp(),'SS.MS'); SELECT pg_advisory_xact_lock(del_key(1)); COMMIT; SELECT 'D done '||to_char(clock_timestamp(),'SS.MS');" 2>&1 | grep -E "^ [FPD] |ERROR|deadlock" ) &
wait
```

### D-1/D-2: вывод (сырой; метки `SS.MS` — `clock_timestamp()` на сервере; в WRONG запрос F ждёт `deadlock_timeout`=200 мс: 18.496 → 18.698)

```text
--- fence order provision(S) -> deletion(S)  [WRONG]
 D wants delX at 16.493
 D done 18.698
 F got provS at 15.492
 F wants delS at 18.496
 F done 18.698
 P got delS at 15.992
 P wants provX at 16.994
 P done 18.698
--- fence order deletion(S) -> provision(S)  [RIGHT]
 P got delS at 24.572
 P wants provX at 25.573
 P done 25.574
 D wants delX at 25.070
 D done 27.075
 F got delS at 24.070
 F wants provS at 27.074
 F done 27.075
```

### D-3/D-4: нагрузка pgbench (единый порядок / обратный порядок fence)

```bash
#!/bin/bash
cd /d/AYRA/tmp/sync05b/pg; export MSYS_NO_PATHCONV=1
echo "D-3  stress, right order everywhere: 3 transaction kinds, 4 users, 16 clients, 20 s"
cat > ./s_prov.sql <<'SQL'
\set u random(1,4)
BEGIN;
SELECT pg_advisory_xact_lock_shared(del_key(:u));
SELECT pg_sleep(0.005);
SELECT pg_advisory_xact_lock(prov_key(:u));
COMMIT;
SQL
cat > ./s_del.sql <<'SQL'
\set u random(1,4)
BEGIN;
SELECT pg_advisory_xact_lock(del_key(:u));
COMMIT;
SQL
cat > ./s_fence.sql <<'SQL'
\set u random(1,4)
BEGIN;
SELECT pg_advisory_xact_lock_shared(del_key(:u));
SELECT pg_sleep(0.005);
SELECT pg_advisory_xact_lock_shared(prov_key(:u));
COMMIT;
SQL
for f in s_prov s_del s_fence; do docker cp ./$f.sql sync05b-pg:/tmp/$f.sql; done
docker exec sync05b-pg pgbench -U postgres -d d1 -n -c 16 -j 4 -T 20 -f /tmp/s_prov.sql@4 -f /tmp/s_del.sql@1 -f /tmp/s_fence.sql@4 2>&1 | grep -E "actually processed|failed|deadlock|ERROR"
echo "D-4  same stress with the WRONG fence order"
cat > ./s_fence_w.sql <<'SQL'
\set u random(1,4)
BEGIN;
SELECT pg_advisory_xact_lock_shared(prov_key(:u));
SELECT pg_sleep(0.005);
SELECT pg_advisory_xact_lock_shared(del_key(:u));
COMMIT;
SQL
docker cp ./s_fence_w.sql sync05b-pg:/tmp/s_fence_w.sql
docker exec sync05b-pg psql -U postgres -qc "ALTER SYSTEM SET deadlock_timeout='100ms'" -c "SELECT pg_reload_conf()" >/dev/null
docker exec sync05b-pg pgbench -U postgres -d d1 -n -c 16 -j 4 -T 20 -f /tmp/s_prov.sql@4 -f /tmp/s_del.sql@1 -f /tmp/s_fence_w.sql@4 2>&1 | grep -E "actually processed|failed|deadlock|ERROR" | sort | uniq -c | sort -rn | head -4
```

### D-3/D-4: вывод (D-3: `deadlock_timeout` по умолчанию 1 с; D-4: 100 мс)

```text
D-3  stress, right order everywhere: 3 transaction kinds, 4 users, 16 clients, 20 s
number of transactions actually processed: 41257
number of failed transactions: 0 (0.000%)
 - number of failed transactions: 0 (0.000%)
 - number of failed transactions: 0 (0.000%)
 - number of failed transactions: 0 (0.000%)
D-4  same stress with the WRONG fence order
      3  - number of failed transactions: 0 (0.000%)
      1 number of transactions actually processed: 8265
      1 number of failed transactions: 0 (0.000%)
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

### E-AUD-2: скрипт графа вызовов

```js
// E-AUD-2: transitive writers. For every function an API role can EXECUTE (anon / authenticated / service_role), follow calls to other
// functions of public / risk_internal found in the body (regex on prosrc, resolved by name against pg_proc) and report every reachable INSERT/UPDATE
// on a trace table, with the gate patterns seen in the entry point and on the path. Static analysis of the catalog, not a proof.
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
const TRACE = "journal_[a-z_]+|market_user_data|game_(?:accounts|profile|ledger|source_claims|days|imports|reconciliations|legacy_reviews|migration_audit|migration_windows|achievements)|heads|objects|operations";
const WRITE = new RegExp("(?:INSERT\\s+INTO|UPDATE|MERGE\\s+INTO)\\s+(?:public\\.|risk_internal\\.)?(" + TRACE + ")\\b", "gi");
const GATES = [["cloud_sync", /cloud_sync/], ["game_sync", /game_sync/], ["game_session_check", /game_session_check/], ["game_lock_account", /game_lock_account/], ["state_check", /v_state|state\s*(?:NOT\s+IN|IN|=|<>)/i]];
for (const [label, chain] of Object.entries({ "Production-future (C)": FUTURE, "Full Q4 (Q)": allNum })) {
  const db = new PGlite(); await db.exec(STUB); await db.exec(STORAGE); await db.exec(DEFAULTS);
  for (const f of chain) await db.exec(read("supabase/" + f + ".sql"));
  const fns = (await db.query("SELECT n.nspname s, p.proname n, pg_get_function_identity_arguments(p.oid) a, p.prosrc src, has_function_privilege('anon',p.oid,'EXECUTE') ea, has_function_privilege('authenticated',p.oid,'EXECUTE') eau, has_function_privilege('service_role',p.oid,'EXECUTE') esr FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('public','risk_internal') AND p.prokind IN ('f','p')")).rows;
  const byName = new Map(); for (const f of fns) { (byName.get(f.n) || byName.set(f.n, []).get(f.n)).push(f); }
  const closure = (entry) => { const seen = new Set(), stack = [entry], path = new Map([[entry.n, [entry.n]]]); const all = [];
    while (stack.length) { const f = stack.pop(); if (seen.has(f.n)) continue; seen.add(f.n); all.push({ f, path: path.get(f.n) });
      for (const m of f.src.matchAll(/\b(?:public\.|risk_internal\.)?([a-z_][a-z0-9_]*)\s*\(/gi)) { const callee = byName.get(m[1]); if (callee && !seen.has(m[1])) { for (const c of callee) { stack.push(c); if (!path.has(c.n)) path.set(c.n, [...path.get(f.n), c.n]); } } } }
    return all; };
  console.log("\n=== " + label + " (" + chain.length + " files): API-executable entry points with reachable writes to trace tables");
  const rows = [];
  for (const e of fns) { const roles = [e.ea && "anon", e.eau && "authenticated", e.esr && "service_role"].filter(Boolean); if (!roles.length) continue;
    const writes = new Map(); for (const { f, path } of closure(e)) { for (const m of f.src.matchAll(WRITE)) { const k = m[1]; if (!writes.has(k)) writes.set(k, path.join(">")); } }
    if (!writes.size) continue;
    const own = GATES.filter(([, re]) => re.test(e.src)).map(([n]) => n);
    const deep = new Set(); for (const { f } of closure(e)) for (const [n, re] of GATES) if (re.test(f.src)) deep.add(n);
    rows.push({ name: e.n + "(" + e.a.split(",").length + " args)", roles: roles.join("+"), writes: [...writes].map(([t, p]) => t + " via " + p).join("; "), own: own.join(",") || "-", deep: [...deep].join(",") || "NONE" }); }
  for (const r of rows.sort((a, b) => a.name.localeCompare(b.name))) console.log(r.name.padEnd(36) + " exec=" + r.roles.padEnd(24) + " own-gate=" + r.own.padEnd(36) + " path-gates=" + r.deep + "\n    writes: " + r.writes.slice(0, 230));
  if (!rows.length) console.log("(none)");
  await db.close();
}
```

### E-AUD-2: вывод (строки обрезаны до 300 символов)

```text

=== Production-future (C) (21 files): API-executable entry points with reachable writes to trace tables
journal_risk_cas(3 args)             exec=authenticated            own-gate=cloud_sync                           path-gates=cloud_sync
    writes: heads via journal_risk_cas; objects via journal_risk_cas; operations via journal_risk_cas

=== Full Q4 (Q) (27 files): API-executable entry points with reachable writes to trace tables
game_apply_reward_for_session(7 args) exec=service_role             own-gate=game_session_check                   path-gates=game_session_check,game_sync,state_check
    writes: game_ledger via game_apply_reward_for_session>game_apply_reward>game_apply_reward_at; game_source_claims via game_apply_reward_for_session>game_apply_reward>game_apply_reward_at; game_profile via game_apply_reward_for_session>game
game_day_accept(2 args)              exec=service_role             own-gate=-                                    path-gates=game_lock_account
    writes: game_days via game_day_accept>game_day_accept_at
game_day_open(2 args)                exec=service_role             own-gate=-                                    path-gates=game_lock_account
    writes: game_days via game_day_open>game_day_open_at; game_accounts via game_day_open>game_day_open_at
game_day_pass(2 args)                exec=service_role             own-gate=-                                    path-gates=game_lock_account
    writes: game_days via game_day_pass>game_day_pass_at
game_day_replace(3 args)             exec=service_role             own-gate=-                                    path-gates=game_lock_account
    writes: game_days via game_day_replace>game_day_replace_at
game_day_set_mode(3 args)            exec=service_role             own-gate=-                                    path-gates=game_lock_account
    writes: game_days via game_day_set_mode>game_day_set_mode_at
game_import_snapshot(8 args)         exec=service_role             own-gate=game_session_check,state_check       path-gates=game_session_check,state_check
    writes: game_accounts via game_import_snapshot; game_imports via game_import_snapshot
game_rebuild_profile(1 args)         exec=service_role             own-gate=-                                    path-gates=NONE
    writes: game_profile via game_rebuild_profile
game_set_trading_days(2 args)        exec=service_role             own-gate=-                                    path-gates=game_lock_account
    writes: game_accounts via game_set_trading_days>game_set_trading_days_at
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

## Ревизия 4 (FIX-10, FIX-12)

Тот же изолированный контейнер `postgres:16` (PostgreSQL 16.16), имя `sync05b-pg`, запуск `docker run -d --name sync05b-pg -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16`.
`run.sh`: `docker exec -i sync05b-pg psql -U postgres -d "$1" -v ON_ERROR_STOP=0 -q -X -P pager=off`. Схемы **синтетические**: `auth.users`, `user_features` (FK как 0004:21),
RLS-гейт как 0004, control как 0028 (упрощённо). Метки `SS.MS` — `clock_timestamp()` сервера в момент **вычисления** выражения; если в одной строке вызывается функция, ждущая
блокировку, метка — момент вызова, а сама строка приходит после возврата (поэтому в выводе порядок строк = порядок получения).

### Фикстура F: база (`f_base.sql`)
```sql
-- FIX-10 base fixture (synthetic; imitates 0004 user_features + RLS flag gate, 0028 control, r3 writer_history).
CREATE SCHEMA IF NOT EXISTS auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ select nullif(current_setting('app.uid',true),'')::uuid $$;
CREATE TABLE auth.users(id uuid PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now());
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='app') THEN CREATE ROLE app NOLOGIN; END IF; END $$;
GRANT USAGE ON SCHEMA public, auth TO app;
GRANT EXECUTE ON FUNCTION auth.uid() TO app;
CREATE TABLE public.user_features(user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, cloud_sync boolean NOT NULL DEFAULT false);
CREATE FUNCTION public.cloud_sync_enabled() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS
$$ SELECT COALESCE((SELECT cloud_sync FROM public.user_features WHERE user_id=auth.uid()),false) $$;
GRANT EXECUTE ON FUNCTION public.cloud_sync_enabled() TO app;
CREATE TABLE public.journal_trades(id serial PRIMARY KEY, user_id uuid NOT NULL DEFAULT auth.uid(), v text);
ALTER TABLE public.journal_trades ENABLE ROW LEVEL SECURITY;
CREATE POLICY ins ON public.journal_trades FOR INSERT TO app WITH CHECK (auth.uid()=user_id AND public.cloud_sync_enabled());
GRANT INSERT ON public.journal_trades TO app;
GRANT USAGE ON SEQUENCE public.journal_trades_id_seq TO app;
CREATE TABLE public.account_control(user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, lifecycle text NOT NULL);
CREATE FUNCTION public.provision_key(u uuid) RETURNS bigint LANGUAGE sql IMMUTABLE AS $$ select hashtextextended('sync_provision:'||u::text,0) $$;
CREATE TABLE public.writer_history(user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  first_enabled_at timestamptz NOT NULL DEFAULT clock_timestamp());
-- r3 fence body: shared provision lock, refuse for a provisioned account, history in the same transaction.
CREATE FUNCTION public.uf_fence() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock_shared(public.provision_key(NEW.user_id));
  IF EXISTS (SELECT 1 FROM public.account_control WHERE user_id = NEW.user_id) THEN
    RAISE EXCEPTION 'sync_writers_forbidden_for_provisioned_account' USING ERRCODE='42501';
  END IF;
  INSERT INTO public.writer_history(user_id) VALUES (NEW.user_id) ON CONFLICT DO NOTHING;
  RETURN NEW;
END $$;
```

### Фикстура F: контракт ревизии 3 (`f_r3.sql`)
```sql
-- Revision-3 contract: singleton installed_at + "trigger is enabled now" (tgenabled = 'O').
CREATE TRIGGER uf_fence BEFORE INSERT OR UPDATE OF cloud_sync ON public.user_features
  FOR EACH ROW WHEN (NEW.cloud_sync) EXECUTE FUNCTION public.uf_fence();
CREATE TABLE public.writer_fence_state(singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton), installed_at timestamptz NOT NULL);
INSERT INTO public.writer_fence_state VALUES (true, clock_timestamp());
CREATE FUNCTION public.provision_r3(u uuid) RETURNS text LANGUAGE plpgsql AS $$
DECLARE ctl boolean; h boolean; f boolean; t boolean; g text; inst timestamptz; cat timestamptz;
BEGIN
  PERFORM pg_advisory_xact_lock(public.provision_key(u));
  SELECT EXISTS(SELECT 1 FROM public.account_control WHERE user_id=u),
         EXISTS(SELECT 1 FROM public.writer_history WHERE user_id=u),
         COALESCE((SELECT cloud_sync FROM public.user_features WHERE user_id=u),false),
         EXISTS(SELECT 1 FROM public.journal_trades WHERE user_id=u),
         (SELECT tgenabled::text FROM pg_trigger WHERE tgrelid='public.user_features'::regclass AND tgname='uf_fence'),
         (SELECT installed_at FROM public.writer_fence_state),
         (SELECT created_at FROM auth.users WHERE id=u)
    INTO ctl, h, f, t, g, inst, cat;
  IF ctl THEN RETURN 'existing(replay)'; END IF;
  IF h THEN RETURN 'legacy(writers_ever_enabled)'; END IF;
  IF f OR t THEN RETURN 'legacy(flag_or_trace)'; END IF;
  IF cat < inst THEN RETURN 'legacy(before_anchor)'; END IF;
  IF g IS DISTINCT FROM 'O' THEN RETURN 'undetermined(fence_not_enabled:'||COALESCE(g,'missing')||')'; END IF;
  INSERT INTO public.account_control VALUES (u,'active') ON CONFLICT DO NOTHING;
  RETURN 'provisioned';
END $$;
```

### Фикстура F: контракт ревизии 4 (`f_v4.sql`)
```sql
-- Revision-4 contract (FIX-10): append-only fence epochs + catalog fingerprint + pre-existing set + ENABLE ALWAYS.
CREATE FUNCTION public.refuse_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'append_only:%', TG_TABLE_NAME USING ERRCODE='42501'; END $$;
CREATE TABLE public.writer_fence_epochs(epoch integer PRIMARY KEY, installed_at timestamptz NOT NULL,
  fingerprint text NOT NULL, reason text NOT NULL);
CREATE TRIGGER epochs_append_only BEFORE UPDATE OR DELETE ON public.writer_fence_epochs FOR EACH ROW EXECUTE FUNCTION public.refuse_change();
CREATE TRIGGER epochs_no_truncate BEFORE TRUNCATE ON public.writer_fence_epochs FOR EACH STATEMENT EXECUTE FUNCTION public.refuse_change();
CREATE TRIGGER history_append_only BEFORE UPDATE ON public.writer_history FOR EACH ROW EXECUTE FUNCTION public.refuse_change();
CREATE TRIGGER history_no_truncate BEFORE TRUNCATE ON public.writer_history FOR EACH STATEMENT EXECUTE FUNCTION public.refuse_change();
-- Accounts that existed when an epoch began. Membership is monotone: an account present at any install is pre-epoch for every later one.
CREATE TABLE public.writer_fence_preexisting(user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, epoch integer NOT NULL);

-- Fingerprint of every catalog row the fence relies on: (name, oid, xmin, tgenabled) of the triggers, (name, oid, xmin) of the functions.
-- ALTER ... DISABLE/ENABLE TRIGGER, DROP/CREATE, CREATE OR REPLACE FUNCTION all write a new catalog row version => new xmin or oid.
CREATE FUNCTION public.fence_fingerprint() RETURNS text LANGUAGE sql STABLE AS $$
  SELECT COALESCE((SELECT string_agg(format('t:%s:%s:%s:%s', t.tgname, t.oid, t.xmin, t.tgenabled), ',' ORDER BY t.tgname)
           FROM pg_trigger t
          WHERE NOT t.tgisinternal
            AND t.tgrelid IN (to_regclass('public.user_features'), to_regclass('public.writer_history'), to_regclass('public.writer_fence_epochs'))), '')
      || '|' ||
         COALESCE((SELECT string_agg(format('f:%s:%s:%s', p.proname, p.oid, p.xmin), ',' ORDER BY p.proname)
           FROM pg_proc p
          WHERE p.oid IN (to_regprocedure('public.uf_fence()'), to_regprocedure('public.provision_key(uuid)'), to_regprocedure('public.refuse_change()'))), '')
$$;

-- The only way to start an epoch: wait for every in-flight flag write, (re)create the trigger ENABLE ALWAYS, record the fingerprint,
-- then snapshot every existing account as pre-epoch. No step trusts the state that existed before the call.
CREATE FUNCTION public.fence_install(p_reason text) RETURNS integer LANGUAGE plpgsql AS $$
DECLARE e integer;
BEGIN
  LOCK TABLE public.user_features IN ACCESS EXCLUSIVE MODE;  -- waits for every transaction that read the flag (RLS holds AccessShareLock until commit)
  DROP TRIGGER IF EXISTS uf_fence ON public.user_features;
  CREATE TRIGGER uf_fence BEFORE INSERT OR UPDATE OF cloud_sync ON public.user_features
    FOR EACH ROW WHEN (NEW.cloud_sync) EXECUTE FUNCTION public.uf_fence();
  ALTER TABLE public.user_features ENABLE ALWAYS TRIGGER uf_fence;
  SELECT COALESCE(max(epoch),0)+1 INTO e FROM public.writer_fence_epochs;
  INSERT INTO public.writer_fence_epochs VALUES (e, clock_timestamp(), public.fence_fingerprint(), p_reason);
  INSERT INTO public.writer_fence_preexisting(user_id, epoch) SELECT id, e FROM auth.users ON CONFLICT DO NOTHING;
  RETURN e;
END $$;

CREATE FUNCTION public.provision_v4(u uuid) RETURNS text LANGUAGE plpgsql AS $$
DECLARE ep integer; inst timestamptz; fp_ok boolean; g text; pre boolean; h boolean; f boolean; t boolean; cat timestamptz; ctl boolean;
BEGIN
  PERFORM pg_advisory_xact_lock(public.provision_key(u));
  SELECT e.epoch, e.installed_at, e.fingerprint = public.fence_fingerprint(),
         (SELECT tgenabled::text FROM pg_trigger WHERE tgrelid='public.user_features'::regclass AND tgname='uf_fence'),
         EXISTS(SELECT 1 FROM public.writer_fence_preexisting p WHERE p.user_id=u),
         EXISTS(SELECT 1 FROM public.writer_history w WHERE w.user_id=u),
         COALESCE((SELECT cloud_sync FROM public.user_features WHERE user_id=u),false),
         EXISTS(SELECT 1 FROM public.journal_trades WHERE user_id=u),
         (SELECT created_at FROM auth.users WHERE id=u),
         EXISTS(SELECT 1 FROM public.account_control WHERE user_id=u)
    INTO ep, inst, fp_ok, g, pre, h, f, t, cat, ctl
    FROM (SELECT 1) one LEFT JOIN LATERAL (SELECT * FROM public.writer_fence_epochs ORDER BY epoch DESC LIMIT 1) e ON true;
  IF ctl THEN RETURN 'existing(replay)'; END IF;
  IF h THEN RETURN 'legacy(writers_ever_enabled)'; END IF;
  IF f OR t THEN RETURN 'legacy(flag_or_trace)'; END IF;
  IF pre THEN RETURN 'legacy(pre_fence_epoch)'; END IF;
  IF ep IS NULL THEN RETURN 'undetermined(fence_not_installed)'; END IF;
  IF cat < inst THEN RETURN 'legacy(before_fence_epoch)'; END IF;
  IF NOT fp_ok OR g IS DISTINCT FROM 'A' THEN RETURN 'undetermined(fence_continuity_lost:epoch='||ep||',tgenabled='||COALESCE(g,'missing')||')'; END IF;
  INSERT INTO public.account_control VALUES (u,'active') ON CONFLICT DO NOTHING;
  RETURN 'provisioned';
END $$;

SELECT public.fence_install('initial install (migration)');
```

### F: сценарий (`fix10.sh`)
```bash
#!/bin/bash
# FIX-10 synthetic experiments on PostgreSQL 16 (isolated container sync05b-pg, no project database).
cd /d/AYRA/tmp/sync05b/pg
U=aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa
V=bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb
newdb() { docker exec sync05b-pg psql -U postgres -qc "DROP DATABASE IF EXISTS $1" -c "CREATE DATABASE $1" >/dev/null 2>&1; ./run.sh "$1" < f_base.sql >/dev/null 2>&1; ./run.sh "$1" < "$2" >/dev/null 2>&1; }
q() { ./run.sh "$1" 2>&1 | grep --line-buffered -v '^$\|row)\|^---\|?column?\|pg_sleep\|^ fence_install\|^ *[0-9]*$' | sed -u 's/^ *//'; }

# The eight steps of the review scenario; $1 db, $2 provisioner function, $3 the "re-enable" statement an operator would run.
scenario() {
  q "$1" <<SQL
SELECT pg_sleep(0.2);
INSERT INTO auth.users(id) VALUES ('$U');
SELECT '1-2  '||to_char(clock_timestamp(),'SS.MS')||'  fence installed; account created after it: '||((SELECT created_at FROM auth.users WHERE id='$U') > $4);
ALTER TABLE public.user_features DISABLE TRIGGER uf_fence;
SELECT '3    '||to_char(clock_timestamp(),'SS.MS')||'  fence trigger DISABLED, tgenabled='||(SELECT tgenabled::text FROM pg_trigger WHERE tgname='uf_fence');
INSERT INTO public.user_features VALUES ('$U', true);
SELECT '4    '||to_char(clock_timestamp(),'SS.MS')||'  cloud_sync=TRUE committed; writer_history rows='||(SELECT count(*) FROM public.writer_history);
SQL
  ( q "$1" <<SQL
SET ROLE app; SET app.uid='$U';
BEGIN; INSERT INTO public.journal_trades(v) VALUES('in-flight');
SELECT 'W5   '||to_char(clock_timestamp(),'SS.MS')||'  legacy writer INSERT done (RLS saw TRUE), transaction open, xid='||txid_current_if_assigned();
SELECT pg_sleep(5); COMMIT; SELECT 'W    '||to_char(clock_timestamp(),'SS.MS')||'  writer COMMIT';
SQL
  ) &
  sleep 1
  q "$1" <<SQL
UPDATE public.user_features SET cloud_sync=false WHERE user_id='$U';
SELECT '6    '||to_char(clock_timestamp(),'SS.MS')||'  cloud_sync=FALSE committed';
$3;
SELECT '7    '||to_char(clock_timestamp(),'SS.MS')||'  fence trigger re-enabled, tgenabled='||(SELECT tgenabled::text FROM pg_trigger WHERE tgname='uf_fence');
SELECT '8    '||to_char(clock_timestamp(),'SS.MS')||'  open writer transactions with an xid: '||(SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND backend_xid IS NOT NULL AND pid<>pg_backend_pid());
SELECT '8    '||to_char(clock_timestamp(),'SS.MS')||'  $2 -> '||public.$2('$U');
SQL
}

echo "### F-1  revision 3 (tgenabled='O' now): fence off -> flag on -> writer open -> flag off -> fence on -> provisioner"
newdb f1 f_r3.sql
scenario f1 provision_r3 "ALTER TABLE public.user_features ENABLE TRIGGER uf_fence" "(SELECT installed_at FROM public.writer_fence_state)"
wait; sleep 0.5
q f1 <<SQL
SELECT 'RESULT: account_control='||(SELECT count(*) FROM public.account_control)||', journal_trades='||(SELECT count(*) FROM public.journal_trades)||', writer_history='||(SELECT count(*) FROM public.writer_history);
SQL

echo; echo "### F-2  revision 4 (epoch + catalog fingerprint + ENABLE ALWAYS): same eight steps"
newdb f2 f_v4.sql
scenario f2 provision_v4 "ALTER TABLE public.user_features ENABLE ALWAYS TRIGGER uf_fence" "(SELECT max(installed_at) FROM public.writer_fence_epochs)"
q f2 <<SQL
ALTER TABLE public.user_features DISABLE TRIGGER uf_fence; ALTER TABLE public.user_features ENABLE ALWAYS TRIGGER uf_fence;
SELECT '9    '||to_char(clock_timestamp(),'SS.MS')||'  disable+enable once more (T-HIS-3) -> '||public.provision_v4('$U');
SELECT '10   '||to_char(clock_timestamp(),'SS.MS')||'  fence_install(reinstall after break) called; writer open: '||(SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND backend_xid IS NOT NULL AND pid<>pg_backend_pid());
SELECT public.fence_install('reinstall after continuity loss');
SELECT '10   '||to_char(clock_timestamp(),'SS.MS')||'  fence_install returned (epoch '||(SELECT max(epoch) FROM public.writer_fence_epochs)||'); writer open: '||(SELECT count(*) FROM pg_stat_activity WHERE datname=current_database() AND backend_xid IS NOT NULL AND pid<>pg_backend_pid());
SELECT '10   '||to_char(clock_timestamp(),'SS.MS')||'  old account -> '||public.provision_v4('$U');
INSERT INTO auth.users(id) VALUES ('$V');
SELECT '11   '||to_char(clock_timestamp(),'SS.MS')||'  account created after reinstall -> '||public.provision_v4('$V');
SQL
wait; sleep 0.5
q f2 <<SQL
SELECT 'RESULT: account_control='||(SELECT string_agg(user_id::text,',') FROM public.account_control)||', journal_trades='||(SELECT count(*) FROM public.journal_trades)||', epochs='||(SELECT count(*) FROM public.writer_fence_epochs)||', preexisting='||(SELECT count(*) FROM public.writer_fence_preexisting);
SQL

echo; echo "### F-2b  disable+enable inside one transaction, no flag change (fail-closed: still a break)"
newdb f2b f_v4.sql
q f2b <<SQL
SELECT pg_sleep(0.1); INSERT INTO auth.users(id) VALUES ('$U');
BEGIN; ALTER TABLE public.user_features DISABLE TRIGGER uf_fence; ALTER TABLE public.user_features ENABLE ALWAYS TRIGGER uf_fence; COMMIT;
SELECT 'provision_v4 -> '||public.provision_v4('$U');
SQL

echo; echo "### F-2c  CREATE OR REPLACE FUNCTION uf_fence() with a no-op body (trigger row untouched)"
newdb f2c f_v4.sql
q f2c <<'SQL'
SELECT pg_sleep(0.1); INSERT INTO auth.users(id) VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
CREATE OR REPLACE FUNCTION public.uf_fence() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;
SELECT 'tgenabled='||(SELECT tgenabled::text FROM pg_trigger WHERE tgname='uf_fence')||'; provision_v4 -> '||public.provision_v4('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
SQL

echo; echo "### F-3  catalog facts: pg_trigger / pg_proc xmin under DISABLE, ENABLE, no-op ENABLE, VACUUM FREEZE, VACUUM FULL"
newdb f3 f_v4.sql
q f3 <<'SQL'
CREATE TEMP TABLE s(step text, xm text, toid oid, en text);
INSERT INTO s SELECT 'installed', xmin::text, oid, tgenabled::text FROM pg_trigger WHERE tgname='uf_fence';
ALTER TABLE public.user_features ENABLE ALWAYS TRIGGER uf_fence;
INSERT INTO s SELECT 'no-op ENABLE ALWAYS', xmin::text, oid, tgenabled::text FROM pg_trigger WHERE tgname='uf_fence';
ALTER TABLE public.user_features DISABLE TRIGGER uf_fence;
INSERT INTO s SELECT 'DISABLE', xmin::text, oid, tgenabled::text FROM pg_trigger WHERE tgname='uf_fence';
ALTER TABLE public.user_features ENABLE ALWAYS TRIGGER uf_fence;
INSERT INTO s SELECT 'ENABLE ALWAYS again', xmin::text, oid, tgenabled::text FROM pg_trigger WHERE tgname='uf_fence';
VACUUM FREEZE pg_catalog.pg_trigger;
INSERT INTO s SELECT 'VACUUM FREEZE pg_trigger', xmin::text, oid, tgenabled::text FROM pg_trigger WHERE tgname='uf_fence';
VACUUM FULL pg_catalog.pg_trigger;
INSERT INTO s SELECT 'VACUUM FULL pg_trigger', xmin::text, oid, tgenabled::text FROM pg_trigger WHERE tgname='uf_fence';
SELECT format('%-26s xmin=%-6s oid=%s tgenabled=%s', step, xm, toid, en) FROM s;
SELECT 'pg_proc uf_fence xmin before replace='||(SELECT xmin FROM pg_proc WHERE proname='uf_fence');
CREATE OR REPLACE FUNCTION public.uf_fence() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$;
SELECT 'pg_proc uf_fence xmin after replace ='||(SELECT xmin FROM pg_proc WHERE proname='uf_fence');
SQL

echo; echo "### F-4  session_replication_role = replica: trigger 'O' is skipped and invisible; 'A' still fires; non-superuser cannot set it"
newdb f4 f_r3.sql
q f4 <<'SQL'
INSERT INTO auth.users(id) VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'),('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
CREATE TEMP TABLE fp AS SELECT xmin::text x, tgenabled FROM pg_trigger WHERE tgname='uf_fence';
SET session_replication_role = replica;
INSERT INTO public.user_features VALUES ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', true);
RESET session_replication_role;
SELECT 'O-trigger, replica: history rows='||(SELECT count(*) FROM public.writer_history)||', pg_trigger row unchanged='||(SELECT x = (SELECT xmin::text FROM pg_trigger WHERE tgname='uf_fence') FROM fp)||', tgenabled='||(SELECT tgenabled::text FROM pg_trigger WHERE tgname='uf_fence');
ALTER TABLE public.user_features ENABLE ALWAYS TRIGGER uf_fence;
SET session_replication_role = replica;
INSERT INTO public.user_features VALUES ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', true);
RESET session_replication_role;
SELECT 'A-trigger, replica: history rows for B='||(SELECT count(*) FROM public.writer_history WHERE user_id='bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
DO $do$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=$q$ops$q$) THEN CREATE ROLE ops LOGIN; END IF; END $do$; GRANT app TO ops;
SET ROLE ops;
SET session_replication_role = replica;
SQL

echo; echo "### F-5  reinstall during a break waits for an in-flight flag write; the account lands in the pre-existing set"
newdb f5 f_v4.sql
q f5 <<SQL
SELECT pg_sleep(0.1); INSERT INTO auth.users(id) VALUES ('$U');
ALTER TABLE public.user_features DISABLE TRIGGER uf_fence;
SQL
( q f5 <<SQL
BEGIN; INSERT INTO public.user_features VALUES ('$U', true);
SELECT 'A  '||to_char(clock_timestamp(),'SS.MS')||'  flag enabled during the break (no history), transaction open';
SELECT pg_sleep(2); COMMIT; SELECT 'A  '||to_char(clock_timestamp(),'SS.MS')||'  COMMIT';
SQL
) &
sleep 0.7
q f5 <<SQL
SELECT 'R  '||to_char(clock_timestamp(),'SS.MS')||'  fence_install starts';
SELECT public.fence_install('reinstall');
SELECT 'R  '||to_char(clock_timestamp(),'SS.MS')||'  fence_install returned, epoch '||(SELECT max(epoch) FROM public.writer_fence_epochs);
SQL
wait
q f5 <<SQL
UPDATE public.user_features SET cloud_sync=false WHERE user_id='$U';
SELECT 'RESULT: pre-existing contains the account='||EXISTS(SELECT 1 FROM public.writer_fence_preexisting WHERE user_id='$U')||'; provision_v4 -> '||public.provision_v4('$U');
SQL

echo; echo "### F-6  rollback (down drops trigger+function, keeps tables) and re-apply = new epoch, never a silent resume"
newdb f6 f_v4.sql
q f6 <<SQL
SELECT pg_sleep(0.1); INSERT INTO auth.users(id) VALUES ('$U');
DROP TRIGGER uf_fence ON public.user_features; DROP FUNCTION public.uf_fence();
SELECT 'after down: provision_v4 -> '||public.provision_v4('$U');
SQL
./run.sh f6 >/dev/null 2>&1 < <(sed -n '/^CREATE FUNCTION public.uf_fence/,/^END \$\$;/p' f_base.sql)
q f6 <<SQL
SELECT 're-apply without fence_install: provision_v4 -> '||public.provision_v4('$U');
SELECT 're-apply + fence_install -> epoch '||public.fence_install('re-apply after rollback')||'; provision_v4 -> '||public.provision_v4('$U');
SQL
```

### F: вывод (сырой)
```
### F-1  revision 3 (tgenabled='O' now): fence off -> flag on -> writer open -> flag off -> fence on -> provisioner
1-2  21.748  fence installed; account created after it: true
3    21.751  fence trigger DISABLED, tgenabled=D
4    21.754  cloud_sync=TRUE committed; writer_history rows=0
W5   22.311  legacy writer INSERT done (RLS saw TRUE), transaction open, xid=1349
6    23.296  cloud_sync=FALSE committed
7    23.299  fence trigger re-enabled, tgenabled=O
8    23.303  open writer transactions with an xid: 1
8    23.305  provision_r3 -> provisioned
W    27.319  writer COMMIT
RESULT: account_control=1, journal_trades=1, writer_history=0

### F-2  revision 4 (epoch + catalog fingerprint + ENABLE ALWAYS): same eight steps
1-2  31.009  fence installed; account created after it: true
3    31.012  fence trigger DISABLED, tgenabled=D
4    31.015  cloud_sync=TRUE committed; writer_history rows=0
W5   31.606  legacy writer INSERT done (RLS saw TRUE), transaction open, xid=1386
6    32.670  cloud_sync=FALSE committed
7    32.674  fence trigger re-enabled, tgenabled=A
8    32.675  open writer transactions with an xid: 1
8    32.676  provision_v4 -> undetermined(fence_continuity_lost:epoch=1,tgenabled=A)
9    33.680  disable+enable once more (T-HIS-3) -> undetermined(fence_continuity_lost:epoch=1,tgenabled=A)
10   33.692  fence_install(reinstall after break) called; writer open: 1
W    36.613  writer COMMIT
10   36.619  fence_install returned (epoch 2); writer open: 0
10   36.620  old account -> legacy(flag_or_trace)
11   36.624  account created after reinstall -> provisioned
RESULT: account_control=bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb, journal_trades=1, epochs=2, preexisting=1

### F-2b  disable+enable inside one transaction, no flag change (fail-closed: still a break)
provision_v4 -> undetermined(fence_continuity_lost:epoch=1,tgenabled=A)

### F-2c  CREATE OR REPLACE FUNCTION uf_fence() with a no-op body (trigger row untouched)
tgenabled=A; provision_v4 -> undetermined(fence_continuity_lost:epoch=1,tgenabled=A)

### F-3  catalog facts: pg_trigger / pg_proc xmin under DISABLE, ENABLE, no-op ENABLE, VACUUM FREEZE, VACUUM FULL
format                            
installed                  xmin=1488   oid=18171 tgenabled=A
no-op ENABLE ALWAYS        xmin=1488   oid=18171 tgenabled=A
DISABLE                    xmin=1492   oid=18171 tgenabled=D
ENABLE ALWAYS again        xmin=1494   oid=18171 tgenabled=A
VACUUM FREEZE pg_trigger   xmin=1494   oid=18171 tgenabled=A
VACUUM FULL pg_trigger     xmin=1494   oid=18171 tgenabled=A
(6 rows)
pg_proc uf_fence xmin before replace=1477
pg_proc uf_fence xmin after replace =1499

### F-4  session_replication_role = replica: trigger 'O' is skipped and invisible; 'A' still fires; non-superuser cannot set it
O-trigger, replica: history rows=0, pg_trigger row unchanged=true, tgenabled=O
A-trigger, replica: history rows for B=1
NOTICE:  role "ops" has already been granted membership in role "app" by role "postgres"
ERROR:  permission denied to set parameter "session_replication_role"

### F-5  reinstall during a break waits for an in-flight flag write; the account lands in the pre-existing set
A  47.904  flag enabled during the break (no history), transaction open
R  48.506  fence_install starts
R  49.915  fence_install returned, epoch 2
A  49.908  COMMIT
RESULT: pre-existing contains the account=true; provision_v4 -> legacy(pre_fence_epoch)

### F-6  rollback (down drops trigger+function, keeps tables) and re-apply = new epoch, never a silent resume
after down: provision_v4 -> undetermined(fence_continuity_lost:epoch=1,tgenabled=missing)
re-apply without fence_install: provision_v4 -> undetermined(fence_continuity_lost:epoch=1,tgenabled=missing)
NOTICE:  trigger "uf_fence" for relation "public.user_features" does not exist, skipping
re-apply + fence_install -> epoch 2; provision_v4 -> legacy(pre_fence_epoch)
```
Примечания к выводу. F-1 — **RED** контракта ревизии 3: provisioner создал control, пока legacy-запись была открыта (`open writer transactions with an xid: 1`), затем она закоммичена.
F-2 шаг 10: `fence_install` вызван при открытом W и вернулся только после `writer COMMIT` (ACCESS EXCLUSIVE ждёт `AccessShareLock`, который W держит после RLS-чтения `user_features`);
поэтому старый аккаунт уже `legacy(flag_or_trace)` по закоммиченному следу, а не только по `pre_fence_epoch`. F-4: строка `role "ops" has already been granted` — роль кластера осталась
от предыдущего прогона, на результат не влияет; `permission denied` — ожидаемый итог для обычной роли.

### Фикстура G (`f_audit.sql`)
```sql
-- FIX-12 fixture (synthetic): control with sequence-assigned epoch (as 0028), provision_audit, RPC with replay outcomes.
CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE SEQUENCE public.epoch_seq;
CREATE TABLE public.account_control(user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, project text NOT NULL DEFAULT 'ayra-dev',
  data_epoch bigint NOT NULL DEFAULT nextval('public.epoch_seq'), lifecycle text NOT NULL);
CREATE TABLE public.provision_audit(user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, project text NOT NULL,
  provisioned_at timestamptz NOT NULL DEFAULT clock_timestamp());
CREATE FUNCTION public.provision_key(u uuid) RETURNS bigint LANGUAGE sql IMMUTABLE AS $$ select hashtextextended('sync_provision:'||u::text,0) $$;
CREATE FUNCTION public.provision_v5(u uuid, hold numeric DEFAULT 0) RETURNS text LANGUAGE plpgsql AS $$
DECLARE ctl boolean; aud boolean; lc text; proj_ok boolean; n integer; ep bigint;
BEGIN
  PERFORM pg_advisory_xact_lock(public.provision_key(u));
  -- one reading statement after the lock (R5)
  SELECT c.user_id IS NOT NULL, a.user_id IS NOT NULL, c.lifecycle, c.project IS NOT DISTINCT FROM a.project
    INTO ctl, aud, lc, proj_ok
    FROM (SELECT u AS id) x
    LEFT JOIN public.account_control c ON c.user_id = x.id
    LEFT JOIN public.provision_audit a ON a.user_id = x.id;
  IF ctl AND aud AND proj_ok THEN RETURN 'replay(existing:'||lc||', audit=present, provenance=rpc)'; END IF;
  IF ctl AND aud THEN RAISE EXCEPTION 'sync_control_audit_inconsistent(project_mismatch)' USING ERRCODE='P0001'; END IF;
  IF ctl THEN RETURN 'replay(existing:'||lc||', audit=absent, provenance=other_path)'; END IF;
  IF aud THEN RAISE EXCEPTION 'sync_control_audit_inconsistent(audit_without_control)' USING ERRCODE='P0001'; END IF;
  -- (eligibility E1-E11 assumed new_eligible here)
  IF hold > 0 THEN PERFORM pg_sleep(hold); END IF;
  INSERT INTO public.account_control(user_id, lifecycle) VALUES (u, 'active') ON CONFLICT (user_id) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN
    -- another permitted path committed a control row while we waited on the speculative insert; it is not ours: no audit.
    SELECT lifecycle INTO lc FROM public.account_control WHERE user_id = u;
    RETURN 'replay(existing:'||lc||', audit=absent, provenance=concurrent_other_path)';
  END IF;
  INSERT INTO public.provision_audit(user_id, project) VALUES (u, 'ayra-dev');   -- plain INSERT: any conflict aborts the whole call
  SELECT data_epoch INTO ep FROM public.account_control WHERE user_id = u;
  RETURN 'provisioned(epoch='||ep||')';
END $$;
INSERT INTO auth.users VALUES ('11111111-1111-1111-1111-111111111111'),('22222222-2222-2222-2222-222222222222'),('33333333-3333-3333-3333-333333333333'),
  ('44444444-4444-4444-4444-444444444444'),('55555555-5555-5555-5555-555555555555'),('66666666-6666-6666-6666-666666666666'),('77777777-7777-7777-7777-777777777777');
```

### G: сценарий (`fix12.sh`)
```bash
#!/bin/bash
# FIX-12 synthetic experiments on PostgreSQL 16 (isolated container sync05b-pg, no project database).
cd /d/AYRA/tmp/sync05b/pg
docker exec sync05b-pg psql -U postgres -qc "DROP DATABASE IF EXISTS g" -c "CREATE DATABASE g" >/dev/null 2>&1; ./run.sh g < f_audit.sql >/dev/null 2>&1
q() { ./run.sh g 2>&1 | grep --line-buffered -v '^$\|row)\|^---\|?column?\|pg_sleep\|^CONTEXT\|^PL/pgSQL' | sed -u 's/^ *//'; }
state() { q <<SQL
SELECT 'STATE $1: control='||COALESCE((SELECT lifecycle||'/epoch '||data_epoch FROM public.account_control WHERE user_id='$1'),'none')||', audit rows='||(SELECT count(*) FROM public.provision_audit WHERE user_id='$1')||', epoch_seq.last_value='||(SELECT last_value FROM public.epoch_seq);
SQL
}

echo "### G-1  another permitted path inserts control (no provision lock) and commits while the RPC waits on ON CONFLICT"
U=11111111-1111-1111-1111-111111111111
( q <<SQL
BEGIN; INSERT INTO public.account_control(user_id, lifecycle) VALUES ('$U','migration_required');
SELECT 'O  '||to_char(clock_timestamp(),'SS.MS')||'  operator INSERT control (uncommitted)'; SELECT pg_sleep(2); COMMIT;
SELECT 'O  '||to_char(clock_timestamp(),'SS.MS')||'  operator COMMIT';
SQL
) &
sleep 0.5
q <<SQL
SELECT 'P  '||to_char(clock_timestamp(),'SS.MS')||'  RPC called';
SELECT 'P  '||to_char(clock_timestamp(),'SS.MS')||'  -> '||public.provision_v5('$U');
SQL
wait; state $U

echo; echo "### G-2  same, but the other path rolls back: the RPC's speculative insert wins"
U=22222222-2222-2222-2222-222222222222
( q <<SQL
BEGIN; INSERT INTO public.account_control(user_id, lifecycle) VALUES ('$U','migration_required'); SELECT pg_sleep(2); ROLLBACK;
SELECT 'O  '||to_char(clock_timestamp(),'SS.MS')||'  operator ROLLBACK';
SQL
) &
sleep 0.5
q <<SQL
SELECT 'P  -> '||public.provision_v5('$U');
SQL
wait; state $U

echo; echo "### G-3  lost ACK: provisioned once, the client retries twice"
U=33333333-3333-3333-3333-333333333333
q <<SQL
SELECT 'call 1 -> '||public.provision_v5('$U');
SQL
state $U
q <<SQL
SELECT 'retry 1 -> '||public.provision_v5('$U');
SELECT 'retry 2 -> '||public.provision_v5('$U');
SQL
state $U

echo; echo "### G-4  existing control created earlier by another path, no audit: replay, audit is never back-filled"
U=44444444-4444-4444-4444-444444444444
q <<SQL
INSERT INTO public.account_control(user_id, lifecycle) VALUES ('$U','clean_start_required');
SELECT 'call -> '||public.provision_v5('$U');
SELECT 'call -> '||public.provision_v5('$U');
SQL
state $U

echo; echo "### G-5  audit without control (anomaly): fail closed, nothing is created"
U=55555555-5555-5555-5555-555555555555
q <<SQL
INSERT INTO public.provision_audit(user_id, project) VALUES ('$U','ayra-dev');
SELECT 'call -> '||public.provision_v5('$U');
SQL
state $U

echo; echo "### G-6  control and audit disagree on project: fail closed"
U=66666666-6666-6666-6666-666666666666
q <<SQL
INSERT INTO public.account_control(user_id, project, lifecycle) VALUES ('$U','ayra-dev','active');
INSERT INTO public.provision_audit(user_id, project) VALUES ('$U','ayra-prod');
SELECT 'call -> '||public.provision_v5('$U');
SQL
state $U

echo; echo "### G-7  an audit row appears concurrently (privileged path) after the RPC inserted control: the whole call rolls back"
U=77777777-7777-7777-7777-777777777777
( q <<SQL
BEGIN; INSERT INTO public.provision_audit(user_id, project) VALUES ('$U','ayra-dev');
SELECT 'O  '||to_char(clock_timestamp(),'SS.MS')||'  privileged audit INSERT (uncommitted)'; SELECT pg_sleep(4); COMMIT;
SELECT 'O  '||to_char(clock_timestamp(),'SS.MS')||'  privileged COMMIT, audit rows='||(SELECT count(*) FROM public.provision_audit WHERE user_id='$U');
SQL
) &
sleep 1.5
q <<SQL
SELECT 'P  '||to_char(clock_timestamp(),'SS.MS')||'  RPC called (its read sees no control and no committed audit)';
SELECT 'P  -> '||public.provision_v5('$U');
SELECT 'P  '||to_char(clock_timestamp(),'SS.MS')||'  RPC returned';
SQL
wait; state $U
q <<SQL
SELECT 'next call -> '||public.provision_v5('$U');
SQL
```

### G: вывод (сырой)
```
### G-1  another permitted path inserts control (no provision lock) and commits while the RPC waits on ON CONFLICT
O  55.169  operator INSERT control (uncommitted)
P  55.767  RPC called

O  57.175  operator COMMIT
P  55.769  -> replay(existing:migration_required, audit=absent, provenance=concurrent_other_path)
STATE 11111111-1111-1111-1111-111111111111: control=migration_required/epoch 1, audit rows=0, epoch_seq.last_value=2

### G-2  same, but the other path rolls back: the RPC's speculative insert wins
P  -> provisioned(epoch=4)

O  00.067  operator ROLLBACK
STATE 22222222-2222-2222-2222-222222222222: control=active/epoch 4, audit rows=1, epoch_seq.last_value=4

### G-3  lost ACK: provisioned once, the client retries twice
call 1 -> provisioned(epoch=5)
STATE 33333333-3333-3333-3333-333333333333: control=active/epoch 5, audit rows=1, epoch_seq.last_value=5
retry 1 -> replay(existing:active, audit=present, provenance=rpc)
retry 2 -> replay(existing:active, audit=present, provenance=rpc)
STATE 33333333-3333-3333-3333-333333333333: control=active/epoch 5, audit rows=1, epoch_seq.last_value=5

### G-4  existing control created earlier by another path, no audit: replay, audit is never back-filled
call -> replay(existing:clean_start_required, audit=absent, provenance=other_path)
call -> replay(existing:clean_start_required, audit=absent, provenance=other_path)
STATE 44444444-4444-4444-4444-444444444444: control=clean_start_required/epoch 6, audit rows=0, epoch_seq.last_value=6

### G-5  audit without control (anomaly): fail closed, nothing is created
ERROR:  sync_control_audit_inconsistent(audit_without_control)
STATE 55555555-5555-5555-5555-555555555555: control=none, audit rows=1, epoch_seq.last_value=6

### G-6  control and audit disagree on project: fail closed
ERROR:  sync_control_audit_inconsistent(project_mismatch)
STATE 66666666-6666-6666-6666-666666666666: control=active/epoch 7, audit rows=1, epoch_seq.last_value=7

### G-7  an audit row appears concurrently (privileged path) after the RPC inserted control: the whole call rolls back
O  06.284  privileged audit INSERT (uncommitted)
P  08.246  RPC called (its read sees no control and no committed audit)

O  10.306  privileged COMMIT, audit rows=1
ERROR:  duplicate key value violates unique constraint "provision_audit_pkey"
DETAIL:  Key (user_id)=(77777777-7777-7777-7777-777777777777) already exists.
P  10.306  RPC returned
STATE 77777777-7777-7777-7777-777777777777: control=none, audit rows=1, epoch_seq.last_value=8
ERROR:  sync_control_audit_inconsistent(audit_without_control)
```
Примечания. G-1: строка `P 55.769 -> replay(...)` — метка момента вызова; ответ получен после `O 57.175 operator COMMIT` (`ON CONFLICT DO NOTHING` ждал транзакцию оператора).
`epoch_seq.last_value=2` при `epoch 1` у строки оператора — значение, взятое RPC и потерянное при `n=0` (sequence не плотный, §9). G-7: в опыте RPC завершился сырой
`unique_violation`; реальный RPC переводит его в `sync_control_audit_inconsistent`. Итог G-7 — control **не** осталась, следующий вызов fail-closed (`audit_without_control`).
