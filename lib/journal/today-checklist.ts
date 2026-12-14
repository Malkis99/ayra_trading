import { dayKeyInZone } from "@/lib/day-key";
import { AppStorage } from "@/lib/storage";
import { withPlanLock } from "./plan-persistence";
import { planShapeBroken, planValidation } from "./plan-validation";
import type { PlanChecklistItem, TradingPlan } from "./types";

export type TodayChecklistWrite = {
  scope: string;
  /** The day the checkbox was shown for (the account's day at render time). */
  date: string;
  timezone: string | undefined;
  /** The checklist the person saw: the write is refused if the stored one differs. */
  shown: PlanChecklistItem[] | undefined;
  next: TradingPlan;
  read: (date: string) => TradingPlan | null;
  save: (plan: TradingPlan) => TradingPlan;
  now?: () => Date;
};

/**
 * The «Today» checklist toggle of the dashboard as one atomic step under the plan lock: everything the click relied on
 * (account, day, a readable stored plan, the checklist shown) is checked again after the lock is granted, the stored plan
 * is read there, and the resulting record is validated before it is written. Any failure writes nothing (planRevision,
 * updatedAt and the checklist stay as stored) and returns false, never a false success.
 */
export async function saveTodayChecklist(w: TodayChecklistWrite): Promise<boolean> {
  const now = w.now ?? (() => new Date());
  const stillCurrent = () => AppStorage.getActiveSpaceId() === w.scope && w.next.date === w.date && dayKeyInZone(now(), w.timezone) === w.date;
  if (!stillCurrent()) return false;
  try {
    // withPlanLock also refuses when the account changed while waiting
    return await withPlanLock(w.scope, () => {
      if (!stillCurrent()) return false;
      const live = w.read(w.date);
      if (!live || planShapeBroken(live) || JSON.stringify(live.checklist) !== JSON.stringify(w.shown)) return false;
      const candidate: TradingPlan = { ...live, checklist: w.next.checklist, updatedAt: w.next.updatedAt };
      if (planValidation(candidate).length) return false;
      w.save(candidate);
      return true;
    });
  } catch {
    return false;
  }
}
