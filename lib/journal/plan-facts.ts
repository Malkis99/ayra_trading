import type { Trade, TradingPlan, WeekPlan } from "./types";
import { dayKeyInZone, addDaysToKey } from "@/lib/day-key";
import { parseCivilDateTime } from "@/lib/date-time-input";
import { executionEvidence } from "./dashboard";
import { validWeekStart } from "./week-plan";

export const PLAN_FACTS_VERSION = "1.1" as const;
export type Evidence = "confirmed" | "self_reported" | "unknown" | "not_applicable";
/** Inputs must already belong to this owner. This pure projection is not an authorization boundary. */
export type FactContext = {
  owner: string;
  accounts: "all" | string[];
  from: string;
  to: string;
  timezone: string;
  asOf: string;
};
export type CoverageUnit =
  | "plans"
  | "trades"
  | "rules"
  | "items"
  | "sections"
  | "review_fields"
  | "comparisons";
export type FactReason =
  | "invalid_context"
  | "no_plan"
  | "missing_first_save"
  | "no_recorded_trades"
  | "malformed_plan_sections"
  | "missing_preparation_confirmation"
  | "preparation_other_day"
  | "empty_checklist"
  | "malformed_checklist"
  | "partial_checklist"
  | "missing_or_invalid_limit"
  | "compared_with_current_plan"
  | "no_pre_entry_plan_version"
  | "no_comparable_pre_entry_risk_evidence"
  | "instrument_coverage_only"
  | "unknown_instrument"
  | "no_assessed_rules"
  | "no_saved_scores"
  | "no_review"
  | "no_recorded_completion"
  | "complete_button_recorded"
  | "fields_only_not_quality"
  | "no_explicit_self_assessment"
  | "absence_of_tags_is_not_proof";
export type PlanFact<T> = {
  value: T | null;
  evidence: Evidence;
  reason: FactReason | null;
  sourceIds: string[];
  sourceVersions: Record<string, string>;
  scope: { owner: string; accounts: "all" | string[]; plan: "shared" };
  period: { from: string; to: string };
  timezone: string;
  asOf: string;
  timeBasis: "opened_at";
  methodology: typeof PLAN_FACTS_VERSION;
  coverage: { assessed: number; total: number; unit: CoverageUnit };
};
const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);
const named = (value: unknown): value is string =>
  typeof value === "string" && value.trim().length > 0;
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
const validDay = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && parseCivilDateTime(value) !== null;
/** Explicit instant only: no invented midnight/device timezone or Date.parse calendar rollover. */
function validInstant(value: unknown): number | null {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::([0-5]\d)(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)$/i.test(
      value
    ) ||
    !parseCivilDateTime(value.slice(0, 16))
  )
    return null;
  const at = Date.parse(value);
  return Number.isFinite(at) ? at : null;
}
let checkedZone: { zone: string; valid: boolean } | undefined;
export function validFactContext(context: FactContext): boolean {
  if (
    !named(context.owner) ||
    !validDay(context.from) ||
    !validDay(context.to) ||
    context.from > context.to ||
    validInstant(context.asOf) === null ||
    !named(context.timezone)
  )
    return false;
  if (checkedZone?.zone !== context.timezone) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: context.timezone }).format();
      checkedZone = { zone: context.timezone, valid: true };
    } catch {
      checkedZone = { zone: context.timezone, valid: false };
    }
  }
  return checkedZone.valid;
}
export const instrumentIdentity = (value: unknown) =>
  typeof value === "string" ? value.trim().toUpperCase() : "";

/** Recorded opens include open/imported trades, never imply a financial result or broker verification. */
export function planTrades(trades: Trade[], context: FactContext): Trade[] {
  if (!validFactContext(context)) return [];
  const now = validInstant(context.asOf)!;
  return trades.filter((trade) => {
    const at = validInstant(trade?.openedAt);
    if (
      !trade ||
      trade.deletedAt ||
      at === null ||
      at > now ||
      (context.accounts !== "all" && !context.accounts.includes(trade.accountId))
    )
      return false;
    const day = dayKeyInZone(new Date(at), context.timezone);
    return day >= context.from && day <= context.to;
  });
}
function eligiblePlan(plan: TradingPlan | null, context: FactContext): TradingPlan | null {
  if (!plan || plan.deletedAt || !validFactContext(context) || !validDay(plan.date)) return null;
  return plan.date >= context.from &&
    plan.date <= context.to &&
    plan.date <= dayKeyInZone(new Date(context.asOf), context.timezone)
    ? plan
    : null;
}
export function planDayFactsV1(plan: TradingPlan | null, trades: Trade[], context: FactContext) {
  const valid = validFactContext(context) && context.from === context.to,
    rows = valid ? planTrades(trades, context) : [],
    live = valid ? eligiblePlan(plan, context) : null;
  const planSources = live
    ? [{ id: `plan:${live.date}`, version: `${live.updatedAt ?? ""}|${live.planRevision ?? ""}` }]
    : [];
  const tradeSources = rows.map((t) => ({ id: `trade:${t.id}`, version: t.updatedAt ?? "" }));
  const fact = <T>(
    value: T | null,
    evidence: Evidence,
    reason: FactReason | null,
    assessed: number,
    total: number,
    unit: CoverageUnit,
    sources = planSources
  ): PlanFact<T> => ({
    value: valid ? value : null,
    evidence: valid ? evidence : "unknown",
    reason: valid ? reason : "invalid_context",
    sourceIds: sources.map((s) => s.id),
    sourceVersions: Object.fromEntries(sources.map((s) => [s.id, s.version])),
    scope: {
      owner: context.owner,
      accounts: context.accounts === "all" ? "all" : [...context.accounts],
      plan: "shared",
    },
    period: { from: context.from, to: context.to },
    timezone: context.timezone,
    asOf: context.asOf,
    timeBasis: "opened_at",
    methodology: PLAN_FACTS_VERSION,
    coverage: { assessed: valid ? assessed : 0, total: valid ? total : 0, unit },
  });
  const both = [...planSources, ...tradeSources],
    planCount = live ? 1 : 0,
    now = validInstant(context.asOf);
  const recorded = (value: unknown) => {
    const at = validInstant(value);
    return at !== null && now !== null && at <= now ? at : null;
  };
  const first = rows.length ? Math.min(...rows.map((t) => validInstant(t.openedAt)!)) : null,
    savedAt = recorded(live?.firstSavedAt);
  const cap = live?.limits?.maxTrades,
    validCap = finite(cap) && Number.isInteger(cap) && cap >= 0;
  const sections = [
      Array.isArray(live?.bias),
      Array.isArray(live?.levels),
      Array.isArray(live?.events),
    ],
    structureValid = !!live && sections.every(Boolean);
  const bias = (Array.isArray(live?.bias) ? live.bias : []).filter(
    (item) =>
      item &&
      named(item.instrument) &&
      ["bullish", "bearish", "neutral"].includes(item.direction ?? "")
  );
  const checklist = Array.isArray(live?.checklist) ? live.checklist : null;
  const checked = (checklist ?? []).filter((item) => item && typeof item.done === "boolean");
  const actual = [...new Set(rows.map((t) => instrumentIdentity(t.instrument)).filter(Boolean))];
  const knownInstruments = rows.filter((t) => !!instrumentIdentity(t.instrument)).length;
  const covered = actual.filter((symbol) =>
    bias.some((item) => instrumentIdentity(item.instrument) === symbol)
  );
  // Malformed legacy dictionaries cannot turn arrays/strings into assessed rules.
  const assessmentRows = rows.map((t) => (object(t.ruleChecks) ? t : { ...t, ruleChecks: {} }));
  const checks = executionEvidence(assessmentRows),
    ruleTotal = assessmentRows.reduce((n, t) => n + Object.keys(t.ruleChecks ?? {}).length, 0);
  const review = object(live?.review) ? live!.review : null,
    completed = recorded(review?.completedAt) !== null;
  const explicitAnswer =
    recorded(review?.followedPlanConfirmedAt) !== null &&
    ["yes", "partly", "no"].includes(review?.followedPlan ?? "");
  const reviewFilled = review
    ? {
        rating: Number.isInteger(review.rating) && review.rating >= 1 && review.rating <= 5,
        selfAssessment: explicitAnswer,
        emotions: Array.isArray(review.emotions) && review.emotions.some(named),
        worked: named(review.whatWorked),
        improve: named(review.whatToImprove),
        lesson: named(review.lesson),
      }
    : null;
  const answered = reviewFilled ? Object.values(reviewFilled).filter(Boolean).length : 0;
  const prep = recorded(live?.prepConfirmedAt),
    prepSameDay = prep !== null && dayKeyInZone(new Date(prep), context.timezone) === live?.date;
  return {
    exists: fact(!!live, "confirmed", live ? null : "no_plan", 1, 1, "plans"),
    firstSavedAt: fact(
      savedAt !== null ? live!.firstSavedAt! : null,
      savedAt === null ? "unknown" : "confirmed",
      !live ? "no_plan" : savedAt === null ? "missing_first_save" : null,
      savedAt === null ? 0 : 1,
      1,
      "plans"
    ),
    savedBeforeFirstTrade: fact(
      first !== null && savedAt !== null ? savedAt <= first : null,
      first === null ? "not_applicable" : savedAt === null ? "unknown" : "confirmed",
      first === null ? "no_recorded_trades" : savedAt === null ? "missing_first_save" : null,
      first !== null && savedAt !== null ? 1 : 0,
      first === null ? 0 : 1,
      "comparisons",
      both
    ),
    sections: fact(
      structureValid
        ? {
            bias: bias.length,
            levels: live!.levels.filter((item) => item && finite(item.price) && item.price > 0)
              .length,
            events: live!.events.filter((item) => item && named(item.text)).length,
          }
        : null,
      structureValid ? "self_reported" : "unknown",
      !live ? "no_plan" : structureValid ? null : "malformed_plan_sections",
      sections.filter(Boolean).length,
      3,
      "sections"
    ),
    preparationConfirmed: fact(
      prep === null ? null : prepSameDay,
      prep === null ? "unknown" : "self_reported",
      !live
        ? "no_plan"
        : prep === null
          ? "missing_preparation_confirmation"
          : prepSameDay
            ? null
            : "preparation_other_day",
      prep === null ? 0 : 1,
      1,
      "plans"
    ),
    checklist: fact(
      checked.length
        ? { done: checked.filter((item) => item.done).length, total: checklist!.length }
        : null,
      !live || !checklist
        ? "unknown"
        : !checklist.length
          ? "not_applicable"
          : checked.length
            ? "self_reported"
            : "unknown",
      !live
        ? "no_plan"
        : !checklist
          ? "malformed_checklist"
          : !checklist.length
            ? "empty_checklist"
            : checked.length !== checklist.length
              ? "partial_checklist"
              : null,
      checked.length,
      checklist?.length ?? 0,
      "items"
    ),
    trades: fact(rows.length, "confirmed", null, rows.length, rows.length, "trades", tradeSources),
    maxTrades: fact(
      validCap ? cap! : null,
      validCap ? "self_reported" : "unknown",
      validCap ? null : "missing_or_invalid_limit",
      validCap ? 1 : 0,
      1,
      "plans"
    ),
    latestCountComparison: fact(
      validCap ? (rows.length > cap! ? "exceeded" : "within") : null,
      validCap ? "confirmed" : "unknown",
      validCap ? "compared_with_current_plan" : "missing_or_invalid_limit",
      validCap ? 1 : 0,
      1,
      "comparisons",
      both
    ),
    historicalLimitCompliance: fact<never>(
      null,
      rows.length ? "unknown" : "not_applicable",
      rows.length ? "no_pre_entry_plan_version" : "no_recorded_trades",
      0,
      rows.length,
      "trades",
      both
    ),
    riskCompliance: fact<never>(
      null,
      rows.length ? "unknown" : "not_applicable",
      rows.length ? "no_comparable_pre_entry_risk_evidence" : "no_recorded_trades",
      0,
      rows.length,
      "trades",
      both
    ),
    biasCoverage: fact(
      actual.length && live && Array.isArray(live.bias) && knownInstruments === rows.length
        ? { covered: covered.length, total: actual.length }
        : null,
      !rows.length
        ? "not_applicable"
        : live && Array.isArray(live.bias) && knownInstruments === rows.length
          ? "confirmed"
          : "unknown",
      !rows.length
        ? "no_recorded_trades"
        : !live
          ? "no_plan"
          : !Array.isArray(live.bias)
            ? "malformed_plan_sections"
            : knownInstruments !== rows.length
              ? "unknown_instrument"
              : "instrument_coverage_only",
      live && Array.isArray(live.bias) ? knownInstruments : 0,
      rows.length,
      "trades",
      both
    ),
    ruleChecks: fact(
      checks.assessed ? { passed: checks.passed, assessed: checks.assessed } : null,
      checks.assessed ? "self_reported" : "unknown",
      checks.assessed ? null : "no_assessed_rules",
      checks.assessed,
      ruleTotal,
      "rules",
      tradeSources
    ),
    processScore: fact(
      checks.avgScore,
      checks.rated ? "self_reported" : "unknown",
      checks.rated ? null : "no_saved_scores",
      checks.rated,
      rows.length,
      "trades",
      tradeSources
    ),
    reviewCompleted: fact(
      completed ? true : null,
      completed ? "confirmed" : "unknown",
      completed ? "complete_button_recorded" : !review ? "no_review" : "no_recorded_completion",
      completed ? 1 : 0,
      1,
      "plans"
    ),
    reviewCompleteness: fact(
      reviewFilled,
      review ? "self_reported" : "unknown",
      review ? "fields_only_not_quality" : "no_review",
      answered,
      6,
      "review_fields"
    ),
    selfAssessment: fact(
      explicitAnswer ? review!.followedPlan : null,
      explicitAnswer ? "self_reported" : "unknown",
      explicitAnswer ? null : "no_explicit_self_assessment",
      explicitAnswer ? 1 : 0,
      1,
      "plans"
    ),
    noTaggedViolations: fact(
      rows.length
        ? assessmentRows.filter(
            (t) => !t.mistakes?.length && !Object.values(t.ruleChecks ?? {}).includes("failed")
          ).length
        : null,
      rows.length ? "self_reported" : "not_applicable",
      rows.length ? "absence_of_tags_is_not_proof" : "no_recorded_trades",
      rows.length,
      rows.length,
      "trades",
      tradeSources
    ),
  };
}

export function planPeriodFacts(plans: TradingPlan[], trades: Trade[], context: FactContext) {
  const valid = validFactContext(context),
    rows = planTrades(trades, context),
    live = plans.filter((p) => eligiblePlan(p, context));
  const days = new Set(rows.map((t) => dayKeyInZone(new Date(t.openedAt), context.timezone)));
  live.forEach((p) => days.add(p.date));
  const daily = [...days].sort().map((date) => ({
    date,
    facts: planDayFactsV1(live.find((p) => p.date === date) ?? null, rows, {
      ...context,
      from: date,
      to: date,
    }),
  }));
  return {
    context,
    methodology: PLAN_FACTS_VERSION,
    status: valid ? ("ready" as const) : ("invalid_context" as const),
    daily,
    recordedDays: daily.length,
    plannedDays: live.length,
    confirmedPreparationDays: daily.filter((d) => d.facts.preparationConfirmed.value === true)
      .length,
    completedReviewDays: daily.filter((d) => d.facts.reviewCompleted.value === true).length,
    unknownHistoricalDays: daily.filter(
      (d) => d.facts.historicalLimitCompliance.evidence === "unknown"
    ).length,
  };
}
export function weekPlanFacts(
  week: WeekPlan,
  plans: TradingPlan[],
  trades: Trade[],
  context: FactContext
) {
  // The same whole-week check as the week plan itself: a Monday whose Sunday is still in range (else invalid_context).
  const valid = validWeekStart(week.weekStartDate);
  return {
    ...planPeriodFacts(
      plans,
      trades,
      valid
        ? { ...context, from: week.weekStartDate, to: addDaysToKey(week.weekStartDate, 6) }
        : { ...context, from: "" }
    ),
    goals: (Array.isArray(week.goals) ? week.goals : []).filter(named).length,
    focusFilled: named(week.focus),
    summaryFilled: named(week.summary),
    goalAchievement: "unknown" as const,
  };
}
