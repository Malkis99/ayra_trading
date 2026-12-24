#!/usr/bin/env bash
# JOURNAL-02 (0034): journal revisions under real concurrency: independent sessions on the THROWAWAY database only.
# Called by scripts/test-deletion-production-chain.sh (the chain Production will have); PGlite has one connection.
set -euo pipefail
case "${PGHOST:-}" in localhost|127.0.0.1) ;; *) echo 'FAIL loopback required'; exit 2;; esac
DB=${1:-}
[[ "$DB" = ayra_deletion_chain_test ]] || { echo 'FAIL isolated deletion-chain DB required'; exit 2; }
TMP=$(mktemp -d)
cleanup() { local code=$?; [[ "$code" = 0 ]] || tail -n 5 "$TMP"/*.out 2>/dev/null || true; rm -rf "$TMP"; }
trap cleanup EXIT
fail() { echo "FAIL $1"; exit 1; }
q() { psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" -c "$1"; }
U=00000000-0000-4000-8000-000000003401
q "INSERT INTO auth.users(id,email) VALUES('$U','rev-race@test.invalid');
   INSERT INTO public.user_features(user_id,cloud_sync) VALUES('$U',true) ON CONFLICT(user_id) DO UPDATE SET cloud_sync=true;" >/dev/null
switch() { q "UPDATE public.user_features SET journal_revision_required=$1 WHERE user_id='$U'" >/dev/null; }
stored() { q "SELECT revision || '|' || (data->>'m') FROM public.journal_notes WHERE user_id='$U' AND id='$1'"; }
# The app's upsert: id, marker, expectation ('' = an old client without the column). Every write is later than the last one.
T=0
upsert() {
  local at="2026-10-01T10:00:00Z" col='' val='' set=''
  if [[ -n "$3" ]]; then col=',expected_revision'; val=",$3"; set=',expected_revision=EXCLUDED.expected_revision'; fi
  echo "INSERT INTO public.journal_notes(id,data$col) VALUES('$1',jsonb_build_object('id','$1','m','$2','updatedAt','$at'::timestamptz + make_interval(secs => $T))$val)
    ON CONFLICT(user_id,id) DO UPDATE SET id=EXCLUDED.id,data=EXCLUDED.data$set RETURNING 'taken ' || revision;"
}
# name, sql: one session of the signed-in person, one transaction
session() {
  PGAPPNAME="$1" psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" >"$TMP/$1.out" 2>&1 <<SQL
BEGIN;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','$U',true) \g /dev/null
$2
COMMIT;
SQL
}
wait_sql() { for _ in $(seq 1 200); do [[ $(q "$1") = t ]] && return 0; sleep 0.02; done; fail "not observed: $1"; }
answer() { grep -oE 'taken [0-9]+|journal_[a-z_]+|account_deletion_in_progress|deadlock' "$TMP/$1.out" | head -1 || true; }
# A writes and keeps its transaction open; B writes the same record and must be seen WAITING for A; then A commits.
race() {
  T=$((T + 1)); local a b; a=$(upsert "$1" A "$2"); T=$((T + 1)); b=$(upsert "$1" B "$3")
  session "rev_a" "$a
SELECT pg_advisory_xact_lock(3402) \g /dev/null" & local pa=$!
  wait_sql "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='rev_a' AND wait_event_type='Lock')"
  session "rev_b" "$b" & local pb=$!
  wait_sql "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='rev_b' AND wait_event_type='Lock')"
  kill "$holder" 2>/dev/null || true; wait "$holder" 2>/dev/null || true
  wait "$pa" || true; wait "$pb" || true
}
hold() { # a separate session keeps the gate closed until race() opens it
  PGAPPNAME=rev_gate psql -X -qAt -d "$DB" -c "SELECT pg_advisory_lock(3402)" -c "SELECT pg_sleep(60)" >/dev/null 2>&1 & holder=$!
  wait_sql "SELECT EXISTS(SELECT 1 FROM pg_locks WHERE locktype='advisory' AND objid=3402 AND granted)"
}
open_gate() { q "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name='rev_gate'" >/dev/null; }
# killing psql does not always end its backend at once: end it on the server
kill() { open_gate; builtin kill "$@"; }

for sw in false true; do
  switch "$sw"; id="n_$sw"
  hold; race "$id" 0 0
  [[ $(answer rev_a) = 'taken 1' && -z $(answer rev_b) && $(stored "$id") = '1|A' ]] || fail "two creations, switch $sw: a=$(answer rev_a) b=$(answer rev_b) stored=$(stored "$id")"
  hold; race "$id" 1 1
  [[ $(answer rev_a) = 'taken 2' && -z $(answer rev_b) && $(stored "$id") = '2|A' ]] || fail "two changes, switch $sw: a=$(answer rev_a) b=$(answer rev_b) stored=$(stored "$id")"
  echo "PASS switch $sw: two sessions create one record, then change it from one revision: the second waits and is not taken"
done
switch false; hold; race n_old '' 0
[[ $(answer rev_a) = 'taken 1' && -z $(answer rev_b) && $(stored n_old) = '1|A' ]] || fail "old client creates first: b=$(answer rev_b) stored=$(stored n_old)"
hold; race n_old '' 1
[[ $(answer rev_a) = 'taken 2' && -z $(answer rev_b) && $(stored n_old) = '2|A' ]] || fail "old client changes first: b=$(answer rev_b) stored=$(stored n_old)"
echo 'PASS switch off: a new client never overwrites a change an old client is just committing'
switch true; hold; race n_old 2 ''
[[ $(answer rev_a) = 'taken 3' && $(answer rev_b) = journal_revision_required && $(stored n_old) = '3|A' ]] || fail "old client second, switch on: b=$(answer rev_b) stored=$(stored n_old)"
echo 'PASS switch on: an old client waiting for a change is refused, the change stays'

pids=(); for i in $(seq 1 12); do T=$((T + 1)); session "rev_p$i" "$(upsert n_old "p$i" 3)" & pids+=($!); done
for p in "${pids[@]}"; do wait "$p" || true; done
taken=$(cat "$TMP"/rev_p*.out | grep -c '^taken 4$' || true); errors=$(cat "$TMP"/rev_p*.out | grep -c ERROR || true)
[[ "$taken" = 1 && "$errors" = 0 && $(stored n_old) = 4\|p* ]] || fail "12 parallel: taken=$taken errors=$errors stored=$(stored n_old)"
echo 'PASS 12 sessions from one revision: exactly one taken, 11 not taken, no error'

# Batches of the same new ids in opposite order, one statement each, as the app sends them
batch() { echo "INSERT INTO public.journal_notes(id,data,expected_revision) SELECT i, jsonb_build_object('id',i,'m','$1','updatedAt','2026-10-01T10:00:00Z'), 0
  FROM (SELECT 'b$2_' || g AS i FROM generate_series(1,60) g ORDER BY g $3) x ON CONFLICT(user_id,id) DO UPDATE SET data=EXCLUDED.data, expected_revision=EXCLUDED.expected_revision;"; }
for r in 1 2 3 4 5; do
  session "rev_up$r" "$(batch up "$r" ASC)" & a=$!; session "rev_down$r" "$(batch down "$r" DESC)" & b=$!
  wait "$a" || fail "batch up $r"; wait "$b" || fail "batch down $r"
done
mixed=$(q "SELECT count(*) FROM (SELECT split_part(id,'_',1) FROM public.journal_notes WHERE user_id='$U' AND id LIKE 'b%\_%' GROUP BY 1 HAVING count(DISTINCT data->>'m') <> 1 OR count(*) <> 60 OR max(revision) <> 1) x")
[[ "$mixed" = 0 ]] || fail "batches: $mixed mixed"
echo 'PASS two devices upload the same 60 new records in opposite order, 5 times: no deadlock, one device wins the whole batch'

q "SET ROLE service_role; SELECT public.account_deletion_begin('$U');" >/dev/null
T=$((T + 1)); session rev_del "$(upsert n_old late 4)" || true
[[ $(answer rev_del) = account_deletion_in_progress ]] || fail "write during deletion: $(cat "$TMP/rev_del.out")"
q "DELETE FROM auth.users WHERE id='$U'" >/dev/null
echo 'PASS a right revision does not get past the account deletion'
