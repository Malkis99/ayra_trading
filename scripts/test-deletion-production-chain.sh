#!/usr/bin/env bash
# AYRA Trading — Foundation F2-A: the account deletion on the chain Production WILL have (supabase/PRODUCTION.md:
# … 0026 → 0023 → 0024 → 0027 and later), in a throw-away PostgreSQL (CI service container): the deletion's SQL tests,
# then the personal risk records (review/0025, risk_internal) written from many sessions while the deletion starts.
# Never point this at Supabase or production: it refuses unless PGHOST is localhost.
#   PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres bash scripts/test-deletion-production-chain.sh
set -uo pipefail

case "${PGHOST:-}" in
  localhost|127.0.0.1) ;;
  *) echo "FAIL refusing to run: PGHOST must be localhost (got '${PGHOST:-}')"; exit 2 ;;
esac
export PGUSER="${PGUSER:-postgres}"
DB=ayra_deletion_chain_test
TMP="$(mktemp -d)"
FAILED=0
ok()  { echo "PASS $1"; }
bad() { echo "FAIL $1"; FAILED=1; }
q()   { psql -X -q -At -v ON_ERROR_STOP=1 -d "$DB" -c "$1"; }

psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $DB" -c "CREATE DATABASE $DB" >/dev/null || { echo "FAIL cannot create the test database"; exit 2; }
LATER=$(ls supabase/migrations | grep -E '^[0-9]{4}_.*\.sql$' | grep -v '\.down\.sql$' | awk 'substr($0,1,4)+0 >= 27' | sed 's/\.sql$//' | sort)
CHAIN="tests/stub/supabase_stub tests/stub/storage_stub migrations/0001_init migrations/0002_profile_defaults migrations/0003_nickname_cooldown
  migrations/0004_journal_sync migrations/0005_journal_attachments migrations/0008_market_sync migrations/0009_market_feeds
  migrations/0010_market_feeds_sources migrations/0011_notifications migrations/0012_market_event_integrity
  migrations/0013_market_release_checks review/0014_ons_request_budget migrations/0017_watchlist_meta
  review/0025_journal_personal_risk migrations/0026_age_group_rpc_only migrations/0023_account_deletion
  migrations/0024_account_deletion_reauth $(for f in $LATER; do printf 'migrations/%s ' "$f"; done)"
for f in $CHAIN; do
  psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "supabase/$f.sql" >/dev/null 2>"$TMP/migr.err" || { echo "FAIL $f"; cat "$TMP/migr.err"; exit 2; }
done
ok "future Production chain (… 0026, 0023, 0024, $(echo $LATER)) on PostgreSQL $(q 'SHOW server_version')"
gaps=$(q "SELECT count(*) FROM public.account_deletion_coverage()")
[ "$gaps" = 0 ] && ok "coverage: every table of a person's data guarded, with RLS, emptied with the auth user" || bad "coverage gaps: $(q "SELECT string_agg(table_name || ' ' || problem, '; ') FROM public.account_deletion_coverage()")"

for t in account_deletion account_deletion_reauth; do
  psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "supabase/tests/$t.sql" >"$TMP/$t.out" 2>&1 && ok "tests/$t.sql on real PostgreSQL" || { bad "tests/$t.sql"; tail -5 "$TMP/$t.out"; }
done

# R. The risk records against the start of a deletion: 12 sessions write (journal_risk_cas, each its own operation) while
#    the request is made. Whatever commits before the request may stay until the auth user is deleted (the cascade takes
#    it); nothing after the request goes in; after the deletion nothing of the person is left in risk_internal.
U=00000000-0000-0000-0000-0000000f2d01
q "INSERT INTO auth.users (id, email) VALUES ('$U', 'f2d@example.com');
   INSERT INTO public.user_features (user_id, cloud_sync) VALUES ('$U', TRUE) ON CONFLICT (user_id) DO UPDATE SET cloud_sync = TRUE;" >/dev/null
rm -rf "$TMP/out" && mkdir -p "$TMP/out"
psql -X -q -At -d "$DB" -c "SELECT pg_advisory_lock(4242027); SELECT pg_sleep(1.5);" >/dev/null &
holder=$!
sleep 0.4
for i in $(seq 1 12); do
  ( psql -X -q -At -v ON_ERROR_STOP=1 -d "$DB" -c "SELECT pg_advisory_lock_shared(4242027); SELECT pg_advisory_unlock_shared(4242027);" \
      -c "SET ROLE authenticated;" -c "SELECT set_config('request.jwt.claim.sub', '$U', false);" \
      -c "SELECT 'R:' || (public.journal_risk_cas(0, gen_random_uuid(), '[]'::jsonb) ->> 'status');" \
      >"$TMP/out/w$i.out" 2>"$TMP/out/w$i.err" ) &
done
( psql -X -q -At -v ON_ERROR_STOP=1 -d "$DB" -c "SELECT pg_advisory_lock_shared(4242027); SELECT pg_advisory_unlock_shared(4242027);" \
    -c "SET ROLE service_role;" -c "SELECT public.account_deletion_begin('$U') ->> 'state';" >"$TMP/out/begin.out" 2>"$TMP/out/begin.err" ) &
wait
wait "$holder" 2>/dev/null || true
refused=$(grep -l "account_deletion_in_progress" "$TMP"/out/w*.err 2>/dev/null | wc -l | tr -d ' ')
others=$(cat "$TMP"/out/w*.err 2>/dev/null | grep "ERROR" | grep -vc -e "account_deletion_in_progress" -e "could not serialize" || true)
after=$(psql -X -q -At -d "$DB" -c "SET ROLE authenticated;" -c "SELECT set_config('request.jwt.claim.sub', '$U', false);" \
  -c "SELECT public.journal_risk_cas(999, gen_random_uuid(), '[]'::jsonb);" 2>&1)  # the whole answer: psql's last line is the CONTEXT
q "DELETE FROM auth.users WHERE id = '$U';" >/dev/null
left=$(q "SELECT (SELECT count(*) FROM risk_internal.heads WHERE user_id = '$U') + (SELECT count(*) FROM risk_internal.objects WHERE user_id = '$U')
  + (SELECT count(*) FROM risk_internal.operations WHERE user_id = '$U') + (SELECT count(*) FROM public.account_deletions WHERE user_id = '$U')")
[ "$(cat "$TMP/out/begin.out" | tail -1)" = requested ] && [[ "$after" == *account_deletion_in_progress* ]] && [ "$left" = 0 ] && [ "$others" = 0 ] \
  && ok "R: 12 risk writes racing the request: $refused refused by the guard, the rest committed before it; after the request every write is refused; after the deletion nothing is left in risk_internal" \
  || bad "R: begin=$(cat "$TMP/out/begin.out" "$TMP/out/begin.err" | tr '\n' ' ') refused=$refused others=$others after=$(echo "$after" | tr '\n' ' ') left=$left errs=$(cat "$TMP"/out/w*.err | grep ERROR | sort | uniq -c | tr '\n' ' ')"

bash scripts/test-sync-lifecycle-postgres.sh "$DB" && ok "SYNC-02 lifecycle/RLS/barriers" || bad "SYNC-02 lifecycle/RLS/barriers"
bash scripts/test-sync-receipts-postgres.sh "$DB" && ok "SYNC-03A receipts/revisions/cursor/feed under real concurrency" || bad "SYNC-03A receipts/revisions/cursor/feed under real concurrency"
bash scripts/test-journal-revisions-postgres.sh "$DB" && ok "JOURNAL-02 journal revisions under real concurrency" || bad "JOURNAL-02 journal revisions under real concurrency"

psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $DB" >/dev/null
rm -rf "$TMP"
[ "$FAILED" = 0 ] && echo "ALL DELETION PRODUCTION-CHAIN TESTS PASSED" || echo "SOME DELETION PRODUCTION-CHAIN TESTS FAILED"
exit "$FAILED"
