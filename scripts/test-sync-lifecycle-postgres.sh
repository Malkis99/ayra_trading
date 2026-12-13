#!/usr/bin/env bash
# SYNC-02: actual independent PostgreSQL sessions on the parent's THROWAWAY database only.
# Counters are server-assigned from global sequences: assertions compare order/equality, never absolute values.
set -euo pipefail
case "${PGHOST:-}" in localhost|127.0.0.1) ;; *) echo 'FAIL loopback required'; exit 2;; esac
DB=${1:-}
[[ "$DB" = ayra_deletion_chain_test ]] || { echo 'FAIL isolated deletion-chain DB required'; exit 2; }
TMP=$(mktemp -d)
trap 'rm -f "$TMP/release"; rm -f "$TMP"/*.out; rmdir "$TMP" 2>/dev/null || true' EXIT
q() { psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" -c "$1"; }
A=00000000-0000-4000-8000-000000002811
epoch() { q "SELECT data_epoch FROM sync_internal.account_control WHERE user_id='$A'"; }
revision() { q "SELECT control_revision FROM sync_internal.account_control WHERE user_id='$A'"; }
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/sync_account_lifecycle.sql >/dev/null
q "INSERT INTO auth.users(id,email) VALUES('$A','sync-race@test.invalid');
 INSERT INTO sync_internal.environment(project) VALUES('test-project');
 INSERT INTO sync_internal.account_control(user_id,project,lifecycle) VALUES('$A','test-project','active');
 CREATE SCHEMA sync_test; CREATE TABLE sync_test.probe(user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE, epoch bigint);
 ALTER TABLE sync_test.probe ENABLE ROW LEVEL SECURITY; SELECT public.account_deletion_protect_all();" >/dev/null
before=$(q "SELECT data_epoch || ':' || control_revision || ':' || lifecycle FROM sync_internal.account_control WHERE user_id='$A'")
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/migrations/0028_sync_account_lifecycle.sql >/dev/null
[[ $(q "SELECT data_epoch || ':' || control_revision || ':' || lifecycle FROM sync_internal.account_control WHERE user_id='$A'") = "$before" ]]
if psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" -f supabase/migrations/0028_sync_account_lifecycle.down.sql >"$TMP/down.out" 2>&1; then echo 'FAIL rollback accepted provisioned metadata'; exit 1; fi
grep -q sync_rollback_requires_unprovisioned_environment "$TMP/down.out"
[[ $(q "SELECT data_epoch || ':' || control_revision || ':' || lifecycle FROM sync_internal.account_control WHERE user_id='$A'") = "$before" ]]
echo 'PASS migration reapply preserves control; rollback refuses provisioned metadata'
wait_sql() {
  for i in $(seq 1 100); do [[ $(q "$1") = t ]] && return 0; sleep 0.05; done
  echo "FAIL barrier not observed: $1"; exit 1
}
writer() {
  mkfifo "$TMP/release"
  { printf "%s\n" "SET application_name='sync02_writer'; BEGIN; SELECT sync_internal.lock_account('$A','test-project',$1,1,2); INSERT INTO sync_test.probe VALUES('$A',$1); SELECT 'writer_ready';"; cat "$TMP/release"; } |
    psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" >"$TMP/writer.out" 2>&1 &
  writer_pid=$!
  wait_sql "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='sync02_writer' AND state='idle in transaction' AND query LIKE '%writer_ready%')"
}
release_writer() { printf '%s;\n' "$1" >"$TMP/release"; wait "$writer_pid"; rm "$TMP/release"; }
reset_sql="BEGIN; SELECT pg_advisory_xact_lock_shared(public.account_deletion_lock_key('$A')); SELECT 1 FROM sync_internal.account_control WHERE user_id='$A' FOR UPDATE; UPDATE sync_internal.account_control SET lifecycle='resetting' WHERE user_id='$A'; UPDATE sync_internal.account_control SET lifecycle='active' WHERE user_id='$A'; COMMIT;"
E0=$(epoch); R0=$(revision)
writer "$E0"
# An incompatible transaction times out; neither epoch nor probe may partially change.
if PGAPPNAME=sync02_timeout psql -X -qAt -v ON_ERROR_STOP=1 -v VERBOSITY=verbose -d "$DB" -c "SET lock_timeout='100ms'; $reset_sql" >"$TMP/timeout.out" 2>&1; then echo 'FAIL lock timeout not enforced'; exit 1; fi
grep -q '55P03' "$TMP/timeout.out"
[[ $(epoch) = "$E0" && $(revision) = "$R0" ]]
PGAPPNAME=sync02_reset psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" -c "$reset_sql" >"$TMP/reset.out" 2>&1 & reset_pid=$!
wait_sql "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='sync02_reset' AND wait_event_type='Lock')"
release_writer COMMIT
wait "$reset_pid"
E1=$(epoch); R1=$(revision)
[[ $(q "SELECT $E1 > $E0 AND $R1 > $R0") = t ]]
[[ $(q "SELECT count(*) FROM sync_test.probe WHERE epoch=$E0") = 1 ]]
if q "SELECT sync_internal.lock_account('$A','test-project',$E0,1,2)" >"$TMP/stale.out" 2>&1; then echo 'FAIL stale epoch accepted'; exit 1; fi
grep -q sync_epoch_mismatch "$TMP/stale.out"
echo 'PASS write-before-reset: reset waits for confirmed write; timeout rolls back; old epoch rejected'
# Reverse order: the writer starts before reset commits, waits, then checks the NEW row.
mkfifo "$TMP/release"
{ printf '%s\n' "SET application_name='sync02_reset_first'; BEGIN; SELECT pg_advisory_xact_lock_shared(public.account_deletion_lock_key('$A')); SELECT 1 FROM sync_internal.account_control WHERE user_id='$A' FOR UPDATE; UPDATE sync_internal.account_control SET lifecycle='resetting' WHERE user_id='$A'; SELECT 'reset_ready';"; cat "$TMP/release"; } |
  psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" >"$TMP/reset-first.out" 2>&1 & reset_pid=$!
wait_sql "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='sync02_reset_first' AND state='idle in transaction' AND query LIKE '%reset_ready%')"
PGAPPNAME=sync02_stale psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" -c "BEGIN; SELECT sync_internal.lock_account('$A','test-project',$E1,1,2); INSERT INTO sync_test.probe VALUES('$A',$E1); COMMIT;" >"$TMP/stale.out" 2>&1 & stale_pid=$!
wait_sql "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='sync02_stale' AND wait_event_type='Lock')"
printf '%s\n' "UPDATE sync_internal.account_control SET lifecycle='active' WHERE user_id='$A'; COMMIT;" >"$TMP/release"
wait "$reset_pid"; rm "$TMP/release"
if wait "$stale_pid"; then echo 'FAIL stale waiting writer committed'; exit 1; fi
grep -q sync_epoch_mismatch "$TMP/stale.out"
[[ $(q "SELECT count(*) FROM sync_test.probe") = 1 ]]
E2=$(epoch)
[[ $(q "SELECT $E2 > $E1") = t ]]
q "BEGIN; SELECT sync_internal.lock_account('$A','test-project',$E2,1,2); INSERT INTO sync_test.probe VALUES('$A',$E2); ROLLBACK;" >/dev/null
[[ $(q "SELECT count(*) FROM sync_test.probe") = 1 ]]
echo 'PASS reset-before-write: waiting writer rejects new epoch; aborted domain transaction leaves no write'
R2=$(revision)
writer "$E2"
PGAPPNAME=sync02_deletion psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" -c "SET ROLE service_role; SELECT public.account_deletion_begin('$A');" >"$TMP/delete.out" 2>&1 & delete_pid=$!
wait_sql "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='sync02_deletion' AND wait_event_type='Lock')"
release_writer COMMIT
wait "$delete_pid"
# Deletion stores nothing in control: the marker makes it deleted; the stored row is frozen.
[[ $(q "SELECT control_revision || ':' || lifecycle FROM sync_internal.account_control WHERE user_id='$A'") = "$R2:active" ]]
if q "SELECT sync_internal.lock_account('$A','test-project',$E2,1,2)" >"$TMP/deleted.out" 2>&1; then echo 'FAIL writer after deletion accepted'; exit 1; fi
grep -q sync_account_deleted "$TMP/deleted.out"
q "DELETE FROM auth.users WHERE id='$A'" >/dev/null
[[ $(q 'SELECT count(*) FROM sync_internal.account_control') = 0 ]]
[[ $(q 'SELECT count(*) FROM sync_test.probe') = 0 ]]
[[ $(q 'SELECT count(*) FROM public.account_deletion_coverage()') = 0 ]]
echo 'PASS deletion barrier serializes with writer; cascade removes control/probe, no coverage gaps'

bash scripts/test-sync-reads-postgres.sh "$DB"
bash scripts/test-sync-isolation-postgres.sh "$DB"
bash scripts/test-sync-rollback-postgres.sh
