import { describe, it, expect } from "vitest";
import { addDaysToKey, dayKeyInZone, deviceDayKey, isDayKey, mondayOfKey, tryAddDaysToKey, weekdayOfKey } from "./day-key";

describe("game day key (account time zone)", () => {
  it("uses the account zone, not UTC and not the device", () => {
    // 20:30 UTC on the 12th is already the 13th in Tbilisi (UTC+4)
    expect(dayKeyInZone(new Date("2026-11-12T20:30:00Z"), "Asia/Tbilisi")).toBe("2026-11-13");
    // 03:30 UTC on the 13th is still the 12th in New York (UTC−5)
    expect(dayKeyInZone(new Date("2026-11-13T03:30:00Z"), "America/New_York")).toBe("2026-11-12");
    expect(dayKeyInZone(new Date("2026-11-12T23:59:59Z"), "UTC")).toBe("2026-11-12");
  });

  it("handles the extreme zones and the change to winter time", () => {
    const t = new Date("2026-11-12T11:00:00Z");
    expect(dayKeyInZone(t, "Pacific/Kiritimati")).toBe("2026-11-13"); // UTC+14
    expect(dayKeyInZone(t, "Etc/GMT+12")).toBe("2026-11-11"); // UTC−12
    // New York leaves summer time on 2026-11-01 at 06:00 UTC: the date does not jump
    expect(dayKeyInZone(new Date("2026-11-01T05:30:00Z"), "America/New_York")).toBe("2026-11-01");
    expect(dayKeyInZone(new Date("2026-11-01T06:30:00Z"), "America/New_York")).toBe("2026-11-01");
    expect(dayKeyInZone(new Date("2026-11-02T04:59:00Z"), "America/New_York")).toBe("2026-11-01");
    expect(dayKeyInZone(new Date("2026-11-02T05:00:00Z"), "America/New_York")).toBe("2026-11-02");
  });

  it("falls back to the device date for an empty or unknown zone", () => {
    const t = new Date("2026-11-12T12:00:00Z");
    expect(dayKeyInZone(t, "")).toBe(deviceDayKey(t));
    expect(dayKeyInZone(t, "Not/AZone")).toBe(deviceDayKey(t));
    expect(dayKeyInZone(t, null)).toBe(deviceDayKey(t));
  });

  it("does calendar arithmetic on keys", () => {
    expect(addDaysToKey("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDaysToKey("2026-01-01", -1)).toBe("2025-12-31");
    expect(weekdayOfKey("2026-11-16")).toBe(0); // Monday
    expect(weekdayOfKey("2026-11-15")).toBe(6); // Sunday
    expect(mondayOfKey("2026-11-15")).toBe("2026-11-09");
    expect(mondayOfKey("2026-11-16")).toBe("2026-11-16");
  });

  // Independent proleptic Gregorian arithmetic (days since 1970-01-01), no Date involved.
  const daysFromCivil = (y: number, m: number, d: number) => {
    y -= m <= 2 ? 1 : 0;
    const era = Math.floor(y / 400), yoe = y - era * 400, doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
    return era * 146097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy - 719468;
  };
  const civil = (z: number) => {
    z += 719468;
    const era = Math.floor(z / 146097), doe = z - era * 146097;
    const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
    const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100)), mp = Math.floor((5 * doy + 2) / 153);
    const d = doy - Math.floor((153 * mp + 2) / 5) + 1, m = mp + (mp < 10 ? 3 : -9), y = yoe + era * 400 + (m <= 2 ? 1 : 0);
    return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  };
  const keyDays = (key: string) => { const [y, m, d] = key.split("-").map(Number); return daysFromCivil(y, m, d); };

  it("keeps years 0000-0099 literal (Date.UTC maps them to 1900-1999), across year ends and leap days", () => {
    expect(addDaysToKey("0099-01-05", 0)).toBe("0099-01-05");
    expect(addDaysToKey("0099-01-05", 6)).toBe("0099-01-11");
    expect(addDaysToKey("0099-12-31", 1)).toBe("0100-01-01");
    expect(addDaysToKey("0004-02-28", 1)).toBe("0004-02-29"); // leap year
    expect(addDaysToKey("0100-02-28", 1)).toBe("0100-03-01"); // century, not leap
    expect(addDaysToKey("0400-02-28", 1)).toBe("0400-02-29"); // every 400 years: leap
    for (let z = daysFromCivil(0, 1, 1); z <= daysFromCivil(120, 12, 31); z++) {
      const key = civil(z);
      expect(addDaysToKey(key, 0)).toBe(key);
      expect(addDaysToKey(key, 1)).toBe(civil(z + 1));
      expect(addDaysToKey(key, 7)).toBe(civil(z + 7));
      expect(weekdayOfKey(key)).toBe(((z + 3) % 7 + 7) % 7); // 1970-01-01 was a Thursday
    }
  });

  it("is unchanged for years 100-9999: the same keys as the previous Date.UTC arithmetic", () => {
    const previousAdd = (key: string, n: number) => { const [y, m, d] = key.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
    const previousWeekday = (key: string) => { const [y, m, d] = key.split("-").map(Number); return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7; };
    const check = (key: string) => {
      for (const n of [-400, -8, -7, -1, 0, 1, 6, 7, 366]) expect(addDaysToKey(key, n)).toBe(previousAdd(key, n));
      expect(weekdayOfKey(key)).toBe(previousWeekday(key));
      expect(mondayOfKey(key)).toBe(civil(keyDays(key) - previousWeekday(key)));
    };
    for (let z = daysFromCivil(1899, 12, 1); z <= daysFromCivil(2101, 1, 31); z++) check(civil(z)); // every day in real use
    for (let z = daysFromCivil(501, 6, 1); z <= daysFromCivil(9998, 1, 1); z += 997) check(civil(z)); // sampled
  });

  it("never returns a truncated key outside 0000-01-01…9999-12-31", () => {
    // Before: "+010000-01" and "-000001-12" (toISOString of a 5-6 digit year, cut to 10 characters).
    expect(() => addDaysToKey("9999-12-31", 1)).toThrow(RangeError);
    expect(() => addDaysToKey("0000-01-01", -1)).toThrow(RangeError);
    expect(() => addDaysToKey("9999-12-25", 7)).toThrow(RangeError);
    expect(() => mondayOfKey("0000-01-01")).toThrow(RangeError); // a Saturday: its Monday is in year -1
    expect(addDaysToKey("9999-12-30", 1)).toBe("9999-12-31");
    expect(addDaysToKey("0000-01-02", -1)).toBe("0000-01-01");
    expect(tryAddDaysToKey("9999-12-31", 1)).toBeNull();
    expect(tryAddDaysToKey("0000-01-01", -1)).toBeNull();
    expect(tryAddDaysToKey("not-a-key", 1)).toBeNull();
    expect(tryAddDaysToKey("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("pads the device key to a four-digit year", () => {
    const t = new Date(2026, 0, 5, 12);
    expect(deviceDayKey(t)).toBe("2026-01-05");
    t.setFullYear(99);
    expect(deviceDayKey(t)).toBe("0099-01-05");
  });

  it("isDayKey accepts only real calendar days of 0000-01-01 … 9999-12-31, before any arithmetic", () => {
    for (const key of ["0000-01-01", "9999-12-31", "2024-02-29", "2026-12-14"]) expect(isDayKey(key)).toBe(true);
    for (const key of ["2026-02-29", "2026-02-31", "2026-13-01", "2026-00-10", "2026-12-00", "10000-01-01", "-000001-12", "2026-1-01", " 2026-12-14", "", null, undefined, 20261214, {}])
      expect(isDayKey(key)).toBe(false);
  });
});

// PLAN-SAFETY FIX-03: keys keep the YYYY-MM-DD contract for every year of 0000 … 9999 in every zone. Intl writes year 0 as
// «1 BC», so the era decides the year: a day before 0001-01-01 never becomes a valid 0001 key, and a day outside
// 0000 … 9999 gets an extended (±YYYYYY) form that isDayKey rejects.
describe("dayKeyInZone: early years, eras and the edges of the range", () => {
  it("pads every year 0001 … 0099 to four digits, in UTC and across zones", () => {
    for (let y = 1; y <= 99; y++) {
      const key = `${String(y).padStart(4, "0")}-06-15`;
      expect(dayKeyInZone(new Date(`${key}T12:00:00Z`), "UTC")).toBe(key);
      expect(isDayKey(dayKeyInZone(new Date(`${key}T12:00:00Z`), "Asia/Tbilisi"))).toBe(true);
    }
    expect(dayKeyInZone(new Date("0099-12-31T23:00:00Z"), "Asia/Tbilisi")).toBe("0100-01-01");
    expect(dayKeyInZone(new Date("0001-01-01T12:00:00Z"), "UTC")).toBe("0001-01-01");
  });

  it("a day before 0001-01-01 is year 0000 (era BC), never 0001", () => {
    expect(dayKeyInZone(new Date("0000-12-31T12:00:00Z"), "UTC")).toBe("0000-12-31");
    expect(dayKeyInZone(new Date("0000-01-01T12:00:00Z"), "UTC")).toBe("0000-01-01");
    expect(dayKeyInZone(new Date("0001-01-01T06:00:00Z"), "Etc/GMT+12")).toBe("0000-12-31"); // still the 31st there
    expect(dayKeyInZone(new Date("0000-12-31T18:00:00Z"), "Etc/GMT-12")).toBe("0001-01-01"); // already the 1st there
  });

  it("days outside 0000 … 9999 are no day keys (extended form), so no consumer accepts them", () => {
    const before = dayKeyInZone(new Date("-000001-06-01T12:00:00Z"), "UTC");
    const after = dayKeyInZone(new Date("9999-12-31T12:00:00Z"), "Pacific/Kiritimati"); // UTC+14: 10000-01-01 there
    expect(before).toBe("-000001-06-01");
    expect(after).toBe("+010000-01-01");
    for (const key of [before, after]) expect(isDayKey(key)).toBe(false);
    expect(dayKeyInZone(new Date("9999-12-31T12:00:00Z"), "UTC")).toBe("9999-12-31");
  });

  it("the device fallback uses the same form", () => {
    const d = new Date(2026, 0, 5, 12);
    d.setFullYear(0);
    expect(deviceDayKey(d)).toBe("0000-01-05");
    d.setFullYear(-1);
    expect(deviceDayKey(d)).toBe("-000001-01-05");
    d.setFullYear(10000);
    expect(deviceDayKey(d)).toBe("+010000-01-05");
  });
});
