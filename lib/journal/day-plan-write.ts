import { dayKeyInZone } from "@/lib/day-key";
import { AppStorage } from "@/lib/storage";
import { newDayPlan } from "./checklist";
import { withPlanLock } from "./plan-persistence";
import { planShapeBroken, planValidation } from "./plan-validation";
import { trimDay } from "./trading-day";
import type { TradingPlan } from "./types";

/** «stale»: another account, zone or day, or the thing to change is gone. «failed»: nothing could be written. */
export type DayPlanWrite = "saved" | "stale" | "failed";
export interface DayPlanEdit {
  scope: string;
  /** The day the control was shown for (the account's day at render time). */
  date: string;
  /** The profile time zone the day was shown in. */
  timezone: string | undefined;
  /** The profile time zone as saved now (any tab may have changed it); null when it cannot be read. */
  readTimezone: () => string | null;
  /** A day without a plan gets the same empty plan the plan editor starts with. */
  create?: boolean;
  /** Changes the plan as stored now; null refuses. */
  edit: (live: TradingPlan) => TradingPlan | null;
  read: (date: string) => TradingPlan | null;
  /** Throws when the write is not confirmed. */
  save: (plan: TradingPlan) => TradingPlan;
  now?: () => Date;
}

/**
 * One change of today's plan from outside its editor (dashboard, companion) as one atomic step under the plan lock:
 * everything the click relied on (account, the profile time zone read from the saved profile, the day in it, a readable
 * stored plan) is checked again after the lock is granted, the change is made over the plan stored now and the result is
 * validated before it is written. Any failure writes nothing and is said, never a false success.
 */
export async function editDayPlan(w: DayPlanEdit): Promise<DayPlanWrite> {
  const now = w.now ?? (() => new Date());
  const stillCurrent = () => {
    if (AppStorage.getActiveSpaceId() !== w.scope) return false;
    const zone = w.readTimezone();
    return zone !== null && zone === w.timezone && dayKeyInZone(now(), zone) === w.date;
  };
  if (!stillCurrent()) return "stale";
  try {
    // withPlanLock also refuses when the account changed while waiting
    return await withPlanLock<DayPlanWrite>(w.scope, () => {
      if (!stillCurrent()) return "stale";
      const live = w.read(w.date) ?? (w.create ? newDayPlan(w.date, now()) : null);
      if (!live) return "stale";
      if (planShapeBroken(live)) return "failed";
      const edited = w.edit(live), next = edited && trimDay(edited);
      if (!next || next.date !== w.date) return "stale";
      if (planValidation(next).length) return "failed";
      w.save(next);
      return "saved";
    });
  } catch {
    return AppStorage.getActiveSpaceId() === w.scope ? "failed" : "stale";
  }
}
