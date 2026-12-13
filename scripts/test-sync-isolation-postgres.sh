#!/usr/bin/env bash
# SYNC-02 isolation contract: the barrier works only in READ COMMITTED and refuses every other level itself.
# Independent real PostgreSQL sessions on the THROWAWAY database only.
set -euo pipefail
case "${PGHOST:-}" in localhost|127.0.0.1) ;; *) echo 'FAIL loopback required'; exit 2;; esac
DB=${1:-}
[[ "$DB" = ayra_deletion_chain_test ]] || { echo 'FAIL isolated deletion-chain DB required'; exit 2; }
TMP=$(mktemp -d)
cleanup() {
  code=$?
  if [[ "$code" != 0 ]]; then for out in "$TMP"/*.out; do [[ -f "$out" ]] && { echo "DIAGNOSTIC $out"; tail -5 "$out"; }; done; fi
  for pid in $(jobs -pr); do kill "$pid" 2>/dev/null || true; done
  rm -f "$TMP/release" "$TMP"/*.out; rmdir "$TMP" 2>/dev/null || true
}
trap cleanup EXIT
q() { psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" -c "$1"; }
wait_sql() {
  for i in $(seq 1 100); do [[ $(q "$1") = t ]] && return 0; sleep 0.05; done
  echo "FAIL barrier not observed: $1"; exit 1
}
user() { echo "00000000-0000-4000-8000-0000000028$1"; }
provision() { q "INSERT INTO auth.users(id,email) VALUES('$1','iso-$1@test.invalid');
  INSERT INTO sync_internal.account_control(user_id,project,lifecycle) VALUES('$1','test-project','active');" >/dev/null; }
epoch() { q "SELECT data_epoch FROM sync_internal.account_control WHERE user_id='$1'"; }
probes() { q "SELECT count(*) FROM sync_test.probe WHERE user_id='$1'"; }
# Session A opens a transaction at level $2 and takes its snapshot with a first query; it stays open until released.
open_tx() {
  mkfifo "$TMP/release"
  { printf '%s\n' "SET application_name='$1'; BEGIN ISOLATION LEVEL $2; SELECT count(*) FROM sync_internal.account_control; SELECT '${1}_ready';"; cat "$TMP/release"; } |
    psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" >"$TMP/$1.out" 2>&1 & tx_pid=$!
  wait_sql "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='$1' AND state='idle in transaction' AND query LIKE '%${1}_ready%')"
}
# Finish session A with $1; returns psql's status.
finish_tx() { printf '%s\n' "$1" >"$TMP/release"; local rc=0; wait "$tx_pid" || rc=$?; rm "$TMP/release"; return $rc; }
delete_account() { q "SET ROLE service_role; SELECT public.account_deletion_begin('$1');" >/dev/null; }
write_sql() { echo "SELECT sync_internal.lock_account('$1','test-project',$2,1,2); INSERT INTO sync_test.probe VALUES('$1',$2); COMMIT;"; }

# 1. REPEATABLE READ with a snapshot older than a committed deletion: the stale snapshot would not see the marker.
U=$(user 41); provision "$U"; E=$(epoch "$U")
open_tx sync02_rr REPEATABLE\ READ
delete_account "$U"
if finish_tx "$(write_sql "$U" "$E")"; then echo 'FAIL stale REPEATABLE READ writer committed after deletion'; exit 1; fi
grep -q sync_isolation_unsupported "$TMP/sync02_rr.out"
[[ $(probes "$U") = 0 ]]
echo 'PASS REPEATABLE READ with a pre-deletion snapshot is refused before any write'

# 2. SERIALIZABLE is refused as well, even for a live active account and the current epoch.
U=$(user 42); provision "$U"; E=$(epoch "$U")
open_tx sync02_ser SERIALIZABLE
if finish_tx "$(write_sql "$U" "$E")"; then echo 'FAIL SERIALIZABLE writer accepted'; exit 1; fi
grep -q sync_isolation_unsupported "$TMP/sync02_ser.out"
[[ $(probes "$U") = 0 ]]
echo 'PASS SERIALIZABLE is refused (fail closed, no write)'

# 3. READ COMMITTED transaction opened before a committed deletion: the barrier reads a fresh snapshot and refuses.
U=$(user 43); provision "$U"; E=$(epoch "$U")
open_tx sync02_rc READ\ COMMITTED
delete_account "$U"
if finish_tx "$(write_sql "$U" "$E")"; then echo 'FAIL READ COMMITTED writer after confirmed deletion'; exit 1; fi
grep -q sync_account_deleted "$TMP/sync02_rc.out"
[[ $(probes "$U") = 0 ]]
echo 'PASS READ COMMITTED writer after a confirmed deletion is refused'

# 4. READ COMMITTED transaction opened before a committed reset: the stale epoch is refused.
U=$(user 44); provision "$U"; E=$(epoch "$U")
open_tx sync02_rc_reset READ\ COMMITTED
q "UPDATE sync_internal.account_control SET lifecycle='resetting' WHERE user_id='$U'; UPDATE sync_internal.account_control SET lifecycle='active' WHERE user_id='$U';" >/dev/null
if finish_tx "$(write_sql "$U" "$E")"; then echo 'FAIL READ COMMITTED writer with pre-reset epoch'; exit 1; fi
grep -q sync_epoch_mismatch "$TMP/sync02_rc_reset.out"
E2=$(epoch "$U"); [[ $(q "SELECT $E2 > $E") = t && $(probes "$U") = 0 ]]
q "BEGIN; $(write_sql "$U" "$E2")" >/dev/null
[[ $(probes "$U") = 1 ]]
echo 'PASS READ COMMITTED writer with a pre-reset epoch is refused; the new epoch writes'

# 5. Lifecycle changes and the control read also refuse a non-READ-COMMITTED transaction.
U=$(user 45); provision "$U"; E=$(epoch "$U")
for level in 'REPEATABLE READ' SERIALIZABLE; do
  out=$(psql -X -qAt -d "$DB" -c "BEGIN ISOLATION LEVEL $level; UPDATE sync_internal.account_control SET lifecycle='resetting' WHERE user_id='$U'; COMMIT;" 2>&1 || true)
  grep -q sync_isolation_unsupported <<<"$out"
  out=$(psql -X -qAt -d "$DB" -c "BEGIN ISOLATION LEVEL $level; SELECT set_config('request.jwt.claim.sub','$U',true) IS NULL; SET LOCAL ROLE authenticated; SELECT public.sync_account_control('test-project',1,2); COMMIT;" 2>&1 || true)
  grep -q sync_isolation_unsupported <<<"$out"
done
[[ $(q "SELECT lifecycle || ':' || data_epoch FROM sync_internal.account_control WHERE user_id='$U'") = "active:$E" ]]
echo 'PASS lifecycle update and control read refuse REPEATABLE READ / SERIALIZABLE'

# 6. Normal path: READ COMMITTED write of an active account at the current epoch commits.
q "BEGIN; $(write_sql "$U" "$E")" >/dev/null
[[ $(probes "$U") = 1 ]]
echo 'PASS READ COMMITTED write of an active account at the current epoch commits'

# 7. Cleanup through the account cascade (deleted accounts included).
for n in 41 42 43 44 45; do q "DELETE FROM auth.users WHERE id='$(user $n)'" >/dev/null; done
[[ $(q "SELECT count(*) FROM sync_internal.account_control WHERE user_id::text LIKE '00000000-0000-4000-8000-00000000284%'") = 0 ]]
[[ $(q "SELECT count(*) FROM sync_test.probe WHERE user_id::text LIKE '00000000-0000-4000-8000-00000000284%'") = 0 ]]
echo 'PASS cascade removes control and probe rows of every isolation test account'
