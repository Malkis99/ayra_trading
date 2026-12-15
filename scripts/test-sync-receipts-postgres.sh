#!/usr/bin/env bash
# SYNC-03A: receipts, entity revisions, the account cursor and the feed under REAL concurrency — independent PostgreSQL
# connections on the parent's THROWAWAY deletion-chain database only. Never Supabase, never production.
# Counters come from global sequences and per-epoch rows: assertions compare stored values and order, never absolute epochs.
set -euo pipefail
case "${PGHOST:-}" in localhost|127.0.0.1) ;; *) echo 'FAIL loopback required'; exit 2;; esac
DB=${1:-}
[[ "$DB" = ayra_deletion_chain_test ]] || { echo 'FAIL isolated deletion-chain DB required'; exit 2; }
TMP=$(mktemp -d)
cleanup() {
  code=$?
  if [[ "$code" != 0 ]]; then for out in "$TMP"/*.out; do [[ -f "$out" ]] && { echo "DIAGNOSTIC $out"; tail -8 "$out"; }; done; fi
  for pid in $(jobs -pr); do kill "$pid" 2>/dev/null || true; done
  rm -f "$TMP"/*.fifo "$TMP"/*.out "$TMP"/*.pid; rmdir "$TMP" 2>/dev/null || true
}
trap cleanup EXIT
q() { psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" -c "$1"; }
fail() { echo "FAIL $1"; exit 1; }
pass() { echo "PASS $1"; }
wait_sql() { for i in $(seq 1 200); do [[ $(q "$1") = t ]] && return 0; sleep 0.05; done; fail "state not observed: $1"; }
user() { echo "00000000-0000-4000-8000-0000000029$1"; }
provision() { q "INSERT INTO auth.users(id,email) VALUES('$1','s3c-$1@test.invalid');
  INSERT INTO sync_internal.account_control(user_id,project,lifecycle) VALUES('$1','test-project','active');" >/dev/null; }
epoch() { q "SELECT data_epoch FROM sync_internal.account_control WHERE user_id='$1'"; }
op() { printf '20000000-0000-4000-8000-%012d' "$1"; }
# One command through the harness domain: user epoch op entity action expected(NULL|n) body
w() { echo "SELECT sync_conc.write('$1',$2,'$3','$4','$5',$6,'$7');"; }
head_of() { q "SELECT coalesce((SELECT head FROM sync_internal.account_cursor WHERE user_id='$1' AND data_epoch=$2),0)"; }
feed_cursors() { q "SELECT coalesce(string_agg(change_cursor::text, ',' ORDER BY change_cursor),'') FROM sync_internal.change_feed WHERE user_id='$1' AND data_epoch=$2"; }
receipt() { q "SELECT coalesce((SELECT outcome || ':' || coalesce(change_cursor::text,'-') || ':' || coalesce(conflict_reason,'-') FROM sync_internal.command_receipt WHERE user_id='$1' AND operation_id='$2'),'none')"; }
# Session $1 runs $2 in an open READ COMMITTED transaction and stays open until released with COMMIT/ROLLBACK.
hold() {
  mkfifo "$TMP/$1.fifo"
  { printf '%s\n' "BEGIN;" "$2" "SELECT '${1}_ready';"; cat "$TMP/$1.fifo"; } |
    PGAPPNAME="$1" psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" >"$TMP/$1.out" 2>&1 &
  echo $! >"$TMP/$1.pid"
  wait_sql "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='$1' AND state='idle in transaction' AND query LIKE '%${1}_ready%')"
}
release() { printf '%s\n' "$2" >"$TMP/$1.fifo"; local rc=0; wait "$(cat "$TMP/$1.pid")" || rc=$?; rm -f "$TMP/$1.fifo"; return $rc; }
# Session $1 runs the whole transaction $2 in the background (it may wait for a lock).
bg() {
  PGAPPNAME="$1" psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" >"$TMP/$1.out" 2>&1 <<<"BEGIN;
$2
COMMIT;" &
  echo $! >"$TMP/$1.pid"
}
blocked() { wait_sql "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='$1' AND wait_event_type='Lock')"; }
finish() { local rc=0; wait "$(cat "$TMP/$1.pid")" || rc=$?; return $rc; }
in_tx() { psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" <<<"BEGIN;
$1
COMMIT;" 2>&1; }

# 0. The single-session contract and the shared hash vectors, on real PostgreSQL.
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/sync_receipts_feed.sql >/dev/null
pass "tests/sync_receipts_feed.sql on PostgreSQL $(q 'SHOW server_version')"
vec=$(psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" -v vectors="$(cat supabase/tests/sync_request_hash_vectors.json)" <<'SQL'
\i supabase/tests/sync_request_hash_vectors.sql
SELECT pg_temp.check_hash_vectors(:'vectors'::jsonb);
SQL
)
pass "$vec (docs/sync-request-hash-v1.md)"

# The harness-only domain (never in a migration): begin (barrier, replay) → apply (CAS, cursor) → domain write if applied.
q "CREATE SCHEMA sync_conc;
CREATE TABLE sync_conc.note (user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE, data_epoch bigint NOT NULL,
  entity_id text NOT NULL, body text, deleted boolean NOT NULL, revision bigint NOT NULL, PRIMARY KEY (user_id, data_epoch, entity_id));
CREATE FUNCTION sync_conc.note_guard() RETURNS trigger LANGUAGE plpgsql AS \$\$ BEGIN
  NEW.revision := sync_internal.require_applied(NEW.user_id, NEW.data_epoch, 'probe', NEW.entity_id); RETURN NEW; END \$\$;
CREATE TRIGGER note_guard BEFORE INSERT OR UPDATE ON sync_conc.note FOR EACH ROW EXECUTE FUNCTION sync_conc.note_guard();
CREATE FUNCTION sync_conc.write(p_user uuid, p_epoch bigint, p_op uuid, p_entity text, p_action text, p_expected bigint, p_body text)
RETURNS jsonb LANGUAGE plpgsql AS \$\$
DECLARE b jsonb; a jsonb;
BEGIN
  b := sync_internal.begin_command(p_user,'test-project',p_epoch,1,2,p_op,'probe','probe.write',p_entity,p_action,p_expected,
    jsonb_build_object('body', p_body));
  IF b->>'status' = 'replay' THEN RETURN b; END IF;
  a := sync_internal.apply_change();
  IF a->>'outcome' = 'applied' THEN
    INSERT INTO sync_conc.note VALUES (p_user, p_epoch, p_entity, p_body, p_action = 'delete', 0)
      ON CONFLICT (user_id, data_epoch, entity_id) DO UPDATE SET body = EXCLUDED.body, deleted = EXCLUDED.deleted;
  END IF;
  RETURN a;
END \$\$;" >/dev/null

U=$(user 01); provision "$U"; E=$(epoch "$U")

# 1. T22: a slow first transaction holds its cursor; the second writer waits on the account barrier; a reader sees
#    nothing uncommitted; commit order = cursor order; an abort after the allocation leaves no gap.
hold s1 "$(w "$U" "$E" "$(op 1)" n1 create NULL one)"
bg s2 "$(w "$U" "$E" "$(op 2)" n2 create NULL two)"
blocked s2
[[ $(head_of "$U" "$E") = 0 && $(feed_cursors "$U" "$E") = "" ]] || fail "T22 reader saw an uncommitted cursor"
release s1 COMMIT; finish s2
[[ $(receipt "$U" "$(op 1)") = applied:1:- && $(receipt "$U" "$(op 2)") = applied:2:- && $(feed_cursors "$U" "$E") = 1,2 ]] || fail "T22 commit order"
hold s3 "$(w "$U" "$E" "$(op 3)" n3 create NULL three)"
bg s4 "$(w "$U" "$E" "$(op 4)" n4 create NULL four)"
blocked s4
release s3 ROLLBACK; finish s4
[[ $(receipt "$U" "$(op 3)") = none && $(receipt "$U" "$(op 4)") = applied:3:- && $(feed_cursors "$U" "$E") = 1,2,3 && $(head_of "$U" "$E") = 3 ]] \
  || fail "T22 abort after allocation left a gap: $(feed_cursors "$U" "$E")"
[[ $(q "SELECT count(*) FROM sync_conc.note WHERE user_id='$U' AND entity_id='n3'") = 0 ]] || fail "aborted domain write persisted"
pass "T22 cursor = commit order (slow first writer, waiting second, reader sees no uncommitted change); abort after allocation leaves no gap"

# 2. Concurrent duplicate command: the second copy waits, then replays the stored result (one effect). If the first
#    copy aborts, the second applies once.
hold s5 "$(w "$U" "$E" "$(op 5)" n5 create NULL five)"
bg s6 "$(w "$U" "$E" "$(op 5)" n5 create NULL five)"
blocked s6
release s5 COMMIT; finish s6
grep -q '"status": "replay"' "$TMP/s6.out" || fail "duplicate did not replay"
[[ $(receipt "$U" "$(op 5)") = applied:4:- && $(q "SELECT count(*) FROM sync_internal.change_feed WHERE operation_id='$(op 5)'") = 1 && $(head_of "$U" "$E") = 4 ]] || fail "duplicate created a second effect"
hold s7 "$(w "$U" "$E" "$(op 7)" n7 create NULL seven)"
bg s8 "$(w "$U" "$E" "$(op 7)" n7 create NULL seven)"
blocked s8
release s7 ROLLBACK; finish s8
[[ $(receipt "$U" "$(op 7)") = applied:5:- && $(head_of "$U" "$E") = 5 ]] || fail "duplicate after abort"
pass "concurrent duplicate command: one effect, the waiting copy replays; after an abort the copy applies once"

# 3. Same operationId with a different payload, concurrently: the waiting copy is refused; the stored hash is the first.
hold s9 "$(w "$U" "$E" "$(op 9)" n9 create NULL alpha)"
bg s10 "$(w "$U" "$E" "$(op 9)" n9 create NULL beta)"
blocked s10
release s9 COMMIT
if finish s10; then fail "same operationId with another payload accepted"; fi
grep -q sync_operation_conflict "$TMP/s10.out" || fail "expected sync_operation_conflict"
[[ $(q "SELECT request_hash = sync_internal.request_hash('probe','probe.write','n9','create',NULL,jsonb_build_object('body','alpha')) FROM sync_internal.command_receipt WHERE operation_id='$(op 9)'") = t ]] || fail "stored hash changed"
[[ $(q "SELECT body FROM sync_conc.note WHERE user_id='$U' AND entity_id='n9'") = alpha && $(head_of "$U" "$E") = 6 ]] || fail "payload mismatch changed data"
pass "same operationId, different payload: refused (sync_operation_conflict); stored receipt and data unchanged"

# 4. T07/T11 lost ACK and retry: the commit happened, the answer was lost; a new connection retries and gets the
#    same result; nothing new is allocated.
first=$(in_tx "$(w "$U" "$E" "$(op 11)" n11 create NULL eleven)")
retry=$(in_tx "$(w "$U" "$E" "$(op 11)" n11 create NULL eleven)")
grep -q '"outcome": "applied"' <<<"$first" && grep -q '"status": "replay"' <<<"$retry" || fail "lost ACK retry: $first / $retry"
[[ $(q "SELECT change_cursor FROM sync_internal.command_receipt WHERE operation_id='$(op 11)'") = 7 && $(head_of "$U" "$E") = 7 ]] || fail "retry allocated again"
grep -q '"cursor": "7"' <<<"$first" && grep -q '"cursor": "7"' <<<"$retry" || fail "retry answer differs"
pass "T07/T11 lost ACK: the retry returns the same applied result (cursor 7), no second effect"

# 5. T04: two sessions update the same entity from the same base: one applied, one conflict (revision), the cursor
#    advances once, the winner's data stays, both outcomes are stored.
hold s12 "$(w "$U" "$E" "$(op 12)" n1 update 1 A)"
bg s13 "$(w "$U" "$E" "$(op 13)" n1 update 1 B)"
blocked s13
release s12 COMMIT; finish s13
[[ $(receipt "$U" "$(op 12)") = applied:8:- && $(receipt "$U" "$(op 13)") = conflict:-:revision ]] || fail "T04 outcomes: $(receipt "$U" "$(op 12)") $(receipt "$U" "$(op 13)")"
[[ $(q "SELECT conflict_revision FROM sync_internal.command_receipt WHERE operation_id='$(op 13)'") = 8 && $(head_of "$U" "$E") = 8 ]] || fail "T04 cursor/conflict revision"
[[ $(q "SELECT body || ':' || revision FROM sync_conc.note WHERE user_id='$U' AND entity_id='n1'") = A:8 ]] || fail "T04 winner"
pass "T04 same base on two connections: one applied (revision 8), one conflict (revision, server revision 8); conflict allocates nothing"

# 6. T21: delete on one connection, update from the old base on another: tombstone wins, the update conflicts as
#    tombstoned; a later create of the same id cannot resurrect it.
hold s14 "$(w "$U" "$E" "$(op 14)" n2 delete 2 '')"
bg s15 "$(w "$U" "$E" "$(op 15)" n2 update 2 edited)"
blocked s15
release s14 COMMIT; finish s15
recreate=$(in_tx "$(w "$U" "$E" "$(op 16)" n2 create NULL reborn)")
[[ $(receipt "$U" "$(op 14)") = applied:9:- && $(receipt "$U" "$(op 15)") = conflict:-:tombstoned && $(receipt "$U" "$(op 16)") = conflict:-:tombstoned ]] || fail "T21 outcomes"
[[ $(q "SELECT tombstone FROM sync_internal.entity_revision WHERE user_id='$U' AND entity_id='n2'") = t && $(head_of "$U" "$E") = 9 ]] || fail "T21 tombstone"
pass "T21 delete vs concurrent update: tombstone kept, update and re-create conflict (tombstoned), no resurrection"

# 7. Abort after the domain mutation, commit without apply_change, duplicate apply_change, hand-made incomplete change:
#    all roll back entirely at the real COMMIT.
out=$(in_tx "$(w "$U" "$E" "$(op 17)" n17 create NULL x) SELECT 1/0;" || true)
grep -q 'division by zero' <<<"$out" || fail "abort after domain write: $out"
[[ $(receipt "$U" "$(op 17)") = none && $(q "SELECT count(*) FROM sync_conc.note WHERE entity_id='n17'") = 0 && $(head_of "$U" "$E") = 9 ]] || fail "abort after domain mutation left data"
out=$(in_tx "SELECT sync_internal.begin_command('$U','test-project',$E,1,2,'$(op 18)','probe','probe.write','n18','create',NULL,'{}');" || true)
grep -q sync_command_unfinished <<<"$out" || fail "commit without apply_change: $out"
[[ $(receipt "$U" "$(op 18)") = none ]] || fail "unfinished command committed"
out=$(in_tx "SELECT sync_internal.begin_command('$U','test-project',$E,1,2,'$(op 19)','probe','probe.write','n19','create',NULL,'{}'); SELECT sync_internal.apply_change(); SELECT sync_internal.apply_change();" || true)
grep -q sync_command_already_finished <<<"$out" || fail "duplicate apply_change: $out"
out=$(in_tx "SELECT sync_internal.begin_command('$U','test-project',$E,1,2,'$(op 20)','probe','probe.write','n20','create',NULL,'{}');
  UPDATE sync_internal.account_cursor SET head = head + 1, operation_id = '$(op 20)' WHERE user_id = '$U' AND data_epoch = $E;
  INSERT INTO sync_internal.entity_revision(user_id,data_epoch,domain,entity_id,revision,tombstone,operation_id,changed_tx) VALUES ('$U',$E,'probe','n20',10,false,'$(op 20)',pg_current_xact_id());
  UPDATE sync_internal.command_receipt SET outcome='applied', revision=10, change_cursor=10 WHERE tx = pg_current_xact_id();" || true)
grep -q sync_applied_change_incomplete <<<"$out" || fail "receipt without feed committed: $out"
[[ $(receipt "$U" "$(op 19)") = none && $(receipt "$U" "$(op 20)") = none && $(head_of "$U" "$E") = 9 ]] || fail "a refused transaction left rows"
pass "abort after domain mutation, commit without apply_change, duplicate apply_change, receipt without feed: all refused at COMMIT, nothing kept"

# 8. P0-01 barrier: even a DIRECT receipt INSERT (privileged caller) runs the account barrier — it waits behind a
#    command holding the account and is refused for a stale epoch; cursor/feed rows without an open command are refused.
hold s21 "$(w "$U" "$E" "$(op 21)" n21 create NULL held)"
bg s22 "INSERT INTO sync_internal.command_receipt(user_id,operation_id,data_epoch,hash_version,request_hash,domain,kind,entity_id,action,tx,created_at)
  VALUES ('$U','$(op 22)',$E,1,repeat('b',64),'probe','probe.write','n22','create',pg_current_xact_id(),now());"
blocked s22
release s21 COMMIT
if finish s22; then fail "a hand-made open receipt committed"; fi
grep -q sync_command_unfinished "$TMP/s22.out" || fail "direct receipt: $(cat "$TMP/s22.out")"
out=$(in_tx "INSERT INTO sync_internal.command_receipt(user_id,operation_id,data_epoch,hash_version,request_hash,domain,kind,entity_id,action,tx,created_at)
  VALUES ('$U','$(op 23)',$E - 1,1,repeat('b',64),'probe','probe.write','n23','create',pg_current_xact_id(),now());" || true)
grep -q sync_epoch_mismatch <<<"$out" || fail "stale-epoch receipt: $out"
out=$(in_tx "INSERT INTO sync_internal.change_feed VALUES ('$U',$E,99,'$(op 1)','probe','n1',99,false,pg_current_xact_id());" || true)
grep -q sync_change_without_open_command <<<"$out" || fail "feed without command: $out"
[[ $(head_of "$U" "$E") = 10 && $(receipt "$U" "$(op 22)") = none ]] || fail "barrier bypass left rows"
pass "P0-01: a direct receipt INSERT waits on the account barrier and cannot commit unfinished; a stale epoch is refused; no feed row without a command"

# 9. Cross-account isolation: one account's open command does not block another account; rows never mix.
U2=$(user 02); provision "$U2"; E2=$(epoch "$U2")
hold s24 "$(w "$U" "$E" "$(op 24)" n24 create NULL mine)"
timeout 10 psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" <<<"BEGIN; $(w "$U2" "$E2" "$(op 24)" n24 create NULL theirs) COMMIT;" >/dev/null || fail "another account was blocked"
release s24 COMMIT
[[ $(receipt "$U2" "$(op 24)") = applied:1:- && $(receipt "$U" "$(op 24)") = applied:11:- ]] || fail "cross-account cursors"
[[ $(q "SELECT count(*) FROM sync_internal.change_feed WHERE user_id='$U2'") = 1 ]] || fail "cross-account feed"
pass "cross-account: no blocking between accounts; the same operation id is a separate command per account with its own cursor"

# 10. T19 reset race: a reset waits for an open command; after it, the old epoch is refused, an old operation cannot
#     be replayed into the new epoch, the new epoch starts its own cursor; old-epoch rows are untouched.
hold s25 "$(w "$U" "$E" "$(op 25)" n25 create NULL before-reset)"
bg s26 "UPDATE sync_internal.account_control SET lifecycle='resetting' WHERE user_id='$U'; UPDATE sync_internal.account_control SET lifecycle='active' WHERE user_id='$U';"
blocked s26
release s25 COMMIT; finish s26
EN=$(epoch "$U"); [[ $(q "SELECT $EN > $E") = t ]] || fail "reset epoch"
out=$(in_tx "$(w "$U" "$E" "$(op 27)" n27 create NULL stale)" || true); grep -q sync_epoch_mismatch <<<"$out" || fail "old epoch accepted: $out"
out=$(in_tx "$(w "$U" "$EN" "$(op 25)" n25 create NULL before-reset)" || true); grep -q sync_operation_epoch_mismatch <<<"$out" || fail "old op replayed into new epoch: $out"
in_tx "$(w "$U" "$EN" "$(op 28)" n1 create NULL fresh)" >/dev/null
[[ $(receipt "$U" "$(op 25)") = applied:12:- && $(head_of "$U" "$E") = 12 && $(head_of "$U" "$EN") = 1 && $(receipt "$U" "$(op 28)") = applied:1:- ]] || fail "epoch cursors"
hold s29 "UPDATE sync_internal.account_control SET lifecycle='resetting' WHERE user_id='$U';"
bg s30 "$(w "$U" "$EN" "$(op 30)" n30 create NULL during-reset)"
blocked s30
release s29 COMMIT
if finish s30; then fail "a write during a reset committed"; fi
grep -q sync_epoch_mismatch "$TMP/s30.out" || fail "write during reset: $(cat "$TMP/s30.out")"
pass "T19 reset race: reset waits for the open command; after it old epoch and old operation are refused; the new epoch has its own cursor; a write waiting on a reset is refused"

# 11. Account deletion race: the deletion request waits for an open command; afterwards no command starts; the auth
#     cascade removes every SYNC-03A row (T30).
hold s31 "$(w "$U2" "$E2" "$(op 31)" n31 create NULL last)"
bg s32 "SET LOCAL ROLE service_role; SELECT public.account_deletion_begin('$U2');"
blocked s32
release s31 COMMIT; finish s32
out=$(in_tx "$(w "$U2" "$E2" "$(op 33)" n33 create NULL after)" || true); grep -q sync_account_deleted <<<"$out" || fail "write after deletion: $out"
[[ $(receipt "$U2" "$(op 31)") = applied:2:- ]] || fail "the command before the deletion request"
q "DELETE FROM auth.users WHERE id IN ('$U','$U2')" >/dev/null
[[ $(q "SELECT (SELECT count(*) FROM sync_internal.command_receipt WHERE user_id IN ('$U','$U2')) + (SELECT count(*) FROM sync_internal.entity_revision WHERE user_id IN ('$U','$U2'))
  + (SELECT count(*) FROM sync_internal.account_cursor WHERE user_id IN ('$U','$U2')) + (SELECT count(*) FROM sync_internal.change_feed WHERE user_id IN ('$U','$U2'))") = 0 ]] || fail "T30 cascade"
pass "deletion race: the request waits for the open command, then every command is refused; T30 the auth cascade removes all rows"

# 12. Higher isolation levels are refused on real connections.
for level in 'REPEATABLE READ' SERIALIZABLE; do
  U3=$(user 03); provision "$U3"; E3=$(epoch "$U3")
  out=$(psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" <<<"BEGIN ISOLATION LEVEL $level; $(w "$U3" "$E3" "$(op 34)" n34 create NULL x) COMMIT;" 2>&1 || true)
  grep -q sync_isolation_unsupported <<<"$out" || fail "$level accepted: $out"
  q "DELETE FROM auth.users WHERE id='$U3'" >/dev/null
done
pass "REPEATABLE READ and SERIALIZABLE are refused before any write"

# 13. Down on a populated store is refused; on an empty store it succeeds; the migration applies again.
U4=$(user 04); provision "$U4"; in_tx "$(w "$U4" "$(epoch "$U4")" "$(op 35)" n35 create NULL keep)" >/dev/null
if psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/migrations/0029_sync_receipts_feed.down.sql >"$TMP/down.out" 2>&1; then fail "down accepted a populated store"; fi
grep -q sync03_rollback_requires_empty_store "$TMP/down.out" || fail "down: $(cat "$TMP/down.out")"
[[ $(q "SELECT count(*) FROM sync_internal.command_receipt WHERE user_id='$U4'") = 1 ]] || fail "refused down changed data"
q "DROP SCHEMA sync_conc CASCADE; DELETE FROM auth.users WHERE id='$U4';" >/dev/null
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/migrations/0029_sync_receipts_feed.down.sql >/dev/null
[[ $(q "SELECT to_regclass('sync_internal.command_receipt') IS NULL AND to_regclass('sync_internal.account_control') IS NOT NULL") = t ]] || fail "down removed the wrong objects"
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/migrations/0029_sync_receipts_feed.sql >/dev/null
[[ $(q "SELECT count(*) FROM public.account_deletion_coverage()") = 0 ]] || fail "coverage after reapply"
pass "down: refused on a populated store, succeeds on an empty one (0028 kept); 0029 applies again with full deletion coverage"
echo 'ALL SYNC-03A POSTGRES TESTS PASSED'
