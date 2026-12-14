import { describe, expect, it } from "vitest";
import type { TradingPlan, WeekPlan } from "./types";
import { dayLimitProblems, isPlanRecord, planShapeBroken, planValidation } from "./plan-validation";
import { validWeekStart, weekLimitProblems } from "./week-plan";
import { validPlanDate } from "./plan-validation";
import { weekPlanFacts } from "./plan-facts";
import { parsePlanBackup, planBackup } from "./plan-backup";
import { migrateJournalData } from "./repository";

const at = "2026-12-01T08:00:00Z";
const valid: TradingPlan = {
  date: "2026-12-01",
  bias: [{ instrument: "EURUSD", direction: "bullish", note: "Above the open" }, { instrument: "XAUUSD" }],
  levels: [{ instrument: "EURUSD", price: 1.085, label: "Weekly high" }, {}],
  events: [{ time: "14:30", text: "CPI" }, {}],
  limits: { maxRiskPerTrade: { type: "percent", value: 1 }, maxDailyLoss: { type: "r", value: 3 }, maxTrades: 0 },
  checklist: [{ key: "bias_defined", done: true }, { id: "c1", text: "Custom", done: false }],
  note: "Plan note",
  review: { rating: 4, followedPlan: "partly", emotions: ["calm"], whatWorked: "Patience", whatToImprove: "Entries", followedPlanConfirmedAt: at },
  createdAt: at, updatedAt: at,
};
const hostile = { toString: null } as never; // String(hostile) throws a TypeError
const day = (edit: Record<string, unknown>) => ({ ...valid, ...edit }) as unknown as TradingPlan;
const codes = (edit: Record<string, unknown>) => {
  let result: string[] = [];
  expect(() => { result = planValidation(day(edit)); }).not.toThrow();
  return result;
};

describe("daily plan validation: strict types, no coercion", () => {
  it("accepts existing valid records unchanged", () => {
    expect(planValidation(valid)).toEqual([]);
    expect(planValidation({ date: "2026-12-01", bias: [], levels: [], events: [], checklist: [], createdAt: at, updatedAt: at })).toEqual([]);
    expect(planValidation({ ...valid, limits: {} })).toEqual([]);
    expect(planValidation({ ...valid, limits: { maxRiskPerTrade: { type: "percent", value: 100 } } })).toEqual([]);
    expect(planValidation({ ...valid, review: { rating: 0, followedPlan: "yes", emotions: [] } })).toEqual([]);
  });

  it("refuses a direction that is not exactly one of the three values, without String()", () => {
    for (const direction of [["bullish"], hostile, null, 1, true, "BULLISH", ""]) {
      expect(codes({ bias: [{ instrument: "EURUSD", direction }] })).toContain("bias");
    }
    expect(codes({ bias: [{ instrument: "EURUSD", note: hostile }] })).toContain("bias");
    expect(codes({ bias: [{ instrument: ["EURUSD"] }] })).toContain("bias");
  });

  it("treats a malformed limits shape as unreadable (limits), never as a range warning", () => {
    for (const limits of [0, "", false, null, [], "x", 5]) expect(codes({ limits })).toEqual(["limits"]);
    for (const cap of [0, false, "", null, [], { value: 1 }, { type: "r" }, { type: ["percent"], value: 150 }, { type: hostile, value: 1 },
      { type: "usd", value: 1 }, { type: "r", value: "1" }, { type: "r", value: Number.NaN }, { type: "percent", value: Number.POSITIVE_INFINITY }, { type: "r", value: hostile }]) {
      expect(codes({ limits: { maxRiskPerTrade: cap } })).toEqual(["limits"]);
      expect(codes({ limits: { maxDailyLoss: cap } })).toEqual(["limits"]);
    }
    for (const maxTrades of [null, "5", Number.NaN, Number.NEGATIVE_INFINITY, hostile, [3], true]) expect(codes({ limits: { maxTrades } })).toEqual(["limits"]);
  });

  it("keeps a well-formed limit out of range as a per-field, editable error", () => {
    expect(codes({ limits: { maxRiskPerTrade: { type: "percent", value: 101 } } })).toEqual(["maxRiskPerTrade"]);
    expect(codes({ limits: { maxDailyLoss: { type: "r", value: -1 } } })).toEqual(["maxDailyLoss"]);
    expect(codes({ limits: { maxTrades: 1.5 } })).toEqual(["maxTrades"]);
    expect(codes({ limits: { maxTrades: -1 } })).toEqual(["maxTrades"]);
    expect(codes({ limits: { maxDailyLoss: { type: "r", value: 150 } } })).toEqual([]); // R has no upper bound
  });

  it("checks every rendered optional text and nested row", () => {
    expect(codes({ levels: [{ label: hostile }] })).toContain("levels");
    expect(codes({ levels: [{ instrument: 5 }] })).toContain("levels");
    expect(codes({ levels: [{ price: Number.NaN }] })).toContain("levels");
    expect(codes({ levels: [null] })).toContain("levels");
    expect(codes({ events: [{ text: hostile }] })).toContain("events");
    expect(codes({ events: ["x"] })).toContain("events");
    expect(codes({ checklist: [{ done: true, id: 5 }] })).toContain("checklist");
    expect(codes({ checklist: [{ done: "yes" }] })).toContain("checklist");
    expect(codes({ note: hostile })).toContain("structure");
    expect(codes({ note: 5 })).toContain("structure");
    expect(codes({ bias: {} })).toContain("structure");
  });

  it("checks the review strictly, including falsy and partial values", () => {
    for (const review of [false, 0, "", null, [], { rating: 4, followedPlan: ["yes"], emotions: [] }, { rating: 4, followedPlan: "yes", emotions: [1] },
      { rating: Number.NaN, followedPlan: "yes", emotions: [] }, { rating: 6, followedPlan: "yes", emotions: [] },
      { rating: 3, followedPlan: "yes", emotions: [], whatWorked: hostile }, { rating: 3, followedPlan: "yes", emotions: [], followedPlanConfirmedAt: 5 }]) {
      expect(codes({ review })).toContain("review");
    }
  });

  it("refuses such records everywhere: record guard and backup restore", () => {
    for (const edit of [{ limits: { maxRiskPerTrade: { type: ["percent"], value: 150 } } }, { bias: [{ instrument: "EURUSD", direction: ["bullish"] }] }, { review: false }]) {
      expect(isPlanRecord(day(edit), "day")).toBe(false);
      const file = JSON.parse(JSON.stringify(planBackup({ ...migrateJournalData({}), plans: [day(edit)] })));
      expect(() => parsePlanBackup(file)).toThrow();
    }
    const hostileFile = JSON.parse(JSON.stringify(planBackup({ ...migrateJournalData({}), plans: [valid] })).replace('"type":"percent"', '"type":{"toString":null}'));
    expect(() => parsePlanBackup(hostileFile)).toThrow("Invalid record");
  });
});

// PLAN-SAFETY FIX-01: every review field the screens render or count is checked by the same contract as DayReview.
describe("daily review contract: lesson and completion time", () => {
  const review = (edit: Record<string, unknown>) => ({ rating: 3, followedPlan: "yes", emotions: [], ...edit });

  it("accepts correct old and new reviews, with or without the optional fields", () => {
    for (const edit of [{}, { lesson: "" }, { lesson: "Wait for the retest" }, { lesson: undefined, completedAt: undefined },
      { completedAt: "2026-11-29T09:00:00Z" }, { completedAt: "2026-12-01T20:00:00.000Z" }, { completedAt: "2026-12-01T20:00+04:00" },
      { completedAt: "2026-12-01T20:00:00.123456Z" }, { followedPlanConfirmedAt: "2026-12-01T19:00:00.000Z" }]) {
      expect(codes({ review: review(edit) })).toEqual([]);
    }
    expect(codes({ review: undefined })).toEqual([]);
  });

  it("refuses a lesson that is not text", () => {
    for (const lesson of [hostile, {}, [], 5, true, null]) expect(codes({ review: review({ lesson }) })).toEqual(["review"]);
  });

  it("refuses a completion or answer time that is not an ISO instant of a real day", () => {
    for (const value of [hostile, {}, [], 5, true, null, "", "garbage", "2026-12-01", "2026-12-01 20:00:00Z", "2026-12-01T20:00:00",
      "2026-02-31T10:00:00Z", "2026-12-01T24:00:00Z", "2026-12-01T20:60:00Z", "2026-12-01T20:00:00+0400", "+012026-12-01T20:00:00Z"]) {
      expect(codes({ review: review({ completedAt: value }) })).toEqual(["review"]);
      expect(codes({ review: review({ followedPlanConfirmedAt: value }) })).toEqual(["review"]);
    }
  });

  it("is a shape error: the record opens protected and is refused by the guard, the backup and the restore", () => {
    for (const edit of [{ lesson: hostile }, { completedAt: {} }, { completedAt: "garbage" }]) {
      const broken = day({ review: review(edit) });
      expect(planShapeBroken(broken)).toBe(true);
      expect(isPlanRecord(broken, "day")).toBe(false);
      const file = JSON.parse(JSON.stringify(planBackup({ ...migrateJournalData({}), plans: [broken] })));
      expect(() => parsePlanBackup(file)).toThrow("Invalid record");
    }
    // a lesson with a broken toString as it arrives in a JSON backup file
    const hostileFile = JSON.parse(JSON.stringify(planBackup({ ...migrateJournalData({}), plans: [day({ review: review({ lesson: "x" }) })] })).replace('"lesson":"x"', '"lesson":{"toString":null}'));
    expect(() => parsePlanBackup(hostileFile)).toThrow("Invalid record");
    expect(planShapeBroken(valid)).toBe(false);
    expect(planShapeBroken(day({ limits: { maxTrades: 1.5 } }))).toBe(false); // a range problem stays editable
  });
});

describe("limit feedback: which field to fix", () => {
  it("names the problem of each daily field", () => {
    expect(dayLimitProblems(valid)).toEqual({});
    expect(dayLimitProblems(day({ limits: { maxRiskPerTrade: { type: "percent", value: 150 }, maxDailyLoss: { type: "r", value: -2 }, maxTrades: 2.5 } })))
      .toEqual({ maxRiskPerTrade: "percentOver100", maxDailyLoss: "negative", maxTrades: "wholeNumber" });
    expect(dayLimitProblems(day({ limits: { maxTrades: -1 } }))).toEqual({ maxTrades: "wholeNumber" });
    // A malformed shape is not a field problem: that record is shown protected instead.
    expect(dayLimitProblems(day({ limits: { maxRiskPerTrade: { type: ["percent"], value: 150 } } }))).toEqual({});
    expect(dayLimitProblems(day({ limits: "x" }))).toEqual({});
  });

  it("names the problem of each weekly field", () => {
    const week = (limits: unknown) => ({ weekStartDate: "2026-11-30", goals: [], limits, createdAt: at, updatedAt: at }) as unknown as WeekPlan;
    expect(weekLimitProblems(week({ maxLoss: { type: "percent", value: 3 }, maxTrades: 10, maxTradingDays: 5 }))).toEqual({});
    expect(weekLimitProblems(week({ maxLoss: { type: "percent", value: 120 }, maxTrades: 1.5, maxTradingDays: 8 })))
      .toEqual({ maxLoss: "percentOver100", maxTrades: "wholeNumber", maxTradingDays: "tradingDays" });
    expect(weekLimitProblems(week({ maxLoss: { type: "r", value: -1 } }))).toEqual({ maxLoss: "negative" });
    expect(weekLimitProblems(week({ maxLoss: { type: ["percent"], value: 150 } }))).toEqual({});
    expect(weekLimitProblems(week(undefined))).toEqual({});
  });
});

// PLAN-SAFETY TASK 02: plan dates follow the existing civil-date contract (lib/date-time-input.ts, used by the date
// picker, the plan date formatter and the plan facts): 0001-01-01 … 9999-12-31. Year 0000 is not a plan date.
describe("plan dates use the civil-date contract of the picker, the formatter and the facts", () => {
  it("day and week plans start at 0001-01-01 and end with the last whole week", () => {
    for (const d of ["0001-01-01", "2026-12-01", "9999-12-31"]) expect(validPlanDate(d)).toBe(true);
    for (const d of ["0000-01-01", "0000-12-31", "2026-02-29", "10000-01-01"]) expect(validPlanDate(d)).toBe(false);
    for (const w of ["0001-01-01", "2026-11-30", "9999-12-20"]) expect(validWeekStart(w)).toBe(true);
    for (const w of ["0000-01-03", "0000-12-25", "9999-12-27", "2026-12-01"]) expect(validWeekStart(w)).toBe(false);
  });

  it("a year-0000 record is refused like any other invalid date, and the facts agree with the validator", () => {
    expect(planValidation(day({ date: "0000-01-01" }))).toContain("date");
    expect(isPlanRecord(day({ date: "0000-01-01" }), "day")).toBe(false);
    const week = (weekStartDate: string) => ({ weekStartDate, goals: [], createdAt: at, updatedAt: at }) as WeekPlan;
    expect(planValidation(week("0000-01-03"))).toContain("weekStartDate");
    const context = { owner: "account:A", accounts: "all", from: "2026-12-01", to: "2026-12-01", timezone: "UTC", asOf: "2026-12-02T03:00:00Z" } as const;
    for (const start of ["0000-01-03", "0001-01-01", "2026-11-30", "9999-12-20", "9999-12-27"])
      expect(weekPlanFacts(week(start), [], [], context).status, start).toBe(validWeekStart(start) ? "ready" : "invalid_context");
  });
});

