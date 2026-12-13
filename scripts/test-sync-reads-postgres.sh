#!/usr/bin/env bash
# SYNC-02: the control read takes no row lock. Independent real PostgreSQL sessions on the THROWAWAY database only.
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
H=00000000-0000-4000-8000-000000002833
wait_sql() {
  for i in $(seq 1 100); do [[ $(q "$1") = t ]] && return 0; sleep 0.05; done
  echo "FAIL barrier not observed: $1"; exit 1
}
# The API read exactly as PostgREST runs it: authenticated role, verified sub, one statement. 2 s budget.
read_sql="BEGIN; SELECT set_config('request.jwt.claim.sub','$H',true) IS NULL; SET LOCAL ROLE authenticated; SET LOCAL statement_timeout='2s';
 SELECT r->>'lifecycle' || ':' || (r->>'dataEpoch') || ':' || (r->>'controlRevision') FROM (SELECT public.sync_account_control('test-project',1,2) r) s; COMMIT;"
read_control() { psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" -c "$read_sql" | tail -1; }
stored() { q "SELECT lifecycle || ':' || data_epoch || ':' || control_revision FROM sync_internal.account_control WHERE user_id='$H'"; }
hold() { # $1 app name, $2 statements; the transaction stays open until release
  mkfifo "$TMP/release"
  { printf '%s\n' "SET application_name='$1'; BEGIN; $2 SELECT '${1}_ready';"; cat "$TMP/release"; } |
    psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" >"$TMP/$1.out" 2>&1 & hold_pid=$!
  wait_sql "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='$1' AND state='idle in transaction' AND query LIKE '%${1}_ready%')"
}
release() { printf '%s\n' "$1" >"$TMP/release"; wait "$hold_pid"; rm "$TMP/release"; }

q "INSERT INTO auth.users(id,email) VALUES('$H','sync-read@test.invalid');
 INSERT INTO sync_internal.account_control(user_id,project,lifecycle) VALUES('$H','test-project','active');" >/dev/null
E=$(q "SELECT data_epoch FROM sync_internal.account_control WHERE user_id='$H'")
R=$(q "SELECT control_revision FROM sync_internal.account_control WHERE user_id='$H'")
[[ $(read_control) = "active:$E:$R" ]]

# 1. A domain transaction holds lock_account (row FOR UPDATE) for its whole write: the read must not wait for it.
hold sync02_domain "SELECT sync_internal.lock_account('$H','test-project',$E,1,2);"
[[ $(read_control) = "active:$E:$R" ]]
release COMMIT
echo 'PASS read does not wait for an open domain write (no FOR SHARE)'

# 2. An uncommitted reset: the read returns the last COMMITTED metadata at once, never the uncommitted epoch.
hold sync02_reset "SELECT pg_advisory_xact_lock_shared(public.account_deletion_lock_key('$H')); SELECT 1 FROM sync_internal.account_control WHERE user_id='$H' FOR UPDATE; UPDATE sync_internal.account_control SET lifecycle='resetting' WHERE user_id='$H';"
[[ $(read_control) = "active:$E:$R" ]]
release COMMIT
reset=$(read_control)
[[ "$reset" = "$(stored)" ]]
E2=$(q "SELECT data_epoch FROM sync_internal.account_control WHERE user_id='$H'")
R2=$(q "SELECT control_revision FROM sync_internal.account_control WHERE user_id='$H'")
[[ "$reset" = "resetting:$E2:$R2" && $(q "SELECT $E2 > $E AND $R2 > $R") = t ]]
q "UPDATE sync_internal.account_control SET lifecycle='active' WHERE user_id='$H'" >/dev/null
R3=$(q "SELECT control_revision FROM sync_internal.account_control WHERE user_id='$H'")
[[ $(read_control) = "active:$E2:$R3" && $(q "SELECT $R3 > $R2") = t ]]
echo 'PASS uncommitted reset is invisible; committed reset and completion are read with newer revisions'

# 3. Deletion request queued behind a domain write: a read issued meanwhile waits for the request (shared deletion
#    lock), then reports deleted at revision + 1. It never reports active once the marker is committed.
hold sync02_domain "SELECT sync_internal.lock_account('$H','test-project',$E2,1,2);"
PGAPPNAME=sync02_delete psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" -c "SET ROLE service_role; SELECT public.account_deletion_begin('$H');" >"$TMP/delete.out" 2>&1 & delete_pid=$!
wait_sql "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='sync02_delete' AND wait_event_type='Lock')"
PGAPPNAME=sync02_read psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" -c "$read_sql" >"$TMP/read.out" 2>&1 & read_pid=$!
wait_sql "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='sync02_read' AND wait_event_type='Lock')"
release COMMIT
wait "$delete_pid"; wait "$read_pid"
[[ $(tail -1 "$TMP/read.out") = "deleted:$E2:$((R3 + 1))" ]]
[[ $(read_control) = "deleted:$E2:$((R3 + 1))" ]]
[[ $(stored) = "active:$E2:$R3" ]]
echo 'PASS read during a deletion request reports deleted at revision + 1; stored row frozen'

# 4. Erasure: the cascade removes the row; a direct DELETE before it is refused.
if q "DELETE FROM sync_internal.account_control WHERE user_id='$H'" >"$TMP/del.out" 2>&1; then echo 'FAIL direct delete accepted'; exit 1; fi
grep -q sync_control_delete_forbidden "$TMP/del.out"
q "DELETE FROM auth.users WHERE id='$H'" >/dev/null
[[ $(q "SELECT count(*) FROM sync_internal.account_control WHERE user_id='$H'") = 0 ]]
echo 'PASS only the auth-user cascade removes control'
