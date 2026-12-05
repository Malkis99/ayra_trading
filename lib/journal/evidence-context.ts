import { dayKeyInZone } from "@/lib/day-key";
import { planDayFactsV1, planPeriodFacts, planTrades, validFactContext, type FactContext } from "./plan-facts";
import { reportRange, reportTradeMatches, type ReportFilters } from "./reports";
import type { Trade, TradingPlan, WeekPlan } from "./types";

/** Tagged when read, not when displayed. No storage, subscriptions, drafts or reward producers here. */
export type JournalEvidenceSnapshot = {
  owner: string;
  generation: number;
  trades: Trade[];
  plans: TradingPlan[];
  /** Optional for older consumers; acquired with the same owner/generation as daily plans. */
  weekPlans?: WeekPlan[];
};
export type EvidenceReadiness = {
  owner: string;
  generation: number;
  ownerReady: boolean;
  profileReady: boolean;
  ready: boolean;
  cloudFlagKnown: boolean;
  cloudActive: boolean;
  cloudSettled: boolean;
  online: boolean;
  cloudStatus: { state: string; pending: number; blocked: number; conflicts: number };
};
export type EvidenceSourceStatus = "loading" | "local" | "cloud_confirmed" | "pending" | "partial" | "conflict" | "invalid_context";

/** A read model of an already owner-scoped repository snapshot; not an Auth boundary. */
export function journalEvidence(
  snapshot: JournalEvidenceSnapshot | null,
  readiness: EvidenceReadiness,
  filters: ReportFilters,
  timezone: string,
  asOf: string,
  names: Record<string, string> = {}
) {
  const unavailable = (status: EvidenceSourceStatus) => ({ status, selected: null, owner: null, daily: [], context: null });
  if (!snapshot || !readiness.ready || !readiness.ownerReady || !readiness.profileReady ||
      !readiness.cloudFlagKnown || snapshot.owner !== readiness.owner || snapshot.generation !== readiness.generation)
    return unavailable("loading");
  const now = new Date(asOf);
  if (!Number.isFinite(now.getTime())) return unavailable("invalid_context");
  // Validate the actual profile zone before reportRange can fall back to UTC.
  const validation: FactContext = { owner: readiness.owner, accounts: "all", from: "0001-01-01", to: "9999-12-31", timezone, asOf };
  if (!validFactContext(validation)) return unavailable("invalid_context");
  const range = reportRange(filters, now, timezone);
  if (!range.valid) return unavailable("invalid_context");
  const context: FactContext = { ...validation, accounts: filters.accounts.length ? [...filters.accounts] : "all",
    from: range.from || "0001-01-01", to: range.to };
  const status: EvidenceSourceStatus = readiness.cloudStatus.conflicts > 0 ? "conflict"
    : !readiness.cloudActive ? "local"
    : !readiness.online || ["error", "offline"].includes(readiness.cloudStatus.state) ? "partial"
    : readiness.cloudStatus.pending > 0 || readiness.cloudStatus.blocked > 0 || !readiness.cloudSettled || readiness.cloudStatus.state !== "synced" ? "pending"
    : "cloud_confirmed";
  const selected = planPeriodFacts(snapshot.plans, snapshot.trades.filter(t => reportTradeMatches(t, filters, names)), context);
  // An incomplete cloud copy cannot substantiate owner-wide totals or a definitive cap comparison.
  const complete = status === "local" || status === "cloud_confirmed";
  const owner = complete ? planPeriodFacts(snapshot.plans, snapshot.trades, { ...context, accounts: "all" }) : null;
  const selectedOpens = planTrades(snapshot.trades, context);
  const accountDays = new Set(selectedOpens.map(t => dayKeyInZone(new Date(t.openedAt), timezone)));
  const dates = new Set([...selected.daily.map(d => d.date), ...(owner?.daily.map(d => d.date) ?? [])]);
  const daily = [...dates].sort().reverse().map(date => ({
    date,
    parameters: selected.daily.find(d => d.date === date)?.facts.firstSavedAt.sourceIds.length
      ? snapshot.plans.find(p => p.date === date)?.limits ?? null : null,
    facts: selected.daily.find(d => d.date === date)?.facts ?? planDayFactsV1(null, [], { ...context, from: date, to: date }),
    ownerFacts: owner?.daily.find(d => d.date === date)?.facts ?? null,
    // Same account scope, before instrument/strategy/etc filters; never financial closed-trade counts.
    accountFacts: planDayFactsV1(snapshot.plans.find(p => p.date === date) ?? null,
      accountDays.has(date) ? selectedOpens : [], { ...context, from: date, to: date }),
  }));
  return { status, selected, owner, daily, context };
}
