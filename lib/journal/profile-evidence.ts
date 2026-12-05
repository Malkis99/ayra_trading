import { addDaysToKey, dayKeyInZone } from "@/lib/day-key";
import { dashboardFinance } from "./dashboard-finance";
import { dashboardOutcomes, executionEvidence } from "./dashboard";
import { journalEvidence, type EvidenceReadiness, type JournalEvidenceSnapshot } from "./evidence-context";
import { planTrades } from "./plan-facts";
import { defaultReportFilters, reportInstant, reportTrades } from "./reports";

export type ProfileJournalPeriod = "7d" | "30d" | "90d" | "all";

/** Read-only consumer of Evidence 1.1 and existing Reports financial projections. */
export function profileJournalEvidence(snapshot: JournalEvidenceSnapshot | null, readiness: EvidenceReadiness,
  period: ProfileJournalPeriod, timezone: string, asOf: string) {
  const filters = { ...defaultReportFilters(), period };
  const evidence = journalEvidence(snapshot, readiness, filters, timezone, asOf);
  if (!evidence.context || !snapshot) return { evidence, statistics: null };
  const now = new Date(asOf);
  // A recorded future opening cannot be historical activity, even with an inconsistent past close.
  const history = snapshot.trades.filter(t => {
    const opened = reportInstant(t.openedAt);
    return opened === null || opened <= now.getTime();
  });
  const closed = reportTrades(history, filters, now, timezone);
  const opens = planTrades(snapshot.trades, evidence.context);
  const days = new Set(opens.map(t => dayKeyInZone(new Date(t.openedAt), timezone)));
  let date = dayKeyInZone(now, timezone), activityStreak = 0;
  if (!days.has(date)) date = addDaysToKey(date, -1);
  while (days.has(date)) { activityStreak++; date = addDaysToKey(date, -1); }
  return { evidence, statistics: {
    closedCount: closed.length, openedCount: opens.length,
    r: dashboardFinance(closed, [], "R", timezone),
    outcomes: dashboardOutcomes(closed), process: executionEvidence(closed),
    recentClosed: [...closed].sort((a,b) => (reportInstant(b.closedAt) ?? 0) - (reportInstant(a.closedAt) ?? 0) || a.id.localeCompare(b.id)).slice(0,3),
    activityStreak, notesCount: closed.filter(t => t.notes?.trim()).length,
  } };
}
