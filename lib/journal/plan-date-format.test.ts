import { describe, expect, it, vi } from "vitest";
import { formatPlanDate, formatPlanRange } from "./plan-date-format";

describe("Plan calendar-date presentation", () => {
  it.each(["ru", "en"])("formats a single civil day and collapses a same-day range (%s)", lang => {
    const value = formatPlanDate("2026-12-31", lang);
    expect(value).toContain("31");
    expect(value).toContain("2026");
    expect(value).not.toContain("2026-12-31");
    expect(formatPlanRange("2026-12-31", "2026-12-31", lang)).toBe(value);
  });
  it("retains both years in a cross-year week", () => {
    expect(formatPlanRange("2026-12-28", "2027-01-03", "ru")).toMatch(/28.*дек.*2026.*3.*янв.*2027/);
    expect(formatPlanRange("2026-12-28", "2027-01-03", "en")).toMatch(/Dec.*28.*2026.*Jan.*3.*2027/);
  });
  it.each(["America/New_York", "Asia/Tbilisi", "Pacific/Honolulu"])("does not move a civil day in device timezone %s", zone => {
    vi.stubEnv("TZ", zone);
    try {
      expect(formatPlanDate("2026-03-08", "en")).toBe("Mar 8, 2026");
      expect(formatPlanDate("2026-11-01", "en")).toBe("Nov 1, 2026");
      expect(formatPlanDate("2024-02-29", "en")).toBe("Feb 29, 2024");
    } finally { vi.unstubAllEnvs(); }
  });
  it.each(["", "2026-02-29", "2026-13-01", "not-a-date"])("does not invent an invalid date (%s)", key => {
    expect(formatPlanDate(key, "ru")).toBe("—");
    expect(formatPlanRange(key, "2026-12-01", "en")).toBe("—");
  });
});
