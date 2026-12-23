import { editDayPlan } from "./day-plan-write";
import type { PlanChecklistItem, TradingPlan } from "./types";

export type TodayChecklistWrite = {
  scope: string;
  /** The day the checkbox was shown for (the account's day at render time). */
  date: string;
  /** The profile time zone the day was shown in. */
  timezone: string | undefined;
  /** The profile time zone as saved now (any tab may have changed it); null when it cannot be read. */
  readTimezone: () => string | null;
  /** The checklist the person saw: the write is refused if the stored one differs. */
  shown: PlanChecklistItem[] | undefined;
  next: TradingPlan;
  read: (date: string) => TradingPlan | null;
  save: (plan: TradingPlan) => TradingPlan;
  now?: () => Date;
};

/**
 * The «Today» checklist toggle of the dashboard: one atomic step (lib/journal/day-plan-write.ts) that is refused as stale
 * when the stored checklist is not the one the person saw. Any failure writes nothing (planRevision, updatedAt and the
 * checklist stay as stored) and returns false, never a false success.
 */
export async function saveTodayChecklist(w: TodayChecklistWrite): Promise<boolean> {
  if (w.next.date !== w.date) return false;
  const same = (live: TradingPlan) => JSON.stringify(live.checklist) === JSON.stringify(w.shown);
  return (await editDayPlan({ ...w, edit: (live) => (same(live) ? { ...live, checklist: w.next.checklist, updatedAt: w.next.updatedAt } : null) })) === "saved";
}
