/**
 * TIMEZONE-SAFETY (#306): the one check of a stored time zone id and the zone dates are shown in.
 *
 * The profile keeps its zone exactly as saved (migrateState accepts any non-empty string; a zone may also be unknown to
 * this browser, e.g. a newer IANA id on an older engine). Intl throws a RangeError for such a zone, so every date shown
 * in the profile zone goes through displayTimeZone: a known zone unchanged, anything else the device zone — the same
 * fallback dayKeyInZone uses for the game day. Display only: writes keep their own strict, fail-closed checks
 * (lib/saved-profile-zone.ts under the Web Lock), and nothing here rewrites the saved value.
 */
/** Distinct zone ids remembered; a flood of damaged values cannot grow the cache without bound. */
const CACHE_LIMIT = 64;
const checked = new Map<string, boolean>();

/** An IANA zone id this runtime knows, exactly as stored (no trimming, no coercion). Cached per id. */
export function isKnownTimeZone(zone: unknown): zone is string {
  if (typeof zone !== "string" || !zone || zone.trim() !== zone) return false;
  const cached = checked.get(zone);
  if (cached !== undefined) return cached;
  let known: boolean;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    known = true;
  } catch {
    known = false;
  }
  if (checked.size >= CACHE_LIMIT) checked.clear();
  checked.set(zone, known);
  return known;
}

/** The browser's own zone (never empty). */
export function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** The zone to show dates in: `zone` when it is known, else `fallback` (the device zone by default). */
export function displayTimeZone(zone: unknown, fallback?: string): string {
  return isKnownTimeZone(zone) ? zone : fallback ?? browserTimeZone();
}
