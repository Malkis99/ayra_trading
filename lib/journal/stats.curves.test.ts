import { describe, it, expect } from "vitest";
import {
  calculateEquityCurve,
  calculateCalendarMonth,
  calculateReportSlice,
  calculateJournalAnalytics,
} from "./stats";
import { Trade, Account } from "./types";

const acc: Account = {
  id: "acc_usd",
  name: "Main USD Account",
  type: "personal",
  currency: "USD",
  startBalance: 10000,
  platform: "manual",
  createdAt: "2026-01-01T00:00:00.000Z",
};

function trade(p: Partial<Trade> & { id: string }): Trade {
  const { id, ...rest } = p;
  return {
    id,
    accountId: rest.accountId ?? "acc_usd",
    instrument: rest.instrument ?? "EURUSD",
    direction: rest.direction ?? "long",
    status: rest.status ?? "closed",
    openedAt: rest.openedAt ?? "2026-03-01T10:00:00.000Z",
    closedAt: rest.closedAt,
    rMultiple: rest.rMultiple,
    pnlMoney: rest.pnlMoney,
    result: rest.result ?? "win",
    emotions: rest.emotions ?? [],
    mistakes: rest.mistakes ?? [],
    verification: rest.verification ?? "unverified",
    source: rest.source ?? "manual",
    createdAt: rest.createdAt ?? "2026-03-01T10:00:00.000Z",
    updatedAt: rest.updatedAt ?? "2026-03-01T10:00:00.000Z",
    schemaVersion: rest.schemaVersion ?? 1,
    ...rest,
  } as Trade;
}

describe("stats curves/calendar/slices", () => {
  it("equity curve: first point zeros", () => {
    const trades = [
      trade({ id: "a", openedAt: "2026-03-01T10:00:00.000Z", closedAt: "2026-03-01T11:00:00.000Z", rMultiple: 2.3, pnlMoney: 230, result: "win" }),
    ];
    const pts = calculateEquityCurve(trades, [acc]);
    expect(pts[0].rMultipleCum).toBe(0);
    expect(pts[0].moneyCum).toBe(0);
    expect(pts[0].percentCum).toBe(0);
    expect(pts[0].dateStr).toBe("2026-03-01");
    expect(pts[0].isoDate).toBe("2026-03-01T10:00:00.000Z");
  });

  it("equity curve: cum after 3 trades (2.3,-1.1,0.7)", () => {
    const trades = [
      trade({ id: "a", openedAt: "2026-03-01T10:00:00.000Z", closedAt: "2026-03-01T11:00:00.000Z", rMultiple: 2.3, pnlMoney: 230, result: "win" }),
      trade({ id: "b", openedAt: "2026-03-02T10:00:00.000Z", closedAt: "2026-03-02T11:00:00.000Z", rMultiple: -1.1, pnlMoney: -110, result: "loss" }),
      trade({ id: "c", openedAt: "2026-03-03T10:00:00.000Z", closedAt: "2026-03-03T11:00:00.000Z", rMultiple: 0.7, pnlMoney: 70, result: "win" }),
    ];
    const pts = calculateEquityCurve(trades, [acc]);
    // after trade1: 2.3 R, 230 money
    expect(pts[1].index).toBe(1);
    expect(pts[1].isoDate).toBe("2026-03-01T11:00:00.000Z");
    expect(pts[1].rMultipleCum).toBe(2.3);
    expect(pts[1].moneyCum).toBe(230);
    // after trade2: 2.3-1.1=1.2 R, 230-110=120 money
    expect(pts[2].rMultipleCum).toBe(1.2);
    expect(pts[2].moneyCum).toBe(120);
    // after trade3: 1.2+0.7=1.9 R, 120+70=190 money
    expect(pts[3].rMultipleCum).toBe(1.9);
    expect(pts[3].moneyCum).toBe(190);
  });

  it("equity curve: no startBalance -> percentCum stays 0", () => {
    const noBal: Account = { ...acc, startBalance: 0 };
    const trades = [trade({ id: "a", rMultiple: 1, pnlMoney: 100, result: "win" })];
    const pts = calculateEquityCurve(trades, [noBal]);
    expect(pts[1].percentCum).toBe(0);
  });

  it("equity curve: two currencies -> moneyCum null", () => {
    const acc2: Account = { ...acc, id: "acc2", currency: "EUR" };
    const trades = [
      trade({ id: "a", accountId: "acc_usd", rMultiple: 1, pnlMoney: 100, result: "win" }),
      trade({ id: "b", accountId: "acc2", rMultiple: 1, pnlMoney: 50, result: "win" }),
    ];
    const pts = calculateEquityCurve(trades, [acc, acc2]);
    expect(pts[1].moneyCum).toBeNull();
  });

  it("equity curve: open trades excluded", () => {
    const trades = [
      trade({ id: "a", status: "open", rMultiple: 5, pnlMoney: 500, result: "win" }),
    ];
    const pts = calculateEquityCurve(trades, [acc]);
    expect(pts).toEqual([]);
  });

  it("calendar: day stats sum/count/wins/losses", () => {
    const trades = [
      trade({ id: "a", openedAt: "2026-03-15T10:00:00.000Z", closedAt: "2026-03-15T11:00:00.000Z", rMultiple: 2, pnlMoney: 200, result: "win" }),
      trade({ id: "b", openedAt: "2026-03-15T12:00:00.000Z", closedAt: "2026-03-15T13:00:00.000Z", rMultiple: -0.5, pnlMoney: -50, result: "loss" }),
    ];
    const m = calculateCalendarMonth(2026, 2, trades, [acc], { timeZone: "UTC" });
    const d = m.days.find((x) => x.dayNumber === 15)!;
    expect(d.tradesCount).toBe(2);
    expect(d.totalR).toBe(1.5);
    expect(d.totalMoney).toBe(150);
  });

  it("calendar: best/worst day", () => {
    const trades = [
      trade({ id: "a", openedAt: "2026-03-10T10:00:00.000Z", closedAt: "2026-03-10T11:00:00.000Z", rMultiple: 3, pnlMoney: 300, result: "win" }),
      trade({ id: "b", openedAt: "2026-03-11T10:00:00.000Z", closedAt: "2026-03-11T11:00:00.000Z", rMultiple: -2, pnlMoney: -200, result: "loss" }),
    ];
    const m = calculateCalendarMonth(2026, 2, trades, [acc], { timeZone: "UTC" });
    expect(m.bestDayStr).toBe("2026-03-10");
    expect(m.bestDayR).toBe(3);
    expect(m.worstDayStr).toBe("2026-03-11");
    expect(m.worstDayR).toBe(-2);
  });

  it("calendar: empty day has none status", () => {
    const m = calculateCalendarMonth(2026, 2, [], [acc], { timeZone: "UTC" });
    const d = m.days.find((x) => x.dayNumber === 1)!;
    expect(d.tradesCount).toBe(0);
    expect(d.status).toBe("none");
  });

  it("calendar: week sums", () => {
    const trades = [
      trade({ id: "a", openedAt: "2026-03-01T10:00:00.000Z", closedAt: "2026-03-01T11:00:00.000Z", rMultiple: 1, pnlMoney: 100, result: "win" }),
    ];
    const m = calculateCalendarMonth(2026, 2, trades, [acc], { timeZone: "UTC" });
    const totalWeekTrades = m.weeks.reduce((s, w) => s + w.tradesCount, 0);
    expect(totalWeekTrades).toBe(1);
    expect(m.weeks[0].weekNumber).toBe(1);
    expect(m.weeks[0].totalMoney).toBe(100);
    expect(m.weeks[0].totalR).toBe(1);
  });

  it("calendar: midnight UTC trade shifts day in Asia/Tbilisi", () => {
    // 2026-03-01T22:00:00Z -> Tbilisi next day 02:00
    const trades = [
      trade({ id: "a", openedAt: "2026-03-01T22:00:00.000Z", closedAt: "2026-03-01T22:30:00.000Z", rMultiple: 1, pnlMoney: 100, result: "win" }),
    ];
    const utc = calculateCalendarMonth(2026, 2, trades, [acc], { timeZone: "UTC" });
    const tb = calculateCalendarMonth(2026, 2, trades, [acc], { timeZone: "Asia/Tbilisi" });
    const utcDay = utc.days.find((d) => d.tradesCount > 0)?.dayNumber;
    const tbDay = tb.days.find((d) => d.tradesCount > 0)?.dayNumber;
    expect(utcDay).not.toBe(tbDay);
  });

  it("report slice: loss-only group profitFactor 0", () => {
    const trades = [trade({ id: "a", rMultiple: -1, pnlMoney: -50, result: "loss" })];
    const rows = calculateReportSlice("instrument", trades, [acc]);
    expect(rows[0].profitFactor).toBe(0);
  });

  it("report slice: instrument", () => {
    const trades = [
      trade({ id: "a", instrument: "EURUSD", rMultiple: 2, pnlMoney: 200, result: "win" }),
      trade({ id: "b", instrument: "EURUSD", rMultiple: -1, pnlMoney: -100, result: "loss" }),
    ];
    const rows = calculateReportSlice("instrument", trades, [acc]);
    const r = rows[0];
    expect(r.key).toBe("EURUSD");
    expect(r.tradesCount).toBe(2);
    expect(r.winRate).toBe(0.5);
    expect(r.avgR).toBe(0.5);
    expect(r.totalR).toBe(1);
    expect(r.totalMoney).toBe(100);
    expect(r.profitFactor).toBe(2);
  });

  it("report slice: mistake two mistakes -> two groups", () => {
    const trades = [
      trade({ id: "a", mistakes: ["fomo", "early_entry"], rMultiple: -1, pnlMoney: -100, result: "loss" }),
    ];
    const rows = calculateReportSlice("mistake", trades, [acc]);
    expect(rows.length).toBe(2);
  });

  it("report slice: executionRating 4 -> 4★", () => {
    const trades = [trade({ id: "a", executionRating: 4, rMultiple: 1, pnlMoney: 100, result: "win" })];
    const rows = calculateReportSlice("executionRating", trades, [acc]);
    expect(rows[0].key).toBe("4★");
  });

  it("report slice: strategy key", () => {
    const trades = [trade({ id: "a", strategyId: "s1", rMultiple: 1, pnlMoney: 100, result: "win" })];
    const rows = calculateReportSlice("strategy", trades, [acc]);
    expect(rows[0].key).toBe("s1");
  });

  it("report slice: session key", () => {
    const trades = [
      trade({ id: "a", session: "london", rMultiple: 2, pnlMoney: 200, result: "win" }),
      trade({ id: "b", session: "london", rMultiple: -1, pnlMoney: -100, result: "loss" }),
    ];
    const rows = calculateReportSlice("session", trades, [acc]);
    const r = rows[0];
    expect(r.key).toBe("london");
    expect(r.tradesCount).toBe(2);
    expect(r.winRate).toBe(0.5);
    expect(r.avgR).toBe(0.5);
    expect(r.totalR).toBe(1);
    expect(r.totalMoney).toBe(100);
    expect(r.profitFactor).toBe(2);
  });

  it("report slice: account key is account name", () => {
    const trades = [trade({ id: "a", accountId: "acc_usd", rMultiple: 1, pnlMoney: 100, result: "win" })];
    const rows = calculateReportSlice("account", trades, [acc]);
    const r = rows[0];
    expect(r.key).toBe("Main USD Account");
    expect(r.tradesCount).toBe(1);
    expect(r.winRate).toBe(1);
    expect(r.avgR).toBe(1);
    expect(r.totalR).toBe(1);
    expect(r.totalMoney).toBe(100);
    expect(r.profitFactor).toBeNull();
  });

  it("report slice: processScore good -> good_ps, bad -> bad_ps, medium -> medium_ps", () => {
    const trades = [
      trade({ id: "a", processScore: 90, rMultiple: 1, pnlMoney: 100, result: "win" }),
      trade({ id: "b", processScore: 10, rMultiple: -1, pnlMoney: -50, result: "loss" }),
      trade({ id: "c", processScore: 50, rMultiple: 0, pnlMoney: 0, result: "breakeven" }),
    ];
    const rows = calculateReportSlice("executionRating", trades, [acc]);
    const keys = rows.map((r) => r.key).sort();
    expect(keys).toContain("good_ps");
    expect(keys).toContain("bad_ps");
    expect(keys).toContain("medium_ps");
  });

  it("report slice: hasLowData respects minSampleSize", () => {
    const trades = [trade({ id: "a", rMultiple: 1, pnlMoney: 100, result: "win" })];
    const rows = calculateReportSlice("instrument", trades, [acc], { minSampleSize: 5 });
    expect(rows[0].hasLowData).toBe(true);
  });

  it("equity curve ordered by closedAt", () => {
    const trades = [
      trade({ id: "A", openedAt: "2026-12-01T10:00:00.000Z", closedAt: "2026-12-04T10:00:00.000Z", rMultiple: -2, pnlMoney: -200, result: "loss" }),
      trade({ id: "B", openedAt: "2026-12-02T10:00:00.000Z", closedAt: "2026-12-02T10:00:00.000Z", rMultiple: 4, pnlMoney: 400, result: "win" }),
      trade({ id: "C", openedAt: "2026-12-03T10:00:00.000Z", closedAt: "2026-12-03T10:00:00.000Z", rMultiple: -1, pnlMoney: -100, result: "loss" }),
    ];
    const pts = calculateEquityCurve(trades, [acc]);
    const rVals = pts.map((p) => p.rMultipleCum);
    expect(rVals).toEqual([0, 4, 3, 1]);
    const a = calculateJournalAnalytics(trades, [acc]);
    expect(a.maxDrawdownR).toBe(3);
    expect(a.maxDrawdownMoney).toBe(300);
  });

  it("tradesPerDay unchanged (by open time)", () => {
    const trades = [
      trade({ id: "A", openedAt: "2026-12-01T10:00:00.000Z", closedAt: "2026-12-04T10:00:00.000Z", rMultiple: -2, pnlMoney: -200, result: "loss" }),
      trade({ id: "B", openedAt: "2026-12-02T10:00:00.000Z", closedAt: "2026-12-02T10:00:00.000Z", rMultiple: 4, pnlMoney: 400, result: "win" }),
      trade({ id: "C", openedAt: "2026-12-03T10:00:00.000Z", closedAt: "2026-12-03T10:00:00.000Z", rMultiple: -1, pnlMoney: -100, result: "loss" }),
    ];
    const a = calculateJournalAnalytics(trades, [acc]);
    // tradesPerDay unchanged: open-sorted list, last close Dec3 => 3/2=1.5
    expect(a.tradesPerDay).toBe(1.5);
  });

  it("equal close time: earlier open first", () => {
    const trades = [
      trade({ id: "late", openedAt: "2026-12-02T10:00:00.000Z", closedAt: "2026-12-03T10:00:00.000Z", rMultiple: 1, pnlMoney: 100, result: "win" }),
      trade({ id: "early", openedAt: "2026-12-01T10:00:00.000Z", closedAt: "2026-12-03T10:00:00.000Z", rMultiple: 2, pnlMoney: 200, result: "win" }),
    ];
    const pts = calculateEquityCurve(trades, [acc]);
    expect(pts[1].tradeId).toBe("early");
    expect(pts[2].tradeId).toBe("late");
  });

  it("report slice dayOfWeek and entryHour respect timeZone", () => {
    const trades = [trade({ id: "a", openedAt: "2026-12-20T22:30:00.000Z", rMultiple: 1, pnlMoney: 100, result: "win" })];
    const tb = calculateReportSlice("dayOfWeek", trades, [acc], { timeZone: "Asia/Tbilisi" });
    const tbH = calculateReportSlice("entryHour", trades, [acc], { timeZone: "Asia/Tbilisi" });
    expect(tb[0].key).toBe("1");
    expect(tbH[0].key).toBe("02:00");

    const ny = calculateReportSlice("dayOfWeek", trades, [acc], { timeZone: "America/New_York" });
    const nyH = calculateReportSlice("entryHour", trades, [acc], { timeZone: "America/New_York" });
    expect(ny[0].key).toBe("0");
    expect(nyH[0].key).toBe("17:00");

    const def = calculateReportSlice("dayOfWeek", trades, [acc]);
    const defH = calculateReportSlice("entryHour", trades, [acc]);
    expect(def[0].key).toBe("0");
    expect(defH[0].key).toBe("22:00");
  });

  it("midnight in tz gives 00:00 and invalid tz falls back to UTC", () => {
    const trades = [trade({ id: "a", openedAt: "2026-12-20T20:00:00.000Z", rMultiple: 1, pnlMoney: 100, result: "win" })]; // Tbilisi midnight
    const tbH = calculateReportSlice("entryHour", trades, [acc], { timeZone: "Asia/Tbilisi" });
    expect(tbH[0].key).toBe("00:00");

    const bad = calculateReportSlice("dayOfWeek", trades, [acc], { timeZone: "Nope/Zone" });
    const utc = calculateReportSlice("dayOfWeek", trades, [acc], { timeZone: "UTC" });
    expect(bad[0].key).toBe(utc[0].key);
    const badH = calculateReportSlice("entryHour", trades, [acc], { timeZone: "Nope/Zone" });
    const utcH = calculateReportSlice("entryHour", trades, [acc], { timeZone: "UTC" });
    expect(badH[0].key).toBe(utcH[0].key);
  });

  it("report slice weekday uses English names (Monday -> 1)", () => {
    const trades = [trade({ id: "a", openedAt: "2026-12-21T10:00:00.000Z", rMultiple: 1, pnlMoney: 100, result: "win" })]; // Monday
    const rows = calculateReportSlice("dayOfWeek", trades, [acc], { timeZone: "UTC" });
    expect(rows[0].key).toBe("1");
  });

  it("closed trade without closedAt falls back to openedAt for ordering", () => {
    const trades = [
      trade({ id: "late", openedAt: "2026-12-02T10:00:00.000Z", rMultiple: 1, pnlMoney: 100, result: "win" }),
      trade({ id: "early", openedAt: "2026-12-01T10:00:00.000Z", rMultiple: 2, pnlMoney: 200, result: "win" }),
    ];
    const pts = calculateEquityCurve(trades, [acc]);
    expect(pts[1].tradeId).toBe("early");
    expect(pts[2].tradeId).toBe("late");
  });

  it("tradesPerDay uses open-time sort even if input unsorted", () => {
    const trades = [
      trade({ id: "C", openedAt: "2026-12-03T10:00:00.000Z", closedAt: "2026-12-03T10:00:00.000Z", rMultiple: -1, pnlMoney: -100, result: "loss" }),
      trade({ id: "A", openedAt: "2026-12-01T10:00:00.000Z", closedAt: "2026-12-04T10:00:00.000Z", rMultiple: -2, pnlMoney: -200, result: "loss" }),
      trade({ id: "B", openedAt: "2026-12-02T10:00:00.000Z", closedAt: "2026-12-02T10:00:00.000Z", rMultiple: 4, pnlMoney: 400, result: "win" }),
    ];
    const a = calculateJournalAnalytics(trades, [acc]);
    expect(a.tradesPerDay).toBe(1.5);
  });

  it("report slice: a broken date gives its own group and does not throw", () => {
    const trades = [trade({ id: "a", openedAt: "garbage", createdAt: "garbage", rMultiple: 1, pnlMoney: 100, result: "win" })];
    const day = calculateReportSlice("dayOfWeek", trades, [acc]);
    expect(day).toHaveLength(1);
    expect(day[0].key).toBe("NaN");
    const hour = calculateReportSlice("entryHour", trades, [acc]);
    expect(hour).toHaveLength(1);
    expect(hour[0].key).toBe("NaN:00");
  });
});
