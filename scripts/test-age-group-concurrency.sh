#!/usr/bin/env bash
# AYRA Trading — Identity F1 (0026): set_age_group under real concurrency, on the ACTUAL Production chain
# (supabase/PRODUCTION.md) in a throw-away PostgreSQL (CI service container). PGlite has one connection; here many
# sessions call at the same moment. Never point this at Supabase or production: it refuses unless PGHOST is localhost.
#   PGHOST=localhost PGUSER=postgres PGPASSWORD=postgres bash scripts/test-age-group-concurrency.sh
set -uo pipefail

case "${PGHOST:-}" in
  localhost|127.0.0.1) ;;
  *) echo "FAIL refusing to run: PGHOST must be localhost (got '${PGHOST:-}')"; exit 2 ;;
esac
export PGUSER="${PGUSER:-postgres}"
DB=ayra_age_group_test
TMP="$(mktemp -d)"
FAILED=0
ok()  { echo "PASS $1"; }
bad() { echo "FAIL $1"; FAILED=1; }
q()   { psql -X -q -At -v ON_ERROR_STOP=1 -d "$DB" -c "$1"; }

psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $DB" -c "CREATE DATABASE $DB" >/dev/null || { echo "FAIL cannot create the test database"; exit 2; }
for f in tests/stub/supabase_stub tests/stub/storage_stub migrations/0001_init migrations/0002_profile_defaults migrations/0003_nickname_cooldown \
  migrations/0004_journal_sync migrations/0005_journal_attachments migrations/0008_market_sync migrations/0009_market_feeds \
  migrations/0010_market_feeds_sources migrations/0011_notifications migrations/0012_market_event_integrity \
  migrations/0013_market_release_checks review/0014_ons_request_budget migrations/0017_watchlist_meta \
  review/0025_journal_personal_risk migrations/0026_age_group_rpc_only; do
  psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "supabase/$f.sql" >/dev/null 2>"$TMP/migr.err" || { echo "FAIL $f"; cat "$TMP/migr.err"; exit 2; }
done
ok "Production chain + 0026 on PostgreSQL $(q 'SHOW server_version')"

u() { printf '00000000-0000-0000-0000-0000000f1c0%s' "$1"; }
q "INSERT INTO auth.users (id, email) VALUES ('$(u 1)', 'f1c1@example.com'), ('$(u 2)', 'f1c2@example.com'), ('$(u 3)', 'f1c3@example.com');" >/dev/null
# U2 and U3: a group chosen more than 24 hours ago (through the function, then its audit time moved back)
for i in 2 3; do
  q "SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '$(u $i)', false); SELECT public.set_age_group('25-34');" >/dev/null
  q "UPDATE public.audit_log SET created_at = created_at - INTERVAL '25 hours' WHERE user_id = '$(u $i)';" >/dev/null
done

# Each line of stdin is one session of person $1, all released at the same moment by an advisory-lock barrier
parallel() {
  local who=$1 i=0 holder
  rm -rf "$TMP/out" && mkdir -p "$TMP/out"
  psql -X -q -At -d "$DB" -c "SELECT pg_advisory_lock(4242026); SELECT pg_sleep(1.5);" >/dev/null &
  holder=$!
  sleep 0.4
  while IFS= read -r sql; do
    ( psql -X -q -At -v ON_ERROR_STOP=1 -d "$DB" -c "SELECT pg_advisory_lock_shared(4242026); SELECT pg_advisory_unlock_shared(4242026);" \
        -c "SET ROLE authenticated;" -c "SELECT set_config('request.jwt.claim.sub', '$who', false);" -c "$sql" \
        >"$TMP/out/$i.out" 2>"$TMP/out/$i.err" ) &
    i=$((i + 1))
  done
  wait
  wait "$holder" 2>/dev/null || true
}
count_out() { cat "$TMP"/out/*.out 2>/dev/null | grep -c -x -- "$1" || true; }
count_err() { grep -l -- "$1" "$TMP"/out/*.err 2>/dev/null | wc -l | tr -d ' '; }
audits() { q "SELECT count(*) FROM public.audit_log WHERE user_id = '$1' AND event = 'age_group_changed'"; }

# C1. The first choice from 10 sessions at once: all succeed, one change, one audit row
for k in $(seq 1 10); do echo "SELECT 'R:' || public.set_age_group('18-24');"; done | parallel "$(u 1)"
[ "$(count_out R:true)" = 10 ] && [ "$(audits "$(u 1)")" = 1 ] && [ "$(q "SELECT age_group || '/' || minor_mode FROM public.profiles WHERE id = '$(u 1)'")" = "18-24/false" ] \
  && ok "C1: first choice ×10 at once → 1 change, 1 audit row, the rest are the same value" \
  || bad "C1: true=$(count_out R:true) audits=$(audits "$(u 1)") errs=$(cat "$TMP"/out/*.err)"

# C2. Two different changes after 24 hours, 10 sessions at once: exactly one goes through, the others wait 24 hours
for k in $(seq 1 5); do echo "SELECT 'R:' || public.set_age_group('18-24');"; echo "SELECT 'R:' || public.set_age_group('35+');"; done | parallel "$(u 2)"
final=$(q "SELECT age_group FROM public.profiles WHERE id = '$(u 2)'")
won=$(q "SELECT meta ->> 'new_age_group' FROM public.audit_log WHERE user_id = '$(u 2)' AND created_at > now() - INTERVAL '1 hour'")
[ "$(count_err age_group_cooldown)" = 5 ] && [ "$(count_out R:true)" = 5 ] && [ "$(audits "$(u 2)")" = 2 ] && [ "$won" = "$final" ] \
  && ok "C2: 10 concurrent changes → one change ($final), its 4 repeats are no-ops, 5 others refused (24 hours), 1 new audit row" \
  || bad "C2: true=$(count_out R:true) cooldown=$(count_err age_group_cooldown) audits=$(audits "$(u 2)") final=$final won=$won errs=$(cat "$TMP"/out/*.err)"

# C3. Into 16-17 and out of it at the same moment: whatever the order, a person never ends outside 16-17 within 24 hours
#     of entering it
for k in $(seq 1 5); do echo "SELECT 'R:' || public.set_age_group('16-17');"; echo "SELECT 'R:' || public.set_age_group('35+');"; done | parallel "$(u 3)"
final3=$(q "SELECT age_group || '/' || minor_mode FROM public.profiles WHERE id = '$(u 3)'")
entered=$(q "SELECT count(*) FROM public.audit_log WHERE user_id = '$(u 3)' AND meta ->> 'new_age_group' = '16-17'")
[ "$entered" = 1 ] && [ "$final3" = "16-17/true" ] \
  && ok "C3: concurrent moves into and out of 16-17 → ends in 16-17 (minor_mode on), entered once" \
  || bad "C3: final=$final3 entered=$entered audits=$(audits "$(u 3)") errs=$(cat "$TMP"/out/*.err)"

# C4. Direct writes from 10 sessions at once: all refused, nothing changed
for k in $(seq 1 10); do echo "UPDATE public.profiles SET age_group = '35+' WHERE id = '$(u 1)';"; done | parallel "$(u 1)"
[ "$(count_err 'permission denied')" = 10 ] && [ "$(q "SELECT age_group FROM public.profiles WHERE id = '$(u 1)'")" = "18-24" ] \
  && ok "C4: 10 concurrent direct UPDATEs of age_group → all refused, value unchanged" \
  || bad "C4: refused=$(count_err 'permission denied') errs=$(cat "$TMP"/out/*.err)"

# C5. Real roles: the owner writes the column directly (allowed to it) — audited as 'direct', so the person's next
#     change counts its 24 hours from it; the person's own set_age_group writes exactly one audit row (no double row)
q "UPDATE public.audit_log SET created_at = created_at - INTERVAL '25 hours' WHERE user_id = '$(u 1)';" >/dev/null
q "UPDATE public.profiles SET age_group = '16-17' WHERE id = '$(u 1)';" >/dev/null
direct=$(q "SELECT count(*) FROM public.audit_log WHERE user_id = '$(u 1)' AND meta ->> 'source' = 'direct' AND meta ->> 'new_age_group' = '16-17'")
leave=$(q "SET ROLE authenticated; SELECT set_config('request.jwt.claim.sub', '$(u 1)', false); SELECT public.set_age_group('18-24');" 2>&1 | tail -1)
[ "$direct" = 1 ] && [[ "$leave" == *age_group_cooldown* ]] && [ "$(q "SELECT minor_mode FROM public.profiles WHERE id = '$(u 1)'")" = t ] \
  && ok "C5: a direct write by the owner is audited (source direct) and the 24 hours count from it" \
  || bad "C5: direct=$direct leave=$leave"

psql -X -q -d postgres -c "DROP DATABASE IF EXISTS $DB" >/dev/null
rm -rf "$TMP"
[ "$FAILED" = 0 ] && echo "ALL AGE GROUP CONCURRENCY TESTS PASSED" || echo "SOME AGE GROUP CONCURRENCY TESTS FAILED"
exit "$FAILED"
