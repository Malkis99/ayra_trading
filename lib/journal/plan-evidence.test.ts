import { describe, it, expect } from "vitest";
import {
  planDayFactsV1,
  planPeriodFacts,
  weekPlanFacts,
  PLAN_FACTS_VERSION,
  type FactContext,
} from "./plan-facts";
import type { Trade, TradingPlan } from "./types";
const context: FactContext = {
  owner: "guest",
  accounts: "all",
  from: "2026-12-01",
  to: "2026-12-01",
  timezone: "America/New_York",
  asOf: "2026-12-02T03:00:00Z",
};
const plan: TradingPlan = {
  date: context.from,
  bias: [],
  levels: [],
  events: [],
  checklist: [],
  createdAt: "2026-12-01T08:00:00Z",
  updatedAt: "2026-12-01T09:00:00Z",
  firstSavedAt: "2026-12-01T09:00:00Z",
  planRevision: "revision-one",
};
const trade: Trade = {
  id: "t",
  accountId: "usd",
  instrument: "EURUSD",
  status: "open",
  direction: "long",
  openedAt: "2026-12-02T02:00:00Z",
  createdAt: "2026-12-02T02:00:00Z",
  updatedAt: "2026-12-02T02:00:00Z",
  schemaVersion: 6,
  source: "import",
  verification: "imported",
  result: "win",
  emotions: [],
  mistakes: [],
};
const facts = (p: TradingPlan | null = plan, rows: Trade[] = [trade], ctx = context) =>
  planDayFactsV1(p, rows, ctx);
describe("J3-A evidence contract", () => {
  it("no plan or assessments cannot become an answered Review or successful preparation", () => {
    const f = facts(null);
    expect(f.exists).toMatchObject({ value: false, evidence: "confirmed", reason: "no_plan" });
    for (const field of [
      f.firstSavedAt,
      f.sections,
      f.preparationConfirmed,
      f.checklist,
      f.reviewCompleted,
      f.reviewCompleteness,
      f.selfAssessment,
    ]) {
      expect(field.value).toBeNull();
      expect(field.evidence).toBe("unknown");
      expect(field.sourceIds).toEqual([]);
    }
    expect(f.trades).toMatchObject({ value: 1, evidence: "confirmed", sourceIds: ["trade:t"] });
    expect(f.riskCompliance).toMatchObject({
      value: null,
      evidence: "unknown",
      coverage: { assessed: 0, total: 1, unit: "trades" },
    });
  });
  it("plan-only fields have plan coverage and provenance even without trades", () => {
    const f = facts(plan, []);
    expect(f.firstSavedAt).toMatchObject({
      value: plan.firstSavedAt,
      coverage: { assessed: 1, total: 1, unit: "plans" },
      sourceIds: ["plan:2026-12-01"],
      sourceVersions: { "plan:2026-12-01": `${plan.updatedAt}|revision-one` },
    });
    expect(f.sections).toMatchObject({
      reason: null,
      coverage: { assessed: 3, total: 3, unit: "sections" },
    });
    expect(f.trades).toMatchObject({ value: 0, evidence: "confirmed", sourceIds: [] });
    expect(f.savedBeforeFirstTrade.evidence).toBe("not_applicable");
    expect(f.riskCompliance).toMatchObject({
      evidence: "not_applicable",
      coverage: { assessed: 0, total: 0 },
    });
    expect(f.checklist).toMatchObject({
      value: null,
      evidence: "not_applicable",
      reason: "empty_checklist",
    });
  });
  it("preserves explicit zero, partial rule coverage and empty ratings", () => {
    const f = facts({ ...plan, limits: { maxTrades: 0 } }, [
      { ...trade, processScore: 0, ruleChecks: { failed: "failed", na: "na" } },
    ]);
    expect(f.maxTrades).toMatchObject({ value: 0, coverage: { assessed: 1, total: 1 } });
    expect(f.latestCountComparison.value).toBe("exceeded");
    expect(f.processScore).toMatchObject({
      value: 0,
      evidence: "self_reported",
      coverage: { assessed: 1, total: 1, unit: "trades" },
    });
    expect(f.ruleChecks).toMatchObject({
      value: { passed: 0, assessed: 1 },
      coverage: { assessed: 1, total: 2, unit: "rules" },
      sourceIds: ["trade:t"],
    });
    const empty = facts();
    expect(empty.ruleChecks.value).toBeNull();
    expect(empty.processScore.value).toBeNull();
  });
  it("keeps a saved Review completion separate from self-report and field completeness", () => {
    const p = {
      ...plan,
      review: {
        rating: 0,
        followedPlan: "yes" as const,
        emotions: [""],
        completedAt: context.asOf,
      },
    };
    const f = facts(p);
    expect(f.reviewCompleted).toMatchObject({
      value: true,
      evidence: "confirmed",
      reason: "complete_button_recorded",
    });
    expect(f.reviewCompleteness).toMatchObject({
      evidence: "self_reported",
      coverage: { assessed: 0, total: 6, unit: "review_fields" },
    });
    expect(f.selfAssessment.value).toBeNull();
    const full = facts({
      ...p,
      review: {
        ...p.review,
        rating: 3,
        emotions: ["calm"],
        followedPlanConfirmedAt: context.asOf,
        lesson: "lesson",
      },
    });
    expect(full.reviewCompleteness.coverage.assessed).toBe(4);
    expect(full.selfAssessment.value).toBe("yes");
  });
  it.each([
    "bad",
    "2026-12-01",
    "2026-12-01T12:00:00",
    "2026-02-30T12:00:00Z",
    "2026-12-01T24:00:00Z",
    "2026-12-03T00:00:00Z",
  ])("does not invent event evidence from invalid or future instant %s", (at) => {
    const f = facts({
      ...plan,
      firstSavedAt: at,
      prepConfirmedAt: at,
      review: {
        rating: 1,
        followedPlan: "yes",
        emotions: [],
        completedAt: at,
        followedPlanConfirmedAt: at,
      },
    });
    for (const field of [
      f.firstSavedAt,
      f.preparationConfirmed,
      f.reviewCompleted,
      f.selfAssessment,
    ])
      expect(field).toMatchObject({ value: null, evidence: "unknown" });
    expect(facts(plan, [{ ...trade, openedAt: at }]).trades.value).toBe(0);
  });
  it("does not accept an invalid answer merely because it has a marker", () => {
    const p = {
      ...plan,
      review: {
        rating: 1,
        followedPlan: "invented",
        followedPlanConfirmedAt: context.asOf,
        emotions: [],
      },
    } as unknown as TradingPlan;
    expect(facts(p).selfAssessment.value).toBeNull();
  });
  it("keeps valid checklist observations independent from malformed sections, with partial coverage", () => {
    const p = {
      ...plan,
      bias: null,
      checklist: [{ done: false }, null, { done: true }],
    } as unknown as TradingPlan;
    const f = facts(p);
    expect(f.sections).toMatchObject({
      value: null,
      reason: "malformed_plan_sections",
      coverage: { assessed: 2, total: 3 },
    });
    expect(f.checklist).toMatchObject({
      value: { done: 1, total: 3 },
      evidence: "self_reported",
      reason: "partial_checklist",
      coverage: { assessed: 2, total: 3, unit: "items" },
    });
    expect(
      facts(plan, [{ ...trade, ruleChecks: ["passed", "failed"] } as unknown as Trade]).ruleChecks
        .value
    ).toBeNull();
  });
  it("does not let a different, deleted or future plan supply facts for this day", () => {
    for (const p of [
      { ...plan, date: "2026-11-30" },
      { ...plan, date: "2026-12-03" },
      { ...plan, deletedAt: context.asOf },
    ])
      expect(facts(p).exists.value).toBe(false);
    expect(planPeriodFacts([{ ...plan, date: "2026-02-30" }], [trade], context).plannedDays).toBe(
      0
    );
  });
  it("counts open/imported opens on the profile day, independent of close dates, currencies and money", () => {
    const rows = [
      trade,
      { ...trade, id: "eur", accountId: "eur", pnlMoney: 999, closedAt: "2026-12-03T00:00:00Z" },
      { ...trade, id: "gone", deletedAt: context.asOf },
    ];
    expect(facts(plan, rows).trades.value).toBe(2);
    expect(facts(plan, rows, { ...context, accounts: ["eur"] }).trades).toMatchObject({
      value: 1,
      sourceIds: ["trade:eur"],
    });
    expect(facts(plan, rows, { ...context, timezone: "Asia/Tbilisi" }).trades.value).toBe(0);
  });
  it.each([
    "2026-03-08T06:30:00Z",
    "2026-03-08T07:30:00Z",
    "2026-11-01T05:30:00Z",
    "2026-11-01T06:30:00Z",
  ])("groups DST %s by profile day and keeps offset timestamps equivalent", (at) => {
    const ctx = { ...context, from: at.slice(0, 10), to: at.slice(0, 10), asOf: at };
    expect(facts(null, [{ ...trade, openedAt: at }], ctx).trades.value).toBe(1);
    const offset = at === "2026-11-01T06:30:00Z" ? "2026-11-01T01:30:00-05:00" : at;
    expect(facts(null, [{ ...trade, openedAt: offset }], ctx).trades.value).toBe(1);
  });
  it.each([
    { timezone: "Mars/Base" },
    { asOf: "bad" },
    { from: "2026-02-30" },
    { from: "2027-01-01" },
    { owner: "" },
  ])(
    "invalid context fails closed instead of using the device or an empty successful day: %o",
    (patch) => {
      const ctx = { ...context, ...patch };
      for (const field of Object.values(facts(plan, [trade], ctx)))
        expect(field).toMatchObject({
          value: null,
          evidence: "unknown",
          reason: "invalid_context",
          sourceIds: [],
          coverage: { assessed: 0, total: 0 },
        });
      expect(planPeriodFacts([plan], [trade], ctx)).toMatchObject({
        status: "invalid_context",
        daily: [],
      });
    }
  );
  it("requires a single day for day facts but supports a calendar period through the period selector", () => {
    const ctx = { ...context, from: "2026-11-30" };
    expect(facts(plan, [trade], ctx).trades).toMatchObject({
      value: null,
      evidence: "unknown",
      reason: "invalid_context",
    });
    expect(planPeriodFacts([plan], [trade], ctx)).toMatchObject({
      status: "ready",
      plannedDays: 1,
    });
  });
  it("changing the current plan changes provenance but never proves historical compliance", () => {
    const initial = facts({ ...plan, limits: { maxTrades: 0 } }),
      changed = facts({ ...plan, planRevision: "revision-two", limits: { maxTrades: 3 } });
    expect(initial.latestCountComparison.value).toBe("exceeded");
    expect(changed.latestCountComparison.value).toBe("within");
    expect(initial.maxTrades.sourceVersions).not.toEqual(changed.maxTrades.sourceVersions);
    expect(changed.historicalLimitCompliance).toMatchObject({
      value: null,
      evidence: "unknown",
      reason: "no_pre_entry_plan_version",
      coverage: { assessed: 0, total: 1 },
    });
  });
  it("outputs complete context, bounded typed coverage, and never mutates history", () => {
    const before = JSON.stringify([plan, trade, context]);
    const f = facts();
    for (const field of Object.values(f)) {
      expect(field).toMatchObject({
        scope: { owner: "guest", plan: "shared" },
        timezone: context.timezone,
        asOf: context.asOf,
        timeBasis: "opened_at",
        methodology: PLAN_FACTS_VERSION,
      });
      expect(field.coverage.assessed).toBeGreaterThanOrEqual(0);
      expect(field.coverage.assessed).toBeLessThanOrEqual(field.coverage.total);
    }
    expect(
      weekPlanFacts(
        { weekStartDate: "bad", goals: [], createdAt: plan.createdAt, updatedAt: plan.updatedAt },
        [plan],
        [trade],
        context
      ).status
    ).toBe("invalid_context");
    expect(JSON.stringify([plan, trade, context])).toBe(before);
  });
});
