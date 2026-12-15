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
  if [[ "${SDB:-}" = ayra_sync03_side_* ]]; then psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $SDB WITH (FORCE)" >/dev/null 2>&1 || true; fi
  rm -f "$TMP"/*; rmdir "$TMP" 2>/dev/null || true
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
# Test data reaches psql through a FILE that psql itself reads (\set var `cat file`), never a process argument: a large
# JSON in argv fails with "Argument list too long".
vec=$(psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" <<SQL
\i supabase/tests/sync_request_hash_vectors.sql
\set vectors \`cat supabase/tests/sync_request_hash_vectors.json\`
SELECT pg_temp.check_hash_vectors(:'vectors'::jsonb);
SQL
)
[[ "$vec" = "hash vectors: $(node -e 'const v=require("./supabase/tests/sync_request_hash_vectors.json");process.stdout.write(v.valid.length+" valid, "+v.invalid.filter(x=>x.scope!=="client").length+" invalid")')" ]] \
  || fail "hash vectors did not all arrive: $vec"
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
bg s22 "INSERT INTO sync_internal.command_receipt(user_id,operation_id,data_epoch,domain,kind,entity_id,action,intent,tx)
  VALUES ('$U','$(op 22)',$E,'probe','probe.write','n22','create','{}',pg_current_xact_id());"
blocked s22
release s21 COMMIT
if finish s22; then fail "a hand-made open receipt committed"; fi
grep -q sync_command_unfinished "$TMP/s22.out" || fail "direct receipt: $(cat "$TMP/s22.out")"
out=$(in_tx "INSERT INTO sync_internal.command_receipt(user_id,operation_id,data_epoch,domain,kind,entity_id,action,intent,tx)
  VALUES ('$U','$(op 23)',$E - 1,'probe','probe.write','n23','create','{}',pg_current_xact_id());" || true)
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

# Throwaway side databases: the 0028 chain plus a given 0029 file (the real one or a MUTANT with one guard removed).
# A mutant is the RED half of a test: the same exploit or race that the real migration refuses must succeed there.
CHAIN="tests/stub/supabase_stub tests/stub/storage_stub migrations/0001_init migrations/0002_profile_defaults migrations/0003_nickname_cooldown
  migrations/0004_journal_sync migrations/0005_journal_attachments migrations/0008_market_sync migrations/0011_notifications
  migrations/0023_account_deletion migrations/0024_account_deletion_reauth migrations/0027_account_deletion_coverage migrations/0028_sync_account_lifecycle"
REAL=supabase/migrations/0029_sync_receipts_feed.sql
REAL_DOWN=supabase/migrations/0029_sync_receipts_feed.down.sql
M=00000000-0000-4000-8000-000000002990   # the side account (active)
X=00000000-0000-4000-8000-000000002991   # an account without SYNC-03A rows, deleted during a rollback
mutant() { grep -v -- "-- \[guard:$2\]" "$1" >"$TMP/mut_$2.sql"; [[ $(grep -c -- "\[guard:$2\]" "$1") -gt 0 ]] || fail "no [guard:$2] in $1"; echo "$TMP/mut_$2.sql"; }
qs() { psql -X -qAt -v ON_ERROR_STOP=1 -d "$SDB" -c "$1"; }
SYNC02_OBJECTS="SELECT string_agg(x, ',' ORDER BY x) FROM (
  SELECT 'rel:' || c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'sync_internal'
  UNION ALL SELECT 'fn:' || p.oid::regprocedure::text FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'sync_internal' OR p.oid = 'public.sync_account_control(text,integer,integer)'::regprocedure
  UNION ALL SELECT 'tg:' || t.tgrelid::regclass || '.' || t.tgname FROM pg_trigger t WHERE NOT t.tgisinternal
    AND t.tgrelid IN ('sync_internal.account_control'::regclass, 'sync_internal.environment'::regclass, 'public.account_deletions'::regclass)
  UNION ALL SELECT 'seq:' || last_value FROM sync_internal.data_epoch_seq
  UNION ALL SELECT 'row:' || user_id || ':' || data_epoch || ':' || control_revision || ':' || lifecycle FROM sync_internal.account_control) s(x)"
# side_db NAME FILE [c1]: chain → SYNC-02 snapshot → FILE → account M (active), account X; with c1: a live entity c1 at revision 1
side_db() {
  SDB="ayra_sync03_side_${1}_$$"
  psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $SDB" -c "CREATE DATABASE $SDB" >/dev/null
  for f in $CHAIN; do psql -X -q -v ON_ERROR_STOP=1 -d "$SDB" -f "supabase/$f.sql" >/dev/null 2>"$TMP/side.out" || { cat "$TMP/side.out"; fail "side chain $f"; }; done
  qs "INSERT INTO auth.users(id,email) VALUES ('$M','side-m@test.invalid'),('$X','side-x@test.invalid');
    INSERT INTO sync_internal.environment(project) VALUES ('test-project');
    INSERT INTO sync_internal.account_control(user_id,project,lifecycle) VALUES ('$M','test-project','active');" >/dev/null
  qs "$SYNC02_OBJECTS" >"$TMP/sync02.before"
  psql -X -q -v ON_ERROR_STOP=1 -d "$SDB" -f "$2" >/dev/null 2>"$TMP/side.out" || { cat "$TMP/side.out"; fail "side 0029 $1"; }
  SE=$(qs "SELECT data_epoch FROM sync_internal.account_control WHERE user_id='$M'")
  if [[ "${3:-}" = c1 ]]; then
    psql -X -qAt -v ON_ERROR_STOP=1 -d "$SDB" <<<"BEGIN; SELECT sync_internal.begin_command('$M','test-project',$SE,1,2,'$(op 900)','probe','probe.write','c1','create',NULL,'{}'); SELECT sync_internal.apply_change(); COMMIT;" >/dev/null
  fi
}
drop_side() { psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $SDB WITH (FORCE)" >/dev/null; }
side_tx() { psql -X -qAt -v ON_ERROR_STOP=1 -d "$SDB" <<<"BEGIN;
$1
COMMIT;" 2>&1; }
# Session $1 on the side database: $2 is a file with its own BEGIN; it stays open until release_file sends the rest.
hold_file() {
  mkfifo "$TMP/$1.fifo"
  { cat "$2"; printf '%s\n' "SELECT '${1}_ready';"; cat "$TMP/$1.fifo"; } |
    PGAPPNAME="$1" psql -X -qAt -v ON_ERROR_STOP=1 -d "$SDB" >"$TMP/$1.out" 2>&1 &
  echo $! >"$TMP/$1.pid"
  wait_sql "SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE application_name='$1' AND state='idle in transaction' AND query LIKE '%${1}_ready%')"
}
release_file() { cat "$2" >"$TMP/$1.fifo"; local rc=0; wait "$(cat "$TMP/$1.pid")" || rc=$?; rm -f "$TMP/$1.fifo"; return $rc; }
hold_side() { printf '%s\n' "BEGIN;" "$2" >"$TMP/$1.sql"; hold_file "$1" "$TMP/$1.sql"; }
bg_side() { PGAPPNAME="$1" psql -X -qAt -v ON_ERROR_STOP=1 -d "$SDB" >"$TMP/$1.out" 2>&1 <<<"$2" & echo $! >"$TMP/$1.pid"; }
# the down file split before its first DROP: part 1 takes every lock and checks emptiness, part 2 drops and commits
split_down() { awk '/^DROP FUNCTION IF EXISTS sync_internal.require_applied/{p=1} !p' "$1" >"$2.part1"; awk '/^DROP FUNCTION IF EXISTS sync_internal.require_applied/{p=1} p' "$1" >"$2.part2"; }
cmd_sql() { echo "SELECT sync_internal.begin_command('$M','test-project',$SE,1,2,'$1','probe','probe.write','$2','create',NULL,'{}'); SELECT sync_internal.apply_change();"; }
zero29() { [[ $(qs "SELECT to_regclass('sync_internal.command_receipt') IS NULL AND to_regclass('sync_internal.change_feed') IS NULL
  AND to_regprocedure('sync_internal.begin_command(uuid,text,bigint,integer,integer,uuid,text,text,text,text,bigint,jsonb)') IS NULL
  AND to_regprocedure('sync_internal.canonical_json(jsonb,integer)') IS NULL") = t ]]; }
all29() { [[ $(qs "SELECT to_regclass('sync_internal.command_receipt') IS NOT NULL AND to_regclass('sync_internal.entity_revision') IS NOT NULL
  AND to_regclass('sync_internal.account_cursor') IS NOT NULL AND to_regclass('sync_internal.change_feed') IS NOT NULL
  AND to_regprocedure('sync_internal.apply_change()') IS NOT NULL AND to_regprocedure('sync_internal.cas_reason(text,bigint,boolean,bigint,boolean)') IS NOT NULL") = t ]]; }
sync02_kept() { [[ "$(qs "$SYNC02_OBJECTS")" = "$(cat "$TMP/sync02.before")" ]]; }

# 14. FIX-01 on real PostgreSQL: after an open receipt, ordinary DML cannot apply a change CAS refuses, record an
#     unjustified conflict, or store a request hash of its own. RED: each exploit commits on the mutant without that guard.
STALE="SELECT sync_internal.begin_command('$M','test-project',\$SE,1,2,'$(op 901)','probe','probe.write','c1','update',99,'{}');
UPDATE sync_internal.account_cursor SET head = head + 1, operation_id = '$(op 901)' WHERE user_id = '$M';
UPDATE sync_internal.entity_revision SET revision = 2, operation_id = '$(op 901)' WHERE user_id = '$M' AND entity_id = 'c1';
INSERT INTO sync_internal.change_feed VALUES ('$M',\$SE,2,'$(op 901)','probe','c1',2,false,pg_current_xact_id());
UPDATE sync_internal.command_receipt SET outcome = 'applied', revision = 2, change_cursor = 2 WHERE tx = pg_current_xact_id();"
FALSE_CONFLICT="SELECT sync_internal.begin_command('$M','test-project',\$SE,1,2,'$(op 902)','probe','probe.write','c1','update',1,'{}');
UPDATE sync_internal.command_receipt SET outcome = 'conflict', conflict_reason = 'revision', conflict_revision = 7 WHERE tx = pg_current_xact_id();"
FORGED_HASH="INSERT INTO sync_internal.command_receipt(user_id,operation_id,data_epoch,domain,kind,entity_id,action,intent,request_hash,tx)
  VALUES ('$M','$(op 903)',\$SE,'probe','probe.write','c9','create','{}',repeat('f',64),pg_current_xact_id());
SELECT sync_internal.apply_change();"
exploit() { local sql=${1//\$SE/$SE}; side_tx "$sql" || true; }
side_db cas_real "$REAL" c1
out=$(exploit "$STALE"); grep -q sync_cas_violation <<<"$out" || fail "stale update via DML on the real migration: $out"
out=$(exploit "$FALSE_CONFLICT"); grep -q sync_conflict_not_justified <<<"$out" || fail "false conflict on the real migration: $out"
out=$(exploit "$FORGED_HASH"); grep -q sync_receipt_hash_server_only <<<"$out" || fail "forged hash on the real migration: $out"
[[ $(qs "SELECT count(*) FROM sync_internal.command_receipt") = 1 && $(qs "SELECT head FROM sync_internal.account_cursor") = 1 ]] || fail "an exploit left rows"
drop_side
side_db cas_mut "$(mutant "$REAL" cas)" c1
exploit "$STALE" >/dev/null
[[ $(qs "SELECT outcome || ':' || expected_revision || ':' || change_cursor FROM sync_internal.command_receipt WHERE operation_id='$(op 901)'") = applied:99:2 ]] || fail "RED: the CAS mutant did not admit the stale update"
drop_side
side_db conflict_mut "$(mutant "$REAL" conflict)" c1
exploit "$FALSE_CONFLICT" >/dev/null
[[ $(qs "SELECT outcome || ':' || conflict_revision FROM sync_internal.command_receipt WHERE operation_id='$(op 902)'") = conflict:7 ]] || fail "RED: the conflict mutant did not admit the false conflict"
drop_side
side_db hash_mut "$(mutant "$REAL" hash)"
exploit "$FORGED_HASH" >/dev/null
[[ $(qs "SELECT request_hash FROM sync_internal.command_receipt WHERE operation_id='$(op 903)'") = ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff ]] || fail "RED: the hash mutant did not keep the forged hash"
drop_side
pass "FIX-01: stale update by DML (sync_cas_violation), false conflict (sync_conflict_not_justified), forged hash (sync_receipt_hash_server_only) refused; RED: each commits on the mutant without its guard"

# 15. FIX-03: the REAL 0029.down.sql against concurrent work, independent connections.
#  a) Command first: the open command holds auth.users (FK) — the rollback waits, then refuses the populated store.
side_db cmd_first "$REAL"
hold_side c1first "$(cmd_sql "$(op 910)" d1)"
bg_side down_a "$(cat "$REAL_DOWN")"
blocked down_a
release c1first COMMIT
if finish down_a; then fail "rollback after a committed command accepted"; fi
grep -q sync03_rollback_requires_empty_store "$TMP/down_a.out" || fail "rollback after command: $(cat "$TMP/down_a.out")"
all29 && [[ $(qs "SELECT outcome FROM sync_internal.command_receipt WHERE operation_id='$(op 910)'") = applied ]] || fail "rollback lost data or objects"
drop_side
pass "FIX-03 a) command first: the rollback waits for the open command, then refuses the populated store; nothing lost"
#  b) Rollback first: the command waits behind the rollback's locks and fails safely once the empty 0029 is gone;
#     every SYNC-02 object and control row is exactly as before 0029.
side_db rb_first "$REAL"
split_down "$REAL_DOWN" "$TMP/real_down"
hold_file rbhold "$TMP/real_down.part1"
bg_side cmd_b "BEGIN; $(cmd_sql "$(op 911)" d2) COMMIT;"
blocked cmd_b
release_file rbhold "$TMP/real_down.part2"
if finish cmd_b; then fail "a command committed into a dropped 0029"; fi
zero29 && sync02_kept || fail "rollback first: 0029 left or SYNC-02 changed ($(qs "$SYNC02_OBJECTS") vs $(cat "$TMP/sync02.before"))"
drop_side
pass "FIX-03 b) rollback first: the command waits and is refused after the empty 0029 is dropped; SYNC-02 objects, counters and control rows unchanged"
#  c) Account deletion during the rollback: the real file locks auth.users first, so the deletion waits and then
#     completes; RED: without that lock (old order) the same race is a deadlock.
side_db deletion "$REAL"
hold_file delhold "$TMP/real_down.part1"
bg_side del_c "DELETE FROM auth.users WHERE id = '$X';"
blocked del_c
release_file delhold "$TMP/real_down.part2"
finish del_c || fail "the deletion failed during the rollback: $(cat "$TMP/del_c.out")"
! grep -qi deadlock "$TMP/delhold.out" "$TMP/del_c.out" && zero29 && [[ $(qs "SELECT count(*) FROM auth.users WHERE id = '$X'") = 0 ]] || fail "rollback vs deletion"
drop_side
side_db deletion_mut "$REAL"
split_down "$(mutant "$REAL_DOWN" auth-lock)" "$TMP/mut_down"
hold_file mdelhold "$TMP/mut_down.part1"
bg_side mdel_c "DELETE FROM auth.users WHERE id = '$X';"
blocked mdel_c
release_file mdelhold "$TMP/mut_down.part2" || true
finish mdel_c || true
grep -qi "deadlock detected" "$TMP/mdelhold.out" "$TMP/mdel_c.out" || fail "RED: the old lock order did not deadlock: $(cat "$TMP/mdelhold.out" "$TMP/mdel_c.out")"
drop_side
pass "FIX-03 c) account deletion during the rollback: waits and completes, no deadlock (auth.users locked first, as 0028); RED: the old order deadlocks"
#  d) Lock timeout: an open command outlives lock_timeout; the whole rollback is undone, every 0029 object stays.
side_db timeout "$REAL"
hold_side c1long "$(cmd_sql "$(op 912)" d3)"
out=$(psql -X -q -v ON_ERROR_STOP=1 -d "$SDB" -f "$REAL_DOWN" 2>&1 || true)
grep -q "lock timeout" <<<"$out" || fail "lock timeout: $out"
all29 || fail "a timed-out rollback dropped objects"
release c1long ROLLBACK
[[ $(qs "SELECT count(*) FROM sync_internal.command_receipt") = 0 ]] && all29 || fail "after the timed-out rollback"
drop_side
pass "FIX-03 d) lock timeout: the rollback is undone entirely; every 0029 object stays; the waiting command is unaffected"
#  e) A completed rollback on an empty store keeps SYNC-02 exactly (objects, triggers, counters, control rows) and 0029
#     applies again.
side_db kept "$REAL"
psql -X -q -v ON_ERROR_STOP=1 -d "$SDB" -f "$REAL_DOWN" >/dev/null
zero29 && sync02_kept || fail "a completed rollback changed SYNC-02"
psql -X -q -v ON_ERROR_STOP=1 -d "$SDB" -f "$REAL" >/dev/null && all29 || fail "0029 after its rollback"
drop_side
pass "FIX-03 e) a completed rollback keeps every SYNC-02 object, trigger, counter and control row; 0029 applies again"


# 16. FIX-02 strict numbers on real PostgreSQL 16. (The domain end to end — refused intents leave no receipt, revision,
#     cursor, feed or domain row; retries — runs above in tests/sync_receipts_feed.sql section 12b.)
#  a) JS ↔ PostgreSQL parity: for each value a compliant client may hash, the server decides the same on
#     JSON.stringify(value) (scripts/sync-number-parity.mjs, deterministic 5000 values).
command -v node >/dev/null || fail "node is required for the number parity"
node scripts/sync-number-parity.mjs 5000 >"$TMP/parity.json"
[[ $(node -e 'process.stdout.write(String(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).length))' "$TMP/parity.json") = 5000 ]] \
  || fail "the parity file does not hold 5000 values"
par=$(psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" <<SQL
\i supabase/tests/sync_request_hash_vectors.sql
\set pairs \`cat "$TMP/parity.json"\`
SELECT pg_temp.check_number_parity(:'pairs'::jsonb);
SQL
)
[[ "$par" = "number parity: 5000 values agree" ]] || fail "not all 5000 parity values were checked: $par"
pass "FIX-02 $par (JS Number.isSafeInteger vs the exact value on PostgreSQL $(q 'SHOW server_version_num'))"
#  b) RED → GREEN: the previous IEEE-754 canonicalisation (the exact value rounded to a double, underflow to 0) as a
#     mutant of 0029. There an exact non-integer is applied and a retry with ANOTHER exact value replays it; the real
#     migration refuses the same intent and leaves nothing.
IEEE="      v_num := (SELECT CASE WHEN f = pg_catalog.trunc(f) AND pg_catalog.abs(f) <= 9007199254740991 THEN f::bigint::numeric ELSE 0.5 END FROM (SELECT CASE WHEN x <> 0 AND pg_catalog.abs(x) < 1e-300 THEN 0::float8 WHEN pg_catalog.abs(x) > 1e300 THEN 'Infinity'::float8 ELSE x::float8 END AS f FROM (SELECT (p_value #>> '{}')::numeric AS x) a) b); -- IEEE-754 MUTANT"
awk -v repl="$IEEE" '/\[guard:exact-value\]/{print repl; next} {print}' "$REAL" >"$TMP/mut_ieee.sql"
[[ $(grep -c "IEEE-754 MUTANT" "$TMP/mut_ieee.sql") = 1 ]] || fail "no [guard:exact-value] line in 0029"
# The command shape of sync_conc.write (the transactional contract): begin_command → "replay" returns the stored
# result, "open" → apply_change, any other status is a harness error. Created in each side database of this section.
num_fn() { qs "CREATE SCHEMA sync_side;
CREATE FUNCTION sync_side.write_num(p_op uuid, p_entity text, p_n text) RETURNS jsonb LANGUAGE plpgsql AS \$\$
DECLARE b jsonb; e bigint := (SELECT data_epoch FROM sync_internal.account_control WHERE user_id = '$M');
BEGIN
  b := sync_internal.begin_command('$M','test-project',e,1,2,p_op,'probe','probe.write',p_entity,'create',NULL,
    ('{\"n\":' || p_n || '}')::jsonb);
  IF b->>'status' = 'replay' THEN RETURN b; END IF;
  IF b->>'status' IS DISTINCT FROM 'open' THEN RAISE EXCEPTION 'harness: unexpected begin_command status %', b; END IF;
  RETURN sync_internal.apply_change();
END \$\$;" >/dev/null; }
num_cmd() { echo "SELECT sync_side.write_num('$1','q${1: -4}','$2');"; }
side_db ieee_mut "$TMP/mut_ieee.sql"; num_fn
first=$(side_tx "$(num_cmd "$(op 920)" 4503599627370497.5)") || fail "RED, first command: $first"
retry=$(side_tx "$(num_cmd "$(op 920)" 4503599627370498)") || fail "RED, retry with another exact value: $retry"
under=$(side_tx "$(num_cmd "$(op 921)" 1e-400)") || fail "RED, underflow: $under"
grep -q '"outcome": "applied"' <<<"$first" && grep -q '"status": "replay"' <<<"$retry" && grep -q '"outcome": "applied"' <<<"$under" \
  && [[ $(qs "SELECT count(*) FROM sync_internal.command_receipt") = 2 ]] || fail "RED: the IEEE-754 mutant did not reproduce the collisions: $first / $retry / $under"
drop_side
side_db strict_real "$REAL"; num_fn
for n in 4503599627370497.5 1e-400 9007199254740990.6 0.99999999999999999 9007199254740992; do
  out=$(side_tx "$(num_cmd "$(op 922)" "$n")" || true)
  grep -q sync_hash_number_unsupported <<<"$out" || fail "strict: $n accepted: $out"
done
[[ $(qs "SELECT (SELECT count(*) FROM sync_internal.command_receipt) + (SELECT count(*) FROM sync_internal.entity_revision)
  + (SELECT count(*) FROM sync_internal.account_cursor) + (SELECT count(*) FROM sync_internal.change_feed)") = 0 ]] || fail "a refused numeric intent left rows"
eq=$(side_tx "$(num_cmd "$(op 923)" 4503599627370498.0)") || fail "GREEN, an equal integer: $eq"
grep -q '"outcome": "applied"' <<<"$eq" || fail "GREEN: 4503599627370498.0 was not applied: $eq"
rep=$(side_tx "$(num_cmd "$(op 923)" 4.503599627370498e15)") || fail "GREEN, replay: $rep"
grep -q '"status": "replay"' <<<"$rep" || fail "an equal integer in another notation did not replay: $rep"
out=$(side_tx "$(num_cmd "$(op 923)" 4503599627370497.5)" || true); grep -q sync_hash_number_unsupported <<<"$out" || fail "a rounded retry replayed: $out"
drop_side
pass "FIX-02 RED → GREEN: the IEEE-754 mutant applies 4503599627370497.5, replays it for 4503599627370498 and accepts 1e-400; the strict migration refuses them with no rows, replays only an equal integer"


# 17. SYNC-03B change feed (public.sync_changes) on real PostgreSQL 16, independent connections.
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/tests/sync_changes.sql >/dev/null
pass "tests/sync_changes.sql on PostgreSQL $(q 'SHOW server_version_num')"
U7=$(user 07); provision "$U7"; E7=$(epoch "$U7")
cmd7() { echo "SELECT sync_internal.begin_command('$U7','test-project',$E7,1,2,'$1','probe','probe.write','f${1: -4}','create',NULL,'{}'); SELECT sync_internal.apply_change();"; }
# one page as the authenticated account: "head|c1,c2,…" (the UID comes only from the JWT claim)
read_page() {
  psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" -c "SELECT set_config('request.jwt.claim.sub','$U7',false)" -c "SET ROLE authenticated" \
    -c "SELECT r->>'head', COALESCE((SELECT string_agg(x->>'cursor', ',' ORDER BY (x->>'cursor')::bigint) FROM jsonb_array_elements(r->'changes') x), '')
        FROM (SELECT public.sync_changes('test-project',1,2,$E7,$1,$2) r) s" | tail -1
}
#  a) an uncommitted change is invisible (cursor allocated, not committed); visible after COMMIT
hold r17a "$(cmd7 "$(op 1001)")"
[[ $(read_page 0 10) = "0|" ]] || fail "an uncommitted change was visible: $(read_page 0 10)"
release r17a COMMIT
[[ $(read_page 0 10) = "1|1" ]] || fail "the committed change is not visible: $(read_page 0 10)"
#  b) an abort after the cursor allocation leaves no hole
hold r17b "$(cmd7 "$(op 1002)")"
release r17b ROLLBACK
out=$(in_tx "$(cmd7 "$(op 1003)")") || fail "writer after abort: $out"
[[ $(read_page 0 10) = "2|1,2" ]] || fail "abort left a hole: $(read_page 0 10)"
#  c) a reader holding its transaction open does not block a writer (no row lock, shared deletion lock only)
hold r17c "SELECT set_config('request.jwt.claim.sub','$U7',true); SET LOCAL ROLE authenticated; SELECT public.sync_changes('test-project',1,2,$E7,0,10);"
out=$(timeout 10 psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" <<<"BEGIN; $(cmd7 "$(op 1004)") COMMIT;" 2>&1) || fail "a writer was blocked by an open reader: $out"
release r17c COMMIT
pass "SYNC-03B: uncommitted changes invisible, an abort leaves no hole, an open reader does not block a writer"
#  d) 40 INDEPENDENT writer connections, each its own transaction, against a paging reader (limit 3). A gate (an
#     exclusive advisory lock held by the harness) parks all 40 writers until each has connected and is waiting; each
#     writer then commits one command and keeps the account barrier ~50 ms before COMMIT, so commits are spread over time
#     and the reader provably reads while writers are active. Every page must be contiguous from its cursor; the reader
#     ends with exactly 1..43; every writer exits 0; each operation committed exactly once; nothing stays uncommitted.
GATE=31703
hold s3b_gate "SELECT pg_advisory_xact_lock($GATE);"
wpids=()
for i in $(seq 1 40); do
  PGAPPNAME="s3b_w$i" timeout 120 psql -X -qAt -v ON_ERROR_STOP=1 -d "$DB" >"$TMP/s3b_w$i.out" 2>&1 <<<"BEGIN;
SELECT pg_advisory_xact_lock_shared($GATE);
$(cmd7 "$(op $((1100 + i)))")
SELECT pg_sleep(0.05);
COMMIT;" &
  wpids+=($!)
done
wait_sql "SELECT count(*) = 40 FROM pg_stat_activity WHERE application_name LIKE 's3b_w%' AND wait_event_type = 'Lock'"
[[ $(read_page 3 10) = "3|" ]] || fail "a parked writer was visible before the gate opened"
release s3b_gate COMMIT
alive() { local n=0 p; for p in "${wpids[@]}"; do kill -0 "$p" 2>/dev/null && n=$((n + 1)); done; echo "$n"; }
after=3; got=""; spins=0; overlap=0; heads=""
while :; do
  running=$(alive)
  page=$(read_page "$after" 3) || fail "page read failed after $after"
  head=${page%%|*}; cs=${page#*|}
  if [[ -n "$cs" ]]; then
    expect=$((after + 1))
    for c in ${cs//,/ }; do [[ "$c" = "$expect" ]] || fail "page after $after is not contiguous: $cs"; expect=$((expect + 1)); done
    got="${got:+$got,}$cs"; after=${cs##*,}
  fi
  (( after <= head && head <= 43 )) || fail "cursor $after / head $head out of range"
  # a read that saw a partial feed while writers were still running = genuine overlap
  if (( running > 0 && head > 3 && head < 43 )); then overlap=$((overlap + 1)); fi
  [[ " $heads " = *" $head "* ]] || heads="$heads $head"
  if (( running == 0 )) && [[ "$after" = "$head" ]]; then break; fi
  spins=$((spins + 1)); (( spins < 3000 )) || fail "reader did not converge (after=$after head=$head running=$running)"
done
failed=0
for i in "${!wpids[@]}"; do wait "${wpids[$i]}" || { failed=$((failed + 1)); echo "writer s3b_w$((i + 1)) failed:"; tail -3 "$TMP/s3b_w$((i + 1)).out"; }; done
(( failed == 0 )) || fail "$failed of 40 concurrent writers failed"
(( overlap >= 2 )) || fail "the reader did not overlap active writers (overlapping reads: $overlap, heads seen:$heads)"
final=$(read_page "$after" 3)
[[ "$final" = "43|" && "$after" = 43 && "$got" = "$(seq -s, 4 43)" ]] || fail "paging under concurrent writes: after=$after final=$final got=$got"
ops="SELECT ('20000000-0000-4000-8000-' || lpad((1100 + g)::text, 12, '0'))::uuid FROM generate_series(1, 40) g"
[[ $(q "SELECT count(*) FROM sync_internal.command_receipt WHERE user_id='$U7' AND operation_id IN ($ops) AND outcome='applied'") = 40 ]] || fail "not 40 applied receipts"
[[ $(q "SELECT count(*) || '/' || count(DISTINCT operation_id) || '/' || count(DISTINCT change_cursor) FROM sync_internal.change_feed WHERE user_id='$U7' AND operation_id IN ($ops)") = "40/40/40" ]] || fail "an operation is missing or duplicated in the feed"
[[ $(feed_cursors "$U7" "$E7") = "$(seq -s, 1 43)" && $(head_of "$U7" "$E7") = 43 ]] || fail "feed cursors not exactly 1..43"
[[ $(q "SELECT count(*) FROM pg_stat_activity WHERE application_name LIKE 's3b_%' AND pid <> pg_backend_pid()") = 0 ]] || fail "a writer session is still open"
pass "SYNC-03B: 40 independent writer transactions vs a paging reader (limit 3): all 40 exit 0, $overlap overlapping reads (heads:$heads), every page contiguous, 4..43 read once, 40 applied receipts, 40 distinct feed rows, cursors exactly 1..43"
#  e) rollback of 0030 on a populated store drops only the RPC; data stays; reapply restores the read
receipts=$(q "SELECT count(*) FROM sync_internal.command_receipt")
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/migrations/0030_sync_changes_read.down.sql >/dev/null
[[ $(q "SELECT to_regprocedure('public.sync_changes(text,integer,integer,bigint,bigint,integer)') IS NULL") = t && $(q "SELECT count(*) FROM sync_internal.command_receipt") = "$receipts" ]] || fail "0030 rollback"
psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f supabase/migrations/0030_sync_changes_read.sql >/dev/null
[[ $(read_page 40 10) = "43|41,42,43" ]] || fail "read after 0030 reapply: $(read_page 40 10)"
q "DELETE FROM auth.users WHERE id='$U7'" >/dev/null
pass "SYNC-03B: rollback of 0030 drops only the RPC (receipts, feed kept); reapply restores the read"

echo 'ALL SYNC-03A/03B POSTGRES TESTS PASSED'
