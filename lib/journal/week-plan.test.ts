import { describe, expect, it } from "vitest";
import type { WeekPlan } from "./types";
import { WEEK_PLAN_LIMITS, normalizeWeekInstrument, validWeekStart, weekDays, weekPlanValidation } from "./week-plan";
import { isPlanRecord, planValidation } from "./plan-validation";
import { mergePlan, PlanConflict } from "./plan-persistence";
import { additionsForRestore, parsePlanBackup, planBackup } from "./plan-backup";
import { jsonbTextLength } from "./cloud/records";
import { JOURNAL_CLOUD_MAX_RECORD_BYTES } from "./cloud/config";

const at = "2026-12-08T18:00:00.000Z";
const legacy: WeekPlan = { weekStartDate: "2026-12-07", goals: ["One", "Two", "Three"], focus: "Focus", summary: "Done", createdAt: at, updatedAt: at };
const full: WeekPlan = {
  ...legacy,
  goals: ["One", "Two", "Three", "Four"],
  priorities: ["Patience"],
  instruments: ["EURUSD", "XAUUSD"],
  events: [{ id: "e1", date: "2026-12-09", time: "16:30", text: "CPI" }, { id: "e2", date: "2026-12-13", text: "Weekly close" }],
  limits: { maxLoss: { type: "percent", value: 3 }, maxTrades: 12, maxTradingDays: 4, note: "Pause after two losing days" },
  tasks: [{ id: "k1", text: "Update watchlist", done: true }],
  review: { whatWorked: "Waiting", mistakes: "Early entry", improve: "Smaller size" },
};

describe("week days", () => {
  it("covers the seven calendar days across a DST change and the year end", () => {
    expect(weekDays("2026-03-23")).toEqual(["2026-03-23", "2026-03-24", "2026-03-25", "2026-03-26", "2026-03-27", "2026-03-28", "2026-03-29"]);
    expect(weekDays("2026-10-19").at(-1)).toBe("2026-10-25");
    expect(weekDays("2026-12-28")).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03"]);
  });

  it("normalizes instruments like trades: upper case without spaces, bounded length", () => {
    expect(normalizeWeekInstrument(" eur usd ")).toBe("EURUSD");
    expect(normalizeWeekInstrument("x".repeat(40))).toHaveLength(WEEK_PLAN_LIMITS.instrument);
  });
});

describe("week validation", () => {
  it("accepts weeks saved before PLAN2-W and complete PLAN2-W weeks", () => {
    expect(planValidation(legacy)).toEqual([]);
    expect(planValidation(full)).toEqual([]);
    expect(isPlanRecord(full, "week")).toBe(true);
  });

  it("marks a wrong shape as weekSections", () => {
    expect(weekPlanValidation({ ...full, events: [{ id: "x", date: "2026-12-14", text: "next week" }] })).toContain("weekSections");
    expect(weekPlanValidation({ ...full, events: [{ id: "x", date: "2026-12-09", time: "25:00", text: "bad time" }] })).toContain("weekSections");
    expect(weekPlanValidation({ ...full, tasks: [{ id: "k", text: "t" } as never] })).toContain("weekSections");
    expect(weekPlanValidation({ ...full, instruments: [1 as never] })).toContain("weekSections");
  });

  it("rejects a damaged week start without throwing: malformed string, impossible date, not a Monday", () => {
    for (const weekStartDate of ["not-a-date", "2026-1-07", "2026-02-30", "2026-13-01", "2026-12-09", "", 20261207 as never, null as never]) {
      const damaged = { ...full, weekStartDate };
      expect(validWeekStart(weekStartDate)).toBe(false);
      expect(weekDays(weekStartDate)).toEqual([]);
      expect(() => planValidation(damaged)).not.toThrow();
      expect(planValidation(damaged)).toContain("weekStartDate");
      // Its events cannot be placed in a week, so the record is reported as unreadable instead of being edited.
      expect(weekPlanValidation(damaged)).toContain("weekSections");
      expect(weekPlanValidation({ ...damaged, events: undefined })).toEqual([]);
      expect(isPlanRecord(damaged, "week")).toBe(false);
    }
    expect(validWeekStart("2026-12-07")).toBe(true);
  });

  it("refuses a backup with a damaged week start as invalid, not with an exception from date arithmetic", () => {
    const file = JSON.parse(JSON.stringify(planBackup({ plans: [], weekPlans: [{ ...full, weekStartDate: "2026-02-30" }] }, new Date(at))));
    expect(() => parsePlanBackup(file)).toThrow("Invalid record");
  });

  it("treats a malformed loss unit or value as an unreadable section, without converting it to a string", () => {
    const hostile = { toString: null } as never; // String(hostile) would throw a TypeError
    const units: unknown[] = [["percent"], ["r"], hostile, null, 5, true, "usd", "PERCENT", ""];
    for (const type of units) {
      const damaged = { ...full, limits: { maxLoss: { type, value: 150 } } } as unknown as WeekPlan;
      expect(() => planValidation(damaged)).not.toThrow();
      expect(weekPlanValidation(damaged)).toEqual(["weekSections"]);
      expect(isPlanRecord(damaged, "week")).toBe(false);
    }
    for (const maxLoss of [{ value: 3 }, {}, null, "3", 3, [], { type: "r" }, { type: "r", value: "3" }, { type: "percent", value: hostile }]) {
      expect(weekPlanValidation({ ...full, limits: { maxLoss } } as unknown as WeekPlan)).toEqual(["weekSections"]);
    }
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(weekPlanValidation({ ...full, limits: { maxLoss: { type: "percent", value } } })).toEqual(["weekSections"]);
    }
    // Numbers that the editor renders into inputs must be numbers too (an object here would break React's value).
    for (const limits of [{ maxTrades: hostile }, { maxTrades: "5" }, { maxTradingDays: [3] }, { maxTradingDays: Number.NaN }]) {
      expect(() => planValidation({ ...full, limits } as unknown as WeekPlan)).not.toThrow();
      expect(weekPlanValidation({ ...full, limits } as unknown as WeekPlan)).toEqual(["weekSections"]);
    }
  });

  it("keeps valid R and % limits valid and only range errors editable", () => {
    expect(weekPlanValidation({ ...full, limits: { maxLoss: { type: "r", value: 2.5 } } })).toEqual([]);
    expect(weekPlanValidation({ ...full, limits: { maxLoss: { type: "r", value: 150 } } })).toEqual([]); // R has no upper bound
    expect(weekPlanValidation({ ...full, limits: { maxLoss: { type: "percent", value: 100 } } })).toEqual([]);
    expect(weekPlanValidation({ ...full, limits: { maxLoss: { type: "percent", value: 0 } } })).toEqual([]);
    expect(weekPlanValidation({ ...full, limits: { maxLoss: { type: "percent", value: 100.01 } } })).toEqual(["weekLimits"]);
    expect(weekPlanValidation({ ...full, limits: { maxLoss: { type: "r", value: -1 } } })).toEqual(["weekLimits"]);
    expect(weekPlanValidation({ ...full, limits: { maxTrades: 1.5 } })).toEqual(["weekLimits"]);
  });

  it("refuses a backup whose week has a malformed loss unit", () => {
    for (const type of [["percent"], { toString: null }, null, 7]) {
      const file = JSON.parse(JSON.stringify(planBackup({ plans: [], weekPlans: [{ ...full, limits: { maxLoss: { type, value: 150 } } } as unknown as WeekPlan] }, new Date(at))));
      expect(() => parsePlanBackup(file)).toThrow("Invalid record");
    }
  });

  it("keeps week arithmetic and the start check consistent for years 0000-0099 and at the upper bound", () => {
    expect(validWeekStart("0099-01-05")).toBe(true);
    expect(weekDays("0099-01-05")).toEqual(["0099-01-05", "0099-01-06", "0099-01-07", "0099-01-08", "0099-01-09", "0099-01-10", "0099-01-11"]);
    expect(weekDays("0099-12-28").slice(3)).toEqual(["0099-12-31", "0100-01-01", "0100-01-02", "0100-01-03"]);
    // Every valid start in early, leap, century and last years gives seven distinct keys starting at that start.
    for (const year of [0, 4, 99, 100, 120, 400, 2000, 2024, 9999]) {
      for (let month = 1; month <= 12; month++) for (let d = 1; d <= 31; d++) {
        const key = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
        if (!validWeekStart(key)) continue;
        const days = weekDays(key);
        expect(days[0]).toBe(key);
        expect(days).toHaveLength(7);
        expect(new Set(days).size).toBe(7);
        for (const k of days) expect(k).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
    }
    // The whole week must be a 4-digit-year date: a week ending after 9999-12-31 is not a valid start.
    expect(validWeekStart("9999-12-20")).toBe(true);
    expect(weekDays("9999-12-20").at(-1)).toBe("9999-12-26");
    expect(validWeekStart("9999-12-27")).toBe(false);
    expect(weekDays("9999-12-27")).toEqual([]);
  });

  it("marks an out-of-range limit as weekLimits, keeping the record editable", () => {
    expect(weekPlanValidation({ ...full, limits: { maxLoss: { type: "percent", value: 120 } } })).toEqual(["weekLimits"]);
    expect(weekPlanValidation({ ...full, limits: { maxTradingDays: 8 } })).toEqual(["weekLimits"]);
    expect(weekPlanValidation({ ...full, limits: { maxTrades: -1 } })).toEqual(["weekLimits"]);
    expect(weekPlanValidation({ ...full, limits: { maxTrades: 0, maxTradingDays: 0 } })).toEqual([]);
  });
});

describe("week merge between tabs", () => {
  it("merges edits of different sections and keeps unknown fields", () => {
    const base = { ...full, futureField: { kept: true } } as WeekPlan;
    const mine = { ...base, tasks: [...full.tasks!, { id: "k2", text: "New", done: false }] };
    const current = { ...base, review: { ...full.review, improve: "Even smaller size" } };
    const merged = mergePlan(base, mine, current);
    expect(merged.tasks).toHaveLength(2);
    expect(merged.review?.improve).toBe("Even smaller size");
    expect((merged as unknown as { futureField: unknown }).futureField).toEqual({ kept: true });
  });

  it("reports a conflict when both tabs change the same list", () => {
    const mine = { ...full, tasks: [{ id: "k1", text: "Update watchlist", done: false }] };
    const current = { ...full, tasks: [...full.tasks!, { id: "k3", text: "Other", done: false }] };
    expect(() => mergePlan(full, mine, current)).toThrow(PlanConflict);
  });

  it("merges independent limit fields and conflicts on the same one", () => {
    const merged = mergePlan(full, { ...full, limits: { ...full.limits, maxTrades: 10 } }, { ...full, limits: { ...full.limits, note: "Other note" } });
    expect(merged.limits).toMatchObject({ maxTrades: 10, note: "Other note" });
    expect(() => mergePlan(full, { ...full, limits: { ...full.limits, maxTrades: 10 } }, { ...full, limits: { ...full.limits, maxTrades: 8 } })).toThrow(PlanConflict);
  });
});

describe("week backup and size", () => {
  it("round-trips new and unknown fields through the plan backup and restores additively", () => {
    const withUnknown = { ...full, futureField: { kept: true } } as WeekPlan;
    const previous = { ...legacy, weekStartDate: "2026-11-30" };
    const backup = parsePlanBackup(JSON.parse(JSON.stringify(planBackup({ plans: [], weekPlans: [withUnknown, previous] }, new Date(at)))));
    expect(backup.weekPlans[0]).toEqual(withUnknown);
    expect(backup.weekPlans[1]).toEqual(previous);
    // Additive restore: an existing week is never replaced, a missing one is added with every field.
    expect(additionsForRestore({ plans: [], weekPlans: [legacy] }, backup).weekPlans).toEqual([previous]);
    expect(additionsForRestore({ plans: [], weekPlans: [] }, backup).weekPlans).toEqual([withUnknown, previous]);
  });

  it("keeps the worst case at all limits far below the cloud record limit", () => {
    const s = (n: number) => "😀".repeat(n);
    const uuid = "0f8fad5b-d9cb-469f-a165-70867728950e";
    const worst: WeekPlan = {
      planRevision: uuid, weekStartDate: "2026-12-07", createdAt: at, updatedAt: at,
      goals: Array(WEEK_PLAN_LIMITS.goals).fill(s(WEEK_PLAN_LIMITS.rowText)),
      focus: s(WEEK_PLAN_LIMITS.focus), summary: s(WEEK_PLAN_LIMITS.summary),
      priorities: Array(WEEK_PLAN_LIMITS.priorities).fill(s(WEEK_PLAN_LIMITS.rowText)),
      instruments: Array(WEEK_PLAN_LIMITS.instruments).fill(s(WEEK_PLAN_LIMITS.instrument)),
      events: Array.from({ length: WEEK_PLAN_LIMITS.events }, () => ({ id: uuid, date: "2026-12-13", time: "23:59", text: s(WEEK_PLAN_LIMITS.eventText) })),
      limits: { maxLoss: { type: "percent", value: 99.99 }, maxTrades: 9999, maxTradingDays: 7, note: s(WEEK_PLAN_LIMITS.limitNote) },
      tasks: Array.from({ length: WEEK_PLAN_LIMITS.tasks }, () => ({ id: uuid, text: s(WEEK_PLAN_LIMITS.rowText), done: true })),
      review: { whatWorked: s(WEEK_PLAN_LIMITS.reviewText), mistakes: s(WEEK_PLAN_LIMITS.reviewText), improve: s(WEEK_PLAN_LIMITS.reviewText) },
    };
    expect(planValidation(worst)).toEqual([]);
    expect(jsonbTextLength(worst)).toBeLessThan(JOURNAL_CLOUD_MAX_RECORD_BYTES * 0.25);
  });
});
