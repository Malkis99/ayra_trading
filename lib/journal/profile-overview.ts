import { dayKeyInZone, mondayOfKey } from "@/lib/day-key";
import { journalEvidence, type EvidenceReadiness, type JournalEvidenceSnapshot } from "./evidence-context";
import { planDayFactsV1, planPeriodFacts, weekPlanFacts } from "./plan-facts";
import { defaultReportFilters } from "./reports";

/** Read-only composition of existing facts. Weekly goals have no completion percentage. */
export function profileOverviewPlan(snapshot: JournalEvidenceSnapshot | null, readiness: EvidenceReadiness, timezone: string, asOf: string) {
  const evidence = journalEvidence(snapshot, readiness, { ...defaultReportFilters(), period: "30d" }, timezone, asOf);
  if (!evidence.context || !snapshot) return null;
  const date = dayKeyInZone(new Date(asOf), timezone), monday = mondayOfKey(date);
  const context = { ...evidence.context, from: date, to: date };
  const today = planDayFactsV1(snapshot.plans.find(p => p.date === date && !p.deletedAt) ?? null, snapshot.trades, context);
  const week = snapshot.weekPlans?.find(p => !p.deletedAt && p.weekStartDate === monday);
  const weekDetails = week ? weekPlanFacts(week, snapshot.plans, snapshot.trades, context) : null;
  const weekly = weekDetails ?? planPeriodFacts(snapshot.plans, snapshot.trades, { ...context, from: monday });
  return { status: evidence.status, date, monday, today, weekly, weekKnown: snapshot.weekPlans !== undefined,
    weekExists: !!week, weekDetails };
}
