import { describe, it, expect } from "vitest";
import {
  defaultReportFilters,
  reportTrades,
  reportRange,
  reportSummary,
  reportGroups,
  reportRankings,
  reportGroupKey,
  riskBucket,
  reportsCSV,
  reportBacktests,
  reportInstant,
} from "./reports";
import { dashboardFinance } from "./dashboard-finance";
import { dashboardOutcomes } from "./dashboard";
import type { Trade, Account, Note } from "./types";
const now = new Date("2026-12-01T22:00:00Z");
const a: Account = {
  id: "a",
  name: "A",
  currency: "USD",
  type: "personal",
  platform: "manual",
  createdAt: "2026-01-01Z",
  startBalance: 10000,
};
const trade = (id: string, money: number, extra: Partial<Trade> = {}): Trade => ({
  id,
  accountId: "a",
  instrument: "EURUSD",
  direction: "long",
  status: "closed",
  result: money > 0 ? "win" : money < 0 ? "loss" : "breakeven",
  openedAt: "2026-11-30T10:00:00Z",
  closedAt: `2026-11-30T${id === "a" ? "11" : "12"}:00:00Z`,
  createdAt: "2026-11-30T10:00:00Z",
  updatedAt: "2026-11-30T12:00:00Z",
  schemaVersion: 6,
  source: "manual",
  verification: "unverified",
  emotions: [],
  mistakes: [],
  pnlMoney: money,
  rMultiple: money / 100,
  ...extra,
});
const f = () => ({ ...defaultReportFilters(), period: "all" as const });
describe("Reports shared financial contract", () => {
  it("defaults to all history while explicit periods and eligibility remain unchanged", () => {
    const old = trade("old", 100, { openedAt: "2020-01-01T10:00:00Z", closedAt: "2020-01-01T12:00:00Z" });
    const recent = trade("recent", 200);
    const rows = [old, recent, trade("open", 50, { status: "open" }), trade("future", 50, { closedAt: "2027-01-01T12:00:00Z" }), trade("deleted", 50, { deletedAt: "2026-11-30T12:00:00Z" })];
    expect(defaultReportFilters().period).toBe("all");
    expect(reportRange(defaultReportFilters(), now, "UTC")).toEqual({ from: "", to: "2026-12-01", valid: true });
    expect(reportTrades(rows, defaultReportFilters(), now, "UTC")).toEqual([old, recent]);
    expect(reportTrades(rows, { ...defaultReportFilters(), period: "30d" }, now, "UTC")).toEqual([recent]);
    expect(reportTrades(rows, { ...defaultReportFilters(), period: "custom", from: "2020-01-01", to: "2020-01-01" }, now, "UTC")).toEqual([old]);
    expect(reportTrades(rows, { ...defaultReportFilters(), instrument: "GBPUSD" }, now, "UTC")).toEqual([]);
    const changed = defaultReportFilters(); changed.period = "7d"; changed.accounts.push("a");
    expect(defaultReportFilters()).toMatchObject({ period: "all", accounts: [] });
  });
  it.each(["money", "R", "percent"] as const)(
    "matches Dashboard projection for identical rows in %s",
    (unit) => {
      const rows = [trade("a", 250, { fees: 50, swap: -20 }), trade("b", -100)];
      const s = reportSummary(rows, [a], unit, "UTC"),
        d = dashboardFinance(rows, [a], unit, "UTC");
      expect(s.finance).toEqual(d);
      expect(s.outcomes).toEqual(dashboardOutcomes(rows));
      expect(s.finance.result).toBe(unit === "money" ? 150 : 1.5);
      expect(s.finance.factor.value).toBe(2.5);
    }
  );
  it("never replaces unknowns by zero; BE remains in denominator; no losses is distinct", () => {
    const rows = [trade("a", 0), trade("b", 250, { rMultiple: undefined })];
    const s = reportSummary(rows, [a], "R", "UTC");
    expect(s.outcomes.winRate).toBe(0.5);
    expect(s.r.known).toBe(1);
    expect(s.r.result).toBe(0);
    expect(s.averageR).toBe(0);
    expect(s.expectancy).toBeNull();
    expect(s.drawdown).toBeNull();
    expect(s.finance.factor.state).toBe("no-losses");
    expect(
      reportSummary([trade("a", 0, { result: undefined as never })], [a], "money", "UTC").outcomes
        .winRate
    ).toBeNull();
  });
  it("blocks mixed currencies and missing accounts; preserves comparable R and per-account units", () => {
    const b = { ...a, id: "b", currency: "EUR" as const };
    const rows = [trade("a", 250), trade("b", -100, { accountId: "b" })];
    expect(reportSummary(rows, [a, b], "money", "UTC").finance.result).toBeNull();
    expect(reportSummary(rows, [a, b], "R", "UTC").finance.result).toBe(1.5);
    expect(reportSummary(rows, [a], "money", "UTC").finance.result).toBeNull();
    expect(
      reportGroups(rows, [a, b], "account", "money", "UTC").map(
        (r) => r.summary.finance.basis.currency
      )
    ).toEqual(["USD", "EUR"]);
    expect(reportSummary(rows, [a, b], "percent", "UTC").finance.result).toBeNull();
  });
  it("uses closed chronology for streaks and drawdown; unknown and BE break streaks", () => {
    const rows = [
      trade("a", 250),
      trade("b", -100),
      trade("c", 50, { closedAt: "2026-11-30T13:00:00Z" }),
    ];
    const s = reportSummary([...rows].reverse(), [a], "money", "UTC");
    expect(s.drawdown).toBe(100);
    expect(s.recovery).toBe(2);
    expect(s.winStreak).toBe(1);
    expect(s.holding).toBe(120);
    expect(
      reportSummary([rows[0], { ...rows[1], closedAt: rows[0].closedAt }], [a], "money", "UTC")
        .drawdown
    ).toBeNull();
  });
  it("does not call empty periods zero-return days or manufacture holding timestamps", () => {
    const s = reportSummary([], [a], "money", "UTC");
    expect(s.finance.result).toBeNull();
    expect(s.dayCount).toBe(0);
    expect(s.holding).toBeNull();
    expect(
      reportSummary([trade("a", 0, { openedAt: "bad" })], [a], "money", "UTC").holding
    ).toBeNull();
    expect(reportGroupKey(trade("a", 0, { openedAt: "bad" }), "hour", "UTC")).toBe("unknown");
  });
  it.each([
    [0, "lt025"],
    [0.249, "lt025"],
    [0.25, "025_05"],
    [0.5, "05_1"],
    [1, "1_2"],
    [2, "1_2"],
    [2.01, "gt2"],
    [-1, "unknown"],
    [NaN, "unknown"],
    [Infinity, "unknown"],
  ])("risk boundary %s belongs to exactly %s", (risk, key) => {
    expect(riskBucket(trade("a", 500, { riskPercent: risk as number }))).toBe(key);
  });
  it("retains saved strategy revisions and canonical arbitrary symbols", () => {
    const rows = [
      trade("a", 10, { strategyId: "x", strategyVersion: 1, instrument: " nas100 " }),
      trade("b", 10, { strategyId: "x", strategyVersion: 2, instrument: "NAS100" }),
    ];
    expect(reportGroups(rows, [a], "strategy", "R", "UTC").map((r) => r.key)).toEqual([
      "x@1",
      "x@2",
    ]);
    expect(reportGroups(rows, [a], "instrument", "R", "UTC")).toHaveLength(1);
  });
});
describe("Reports selection, timezone and exports", () => {
  it("rejects date-only, offset-less and invalid calendar instants instead of manufacturing a time", () => {
    for (const value of ["2026-11-30", "2026-11-30T12:00:00", "2026-02-30T12:00:00Z", "bad"])
      expect(reportInstant(value)).toBeNull();
    expect(reportInstant("2026-11-30T12:00:00+04:00")).toBe(Date.parse("2026-11-30T08:00:00Z"));
    expect(reportTrades([trade("a", 50, { closedAt: "2026-11-30" })], f(), now, "UTC")).toEqual([]);
  });
  it("intersects every filter without mutating trades, and excludes future/open/tombstone/missing close", () => {
    const t = trade("a", 250, { session: "london", strategyId: "s", riskPercent: 1 });
    const rows = [
      t,
      trade("b", 0),
      { ...t, id: "gone", deletedAt: "2026-11-30Z" },
      { ...t, id: "open", status: "open" as const },
      { ...t, id: "missing", closedAt: undefined },
      { ...t, id: "future", closedAt: "2027-01-01Z" },
    ];
    const snapshot = JSON.stringify(rows);
    expect(
      reportTrades(
        rows,
        {
          ...f(),
          accounts: ["a"],
          instrument: " eurusd ",
          session: "london",
          strategy: "s",
          direction: "long",
          source: "manual",
          verification: "unverified",
          search: "account",
        },
        now,
        "UTC",
        { a: "Account A" }
      )
    ).toEqual([t]);
    expect(reportTrades(rows, { ...f(), direction: "short" }, now, "UTC")).toEqual([]);
    expect(JSON.stringify(rows)).toBe(snapshot);
  });
  it.each(["UTC", "Asia/Tbilisi", "America/New_York"])(
    "calendar periods in %s use date keys, not rolling milliseconds",
    (zone) => {
      const range = reportRange({ ...f(), period: "today" }, now, zone);
      expect(range.valid).toBe(true);
      expect(reportRange({ ...f(), period: "7d" }, now, zone).from <= range.from).toBe(true);
      expect(
        reportRange({ ...f(), period: "custom", from: "2026-02-30", to: "2026-03-01" }, now, zone)
          .valid
      ).toBe(false);
    }
  );
  it("groups close dates across year boundaries, entry hour in its own zone, and both DST folds together", () => {
    const t = trade("a", 50, {
      openedAt: "2026-11-01T05:30:00Z",
      closedAt: "2026-11-01T06:30:00Z",
    });
    expect(reportGroupKey(t, "hour", "America/New_York")).toBe("01");
    expect(
      reportGroupKey({ ...t, openedAt: "2026-11-01T06:15:00Z" }, "hour", "America/New_York")
    ).toBe("01");
    expect(reportGroupKey({ ...t, closedAt: "2026-12-31T23:30:00Z" }, "day", "Asia/Tbilisi")).toBe(
      "2027-01-01"
    );
    expect(
      reportGroupKey(
        { ...t, openedAt: "2026-03-08T07:30:00Z", closedAt: "2026-03-08T08:00:00Z" },
        "hour",
        "America/New_York"
      )
    ).toBe("03");
  });
  it("exports lossless numbers, unknown blanks and safe quoted user text", () => {
    const csv = reportsCSV(
      ["Name", "Value"],
      [
        ["=1+1", null],
        ['"quoted", text', 1.23456789123],
        ["negative", -1],
      ]
    );
    expect(csv).toContain('"\'=1+1",""');
    expect(csv).toContain("1.23456789123");
    expect(csv).toContain('"-1"');
    expect(csv.startsWith("\uFEFF")).toBe(true);
  });
  it("uses existing structured backtests only, does not invent an account or reconstruct live trades", () => {
    const note = {
      id: "n",
      templateKey: "backtest",
      backtest: {
        instrument: "EURUSD",
        timeframe: "H1",
        setup: "Test",
        periodFrom: "2026-10-01",
        periodTo: "2026-11-01",
        setups: 10,
        wins: 6,
        losses: 3,
        breakeven: 1,
        avgWinR: 2,
        avgLossR: -1,
      },
    } as Note;
    expect(reportBacktests([note], f(), now, "UTC")[0].averageR).toBe(0.9);
    expect(reportBacktests([note], { ...f(), accounts: ["a"] }, now, "UTC")).toEqual([]);
    expect(
      reportBacktests(
        [{ ...note, backtest: { ...note.backtest!, avgLossR: undefined } }],
        f(),
        now,
        "UTC"
      )[0].averageR
    ).toBeNull();
  });
});

describe("Reports rankings use every reliable observation", () => {
  it.each([1, 4, 12, 20])("ranks complete groups with %i trades without a minimum", (count) => {
    const rows = Array.from({ length: count }, (_, i) => trade(String(i), 100));
    const groups = reportGroups(rows, [a], "instrument", "money", "UTC");
    const ranks = reportRankings(groups, "money");
    for (const row of Object.values(ranks)) expect(row?.trades.length).toBe(count);
    expect(ranks.best?.summary.finance.result).toBe(count * 100);
    expect(ranks.bestWR?.summary.outcomes.winRate).toBe(1);
  });
  it.each([1, 4, 12, 20])(
    "keeps count but never ranks incomplete metrics at %i trades",
    (count) => {
      const rows = Array.from({ length: count }, (_, i) =>
        trade(String(i), 100, {
          instrument: "AAA",
          ...(i === count - 1
            ? { pnlMoney: undefined, rMultiple: undefined, result: undefined }
            : {}),
        })
      );
      rows.push(trade("known", 50, { instrument: "BBB" }));
      for (const unit of ["money", "R"] as const) {
        const ranks = reportRankings(reportGroups(rows, [a], "instrument", unit, "UTC"), unit);
        expect(ranks.best?.key).toBe("BBB");
        expect(ranks.worst?.key).toBe("BBB");
        expect(ranks.bestWR?.key).toBe("BBB");
        expect(ranks.active?.key).toBe("AAA");
        expect(ranks.active?.trades.length).toBe(count);
        expect(ranks.active?.summary.finance.known).toBe(count - 1);
      }
    }
  );
  it.each([1, 4, 12, 20])(
    "does not compare currencies at %i trades; count and win rate remain valid",
    (count) => {
      const rows = Array.from({ length: count }, (_, i) => trade(String(i), 100));
      rows.push(trade("eur", 200, { accountId: "b" }));
      const accounts: Account[] = [a, { ...a, id: "b", currency: "EUR" }];
      const ranks = reportRankings(
        reportGroups(rows, accounts, "account", "money", "UTC"),
        "money"
      );
      expect(ranks.best).toBeUndefined();
      expect(ranks.worst).toBeUndefined();
      expect(ranks.active?.trades.length).toBe(count);
      expect(ranks.bestWR?.summary.outcomes.winRate).toBe(1);
      const r = reportRankings(reportGroups(rows, accounts, "account", "R", "UTC"), "R");
      expect(r.best?.summary.finance.result).toBe(Math.max(count, 2));
      expect(r.worst?.summary.finance.result).toBe(Math.min(count, 2));
    }
  );
  it("keeps mathematically defined zero win rate and zero result", () => {
    const ranks = reportRankings(
      reportGroups([trade("a", 0)], [a], "instrument", "money", "UTC"),
      "money"
    );
    expect(ranks.best?.summary.finance.result).toBe(0);
    expect(ranks.bestWR?.summary.outcomes.winRate).toBe(0);
  });
  it("returns no rankings for genuinely empty prefilled groups", () => {
    const ranks = reportRankings(reportGroups([], [a], "weekday", "R", "UTC"), "R");
    expect(Object.values(ranks).every((row) => row === undefined)).toBe(true);
  });
});
