/**
 * The game day: a calendar date (YYYY-MM-DD) in the account's time zone (docs/quests-2.0-plan.md, 4.2).
 * Home, Profile and Quests take "today" from here, so they always agree.
 */

const formatters = new Map<string, Intl.DateTimeFormat | null>();

function formatterFor(timeZone: string): Intl.DateTimeFormat | null {
  if (!formatters.has(timeZone)) {
    try {
      // the era decides the year: Intl writes year 0 as «1 BC», which must never read as 0001
      formatters.set(timeZone, new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", era: "short" }));
    } catch {
      formatters.set(timeZone, null); // unknown zone id
    }
  }
  return formatters.get(timeZone) ?? null;
}

/**
 * YYYY-MM-DD for years 0000 … 9999 (astronomical: year 0 is 1 BC). Outside them the extended ISO form (±YYYYYY), which
 * no day-key check accepts, so a day beyond the range never passes as a valid key.
 */
function keyOf(year: number, month: number, day: number): string {
  const y = year >= 0 && year <= 9999 ? String(year).padStart(4, "0") : `${year < 0 ? "-" : "+"}${String(Math.abs(year)).padStart(6, "0")}`;
  return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Calendar date of this device's clock (the fallback when the zone is missing or unknown). */
export function deviceDayKey(date: Date): string {
  return keyOf(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

/** Calendar date of `date` in the IANA time zone (device date if the zone is empty or unknown). */
export function dayKeyInZone(date: Date, timeZone?: string | null): string {
  const f = timeZone ? formatterFor(timeZone) : null;
  if (!f) return deviceDayKey(date);
  const parts = f.formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const era = parts.find((p) => p.type === "era")?.value;
  return keyOf(era === "BC" ? 1 - get("year") : get("year"), get("month"), get("day"));
}

/**
 * UTC midnight of a calendar date. setUTCFullYear keeps years 0–99 literal; Date.UTC would map them to 1900–1999.
 * Identical to Date.UTC for every year from 100 on.
 */
function utcDate(y: number, m: number, d: number): Date {
  const t = new Date(0);
  t.setUTCFullYear(y, m - 1, d);
  return t;
}

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The day `n` days after `key` (n may be negative). Keys cover 0000-01-01 … 9999-12-31: a result outside that range
 * (toISOString would give "+010000-…" or "-000001-…", cut to a wrong 10-character key) throws a RangeError, as an
 * invalid key already does. Callers that can reach a boundary (plan navigation) use tryAddDaysToKey.
 */
export function addDaysToKey(key: string, n: number): string {
  const [y, m, d] = key.split("-").map(Number);
  const result = utcDate(y, m, d + n).toISOString().slice(0, 10); // RangeError for an invalid date
  if (!DAY_KEY.test(result)) throw new RangeError("Day key outside 0000-01-01 … 9999-12-31");
  return result;
}

/**
 * A real calendar day of 0000-01-01 … 9999-12-31 (2026-02-31 does not roll over into March). Keys from the address,
 * storage, the cloud or a backup are checked with it before any calendar arithmetic.
 */
export function isDayKey(value: unknown): value is string {
  if (typeof value !== "string" || !DAY_KEY.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  return utcDate(y, m, d).toISOString().slice(0, 10) === value;
}

/** addDaysToKey, or null when `key` is invalid or the result leaves 0000-01-01 … 9999-12-31. */
export function tryAddDaysToKey(key: string, n: number): string | null {
  try {
    return addDaysToKey(key, n);
  } catch {
    return null;
  }
}

/** 0 = Monday … 6 = Sunday. */
export function weekdayOfKey(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return (utcDate(y, m, d).getUTCDay() + 6) % 7;
}

/** Monday of the week that contains `key`. */
export function mondayOfKey(key: string): string {
  return addDaysToKey(key, -weekdayOfKey(key));
}
