import { describe, it, expect } from "vitest";
import {
  defaultReportFilters,
  reportSummary,
  reportGroupKey,
  reportDuration,
  reportTimezone,
  reportsCSV,
  reportBacktests,
} from "./reports";
import type { Trade, Account, Note } from "./types";

const now = new Date("2026-12-01T22:00:00Z");

const account: Account = {
  id: "a",
  name: "A",
  currency: "USD",
  type: "personal",
  platform: "manual",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  startBalance: 10000,
};

const f = () => defaultReportFilters();

const trade = (id: string, overrides: Partial<Trade> = {}): Trade => ({
  id,
  accountId: "a",
  instrument: "EURUSD",
  direction: "long",
  status: "closed",
  result: "breakeven",
  openedAt: "2026-11-30T10:00:00Z",
  closedAt: "2026-11-30T11:00:00Z",
  createdAt: "2026-11-30T10:00:00Z",
  updatedAt: "2026-11-30T11:00:00Z",
  schemaVersion: 6,
  source: "manual",
  verification: "unverified",
  emotions: [],
  mistakes: [],
  pnlMoney: 0,
  rMultiple: 0,
  ...overrides,
});

describe("Report summary totals", () => {
  it("counts winning, flat and losing days and averages them", () => {
    // Day 2026-11-30: +130 and -70 = +60  -> winning
    // Day 2026-12-01: +40 and -40 = 0     -> flat
    // Day 2026-12-02: -90                 -> losing
    // averageDay = (60 + 0 - 90) / 3 = -10
    const rows = [
      trade("d1a", { pnlMoney: 130, result: "win", closedAt: "2026-11-30T10:00:00Z" }),
      trade("d1b", { pnlMoney: -70, result: "loss", closedAt: "2026-11-30T11:00:00Z" }),
      trade("d2a", { pnlMoney: 40, result: "win", closedAt: "2026-12-01T10:00:00Z" }),
      trade("d2b", { pnlMoney: -40, result: "loss", closedAt: "2026-12-01T11:00:00Z" }),
      trade("d3", { pnlMoney: -90, result: "loss", closedAt: "2026-12-02T10:00:00Z" }),
    ];
    const s = reportSummary(rows, [account], "money", "UTC");
    expect(s.winningDays).toBe(1);
    expect(s.losingDays).toBe(1);
    expect(s.flatDays).toBe(1);
    expect(s.knownDays).toBe(3);
    expect(s.dayCount).toBe(3);
    expect(s.averageDay).toBe(-10);
    expect(s.bestDay).toBe(60);
    expect(s.worstDay).toBe(-90);
  });
});

describe("Report summary sum with bad values", () => {
  it("NaN, Infinity and unknown result leave the sum of known values intact", () => {
    // known = [100]; NaN and Infinity are filtered out by `finite`, unknown result adds no value
    // sum = 100, average = 100, best = 100, worst = 100, complete = false
    const rows = [
      trade("n1", { pnlMoney: 100, result: "win", closedAt: "2026-11-30T10:00:00Z" }),
      trade("n2", { pnlMoney: NaN, result: undefined as never, closedAt: "2026-11-30T11:00:00Z" }),
      trade("n3", { pnlMoney: Infinity, result: "win", closedAt: "2026-12-01T10:00:00Z" }),
    ];
    const s = reportSummary(rows, [account], "money", "UTC");
    expect(s.finance.known).toBe(1);
    expect(s.finance.result).toBe(100);
    expect(s.average).toBe(100);
    expect(s.best).toBe(100);
    expect(s.worst).toBe(100);
    expect(s.complete).toBe(false);
  });
});

describe("Duration group boundaries", () => {
  it.each([
    [14, "lt15"],
    [15, "15_60"],
    [59, "15_60"],
    [60, "60_240"],
    [239, "60_240"],
    [240, "240_1440"],
    [1439, "240_1440"],
    [1440, "gte1440"],
  ])("exact boundary %i minutes -> %s", (minutes, key) => {
    const opened = "2026-11-30T10:00:00Z";
    const closed = new Date(Date.parse(opened) + minutes * 60000).toISOString();
    const t = trade("dur", { openedAt: opened, closedAt: closed });
    expect(reportDuration(t)).toBe(minutes);
    expect(reportGroupKey(t, "duration", "UTC")).toBe(key);
  });
});

describe("Timezone fallback", () => {
  it("invalid timezone falls back to UTC, valid zones pass through", () => {
    expect(reportTimezone("Not/AZone")).toBe("UTC");
    expect(reportTimezone("UTC")).toBe("UTC");
    expect(reportTimezone("Asia/Tbilisi")).toBe("Asia/Tbilisi");
  });
});

describe("reportsCSV quoting", () => {
  it("quotes text with spaces and newlines, keeps numbers lossless", () => {
    const csv = reportsCSV(["Name", "Value"], [
      ["a\nb", 1],
      ["c d", 2],
    ]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('"a\nb"');
    expect(csv).toContain('"c d"');
    expect(csv).toContain("1");
    expect(csv).toContain("2");
  });
});

describe("reportBacktests text match and result", () => {
  it("matches title text with spaces and newline and computes winRate and averageR", () => {
    const note: Note = {
      id: "n1",
      templateKey: "backtest",
      body: "Conclusion with sufficient length to pass the minimum length check.",
      tags: [],
      pinned: false,
      createdAt: "2026-11-01T00:00:00Z",
      updatedAt: "2026-11-01T00:00:00Z",
      backtest: {
        instrument: "EURUSD",
        timeframe: "H1",
        setup: "My Setup",
        periodFrom: "2026-10-01",
        periodTo: "2026-11-01",
        setups: 10,
        wins: 2,
        losses: 5,
        breakeven: 3,
        avgWinR: 3,
        avgLossR: -2,
      },
    };
    const withSpaces = { ...note, title: "My Backtest\nTitle" };
    // total = 2*3 + 5*(-2) = -4; averageR = -4/10 = -0.4 ; winRate = 2/10 = 0.2
    const found = reportBacktests([withSpaces], { ...f(), search: "my backtest" }, now, "UTC");
    expect(found).toHaveLength(1);
    expect(found[0].winRate).toBe(0.2);
    expect(found[0].averageR).toBe(-0.4);
    expect(
      reportBacktests([withSpaces], { ...f(), search: "my backtest\ntitle" }, now, "UTC")
    ).toHaveLength(1);
    expect(reportBacktests([withSpaces], { ...f(), search: "nomatch" }, now, "UTC")).toEqual([]);
  });
});
