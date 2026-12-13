#!/usr/bin/env bash
# Actual 0028 down migration vs first provisioning, independent real PostgreSQL connections. TEST ONLY.
set -euo pipefail
case "${PGHOST:-}" in localhost|127.0.0.1) ;; *) echo 'FAIL isolated loopback required'; exit 2;; esac
TMP=$(mktemp -d)
DB=''
cleanup() {
  code=$?
  if [[ "$code" != 0 ]]; then for out in "$TMP"/*.out; do echo "DIAGNOSTIC $out"; tail -12 "$out"; done; fi
  for pid in $(jobs -pr); do kill "$pid" 2>/dev/null || true; done
  if [[ "$DB" = ayra_sync02_rollback_* ]]; then psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $DB WITH (FORCE)" >/dev/null; fi
  rm -f "$TMP/release" "$TMP"/*.out; rmdir "$TMP" 2>/dev/null || true
}
trap cleanup EXIT
q() { psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" -c "$1"; }
DOWN=supabase/migrations/0028_sync_account_lifecycle.down.sql
A=00000000-0000-4000-8000-000000002822
setup() {
  DB="ayra_sync02_rollback_${1}_${BASHPID}"
  psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "CREATE DATABASE $DB" >/dev/null
  for f in tests/stub/supabase_stub tests/stub/storage_stub migrations/0001_init migrations/0002_profile_defaults migrations/0003_nickname_cooldown migrations/0004_journal_sync migrations/0005_journal_attachments migrations/0008_market_sync migrations/0011_notifications migrations/0023_account_deletion migrations/0024_account_deletion_reauth migrations/0027_account_deletion_coverage migrations/0028_sync_account_lifecycle; do
    psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "supabase/$f.sql" >/dev/null 2>"$TMP/setup.out"
  done
  q "INSERT INTO auth.users(id,email) VALUES('$A','rollback-race@test.invalid')" >/dev/null
}
finish() { psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "DROP DATABASE $DB" >/dev/null; DB=''; }
wait_sql() {
  for i in $(seq 1 100); do [[ $(q "$1") = t ]] && return 0; sleep 0.05; done
  echo "FAIL expected database barrier: $1"; exit 1
}
provision="SELECT 1 FROM auth.users WHERE id='$A' FOR KEY SHARE; INSERT INTO sync_internal.environment(project) VALUES('test-project'); INSERT INTO sync_internal.account_control(user_id,project,lifecycle) VALUES('$A','test-project','active'); SELECT 'issued:' || data_epoch || ':' || control_revision FROM sync_internal.account_control WHERE user_id='$A';"
hold_provision() {
  mkfifo "$TMP/release"
  { printf '%s\n' "SET application_name='sync02_provision_hold'; BEGIN; $provision SELECT 'provision_ready';"; cat "$TMP/release"; } |
    psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" >"$TMP/provision.out" 2>&1 & provision_pid=$!
  wait_sql "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='sync02_provision_hold' AND state='idle in transaction' AND query LIKE '%provision_ready%')"
}
commit_provision() { printf '%s\n' 'COMMIT;' >"$TMP/release"; wait "$provision_pid"; rm "$TMP/release"; }
assert_preserved() {
  # The server-issued counters seen inside the provisioning transaction are exactly what survives.
  issued=$(grep '^issued:' "$TMP/provision.out")
  [[ -n "$issued" && $(q "SELECT 'issued:' || data_epoch || ':' || control_revision FROM sync_internal.account_control WHERE user_id='$A'") = "$issued" ]]
  [[ $(q "SELECT to_regprocedure('public.sync_account_control(text,integer,integer)') IS NOT NULL AND to_regclass('sync_internal.data_epoch_seq') IS NOT NULL
    AND to_regclass('sync_internal.control_revision_seq') IS NOT NULL AND EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='sync_control_delete_guard')") = t ]]
}
# Provisioning owns row-exclusive locks first. The down guard must wait, then see the committed epoch and refuse.
setup provision_first
hold_provision
PGAPPNAME=sync02_down_wait psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" -f "$DOWN" >"$TMP/down.out" 2>&1 & down_pid=$!
wait_sql "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='sync02_down_wait' AND wait_event_type='Lock')"
commit_provision
if wait "$down_pid"; then echo 'FAIL down removed committed epoch'; exit 1; fi
grep -q sync_rollback_requires_unprovisioned_environment "$TMP/down.out"
assert_preserved
finish
echo 'PASS provisioning-first: actual down waits, refuses, preserves confirmed epoch/control/schema'
# Down owns BOTH exclusive locks first. Pause only at a test marker; all actual down statements remain unchanged.
setup down_first
mkfifo "$TMP/release"
{ sed -n '1,/^LOCK TABLE sync_internal.environment/p' "$DOWN"; printf '%s\n' "SET application_name='sync02_down_hold'; SELECT 'down_locked';"; cat "$TMP/release"; sed '1,/^LOCK TABLE sync_internal.environment/d' "$DOWN"; } |
  psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" >"$TMP/down.out" 2>&1 & down_pid=$!
wait_sql "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='sync02_down_hold' AND state='idle in transaction' AND query LIKE '%down_locked%')"
PGAPPNAME=sync02_provision_wait psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" -c "BEGIN; $provision COMMIT;" >"$TMP/provision.out" 2>&1 & provision_pid=$!
wait_sql "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='sync02_provision_wait' AND wait_event_type='Lock')"
printf '%s\n' '-- release the test marker' >"$TMP/release"
wait "$down_pid"; rm "$TMP/release"
if wait "$provision_pid"; then echo 'FAIL provisioning confirmed after down'; exit 1; fi
grep -q 'does not exist' "$TMP/provision.out"
[[ $(q "SELECT to_regclass('sync_internal.account_control') IS NULL AND to_regclass('sync_internal.environment') IS NULL") = t ]]
finish
echo 'PASS rollback-first: provisioning blocks then fails; no confirmed metadata is dropped'
# Exercise the unchanged FIVE SECOND timeout in the actual file, not a substituted timeout.
setup timeout
hold_provision
if psql -X -qAt -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -d "$DB" -f "$DOWN" >"$TMP/down.out" 2>&1; then echo 'FAIL lock timeout absent'; exit 1; fi
grep -q 55P03 "$TMP/down.out"
commit_provision
assert_preserved
finish
echo 'PASS actual down lock timeout: transaction aborts, no partial schema deletion'
setup empty
psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" -f "$DOWN" >"$TMP/down.out" 2>&1
[[ $(q "SELECT to_regnamespace('sync_internal') IS NULL AND to_regprocedure('public.sync_account_control(text,integer,integer)') IS NULL") = t ]]
finish
echo 'PASS empty unprovisioned schema: actual down succeeds'

# A deletion already owns its INSERT lock. Down must wait BEFORE taking control locks, not deadlock with its trigger.
setup deletion_first
mkfifo "$TMP/release"
{ printf '%s\n' "SET application_name='sync02_delete_hold'; BEGIN; SELECT public.account_deletion_begin('$A'); SELECT 'delete_ready';"; cat "$TMP/release"; } |
  psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" >"$TMP/delete.out" 2>&1 & delete_pid=$!
wait_sql "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='sync02_delete_hold' AND state='idle in transaction' AND query LIKE '%delete_ready%')"
PGAPPNAME=sync02_down_wait psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" -f "$DOWN" >"$TMP/down.out" 2>&1 & down_pid=$!
wait_sql "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='sync02_down_wait' AND wait_event_type='Lock')"
printf '%s\n' 'COMMIT;' >"$TMP/release"; wait "$delete_pid"; rm "$TMP/release"
wait "$down_pid"
[[ $(q "SELECT public.account_deleting('$A') AND to_regclass('sync_internal.account_control') IS NULL") = t ]]
finish
echo 'PASS deletion-first: down drains marker INSERT before control locks, no trigger/drop deadlock'
# Reverse order: a deletion starts while down owns both control locks; after down commits the OLD deletion path works.
setup down_before_deletion
mkfifo "$TMP/release"
{ sed -n '1,/^LOCK TABLE sync_internal.environment/p' "$DOWN"; printf '%s\n' "SET application_name='sync02_down_hold'; SELECT 'down_locked';"; cat "$TMP/release"; sed '1,/^LOCK TABLE sync_internal.environment/d' "$DOWN"; } |
  psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" >"$TMP/down.out" 2>&1 & down_pid=$!
wait_sql "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='sync02_down_hold' AND state='idle in transaction' AND query LIKE '%down_locked%')"
PGAPPNAME=sync02_delete_wait psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" -c "SELECT public.account_deletion_begin('$A');" >"$TMP/delete.out" 2>&1 & delete_pid=$!
wait_sql "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='sync02_delete_wait' AND wait_event_type='Lock')"
printf '%s\n' '-- release' >"$TMP/release"; wait "$down_pid"; rm "$TMP/release"
wait "$delete_pid"
[[ $(q "SELECT public.account_deleting('$A') AND to_regclass('sync_internal.account_control') IS NULL") = t ]]
finish
echo 'PASS rollback-before-deletion: queued deletion uses preserved existing contract after down'
