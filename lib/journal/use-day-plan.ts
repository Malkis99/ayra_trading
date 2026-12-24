"use client";

import { useCallback, useMemo, useRef } from "react";
import { useGame } from "@/lib/game-context";
import { savedProfileTimezone } from "@/lib/saved-profile-zone";
import { AppStorage } from "@/lib/storage";
import { useJournal } from "./context";
import { editDayPlan, saveWithRules, type DayPlanWrite } from "./day-plan-write";
import { flushPlanEditors } from "./plan-persistence";
import { planShapeBroken } from "./plan-validation";
import { getLocalDateString } from "./stats";
import type { TradingPlan } from "./types";

/** «waiting»: the journal or its cloud copy is not here yet; «broken»: the stored plan is damaged. Nothing was tried. */
export type DayPlanAnswer = DayPlanWrite | "waiting" | "broken";
/** Without the network a change waits on this device; with it the cloud copy comes first. */
const WITHOUT_CLOUD: readonly string[] = ["offline", "error", "manual"];

/**
 * Today's plan of one account for screens outside the plan editor: the stored record and one safe way to change it.
 * Quests and achievements are checked exactly as after a save in the editor, nothing extra for another screen.
 */
export function useDayPlan(owner: string, now: number) {
  const { evidenceSnapshot, trades, ready, cloudSettled, cloudFlagKnown, cloudStatus, online, getTradingPlan, saveTradingPlan, refresh } = useJournal();
  const { gameState, checkAndClosePlanQuests, recordPlanAchievements } = useGame();
  const timezone = gameState.profile?.timezone || "UTC";
  const date = getLocalDateString(new Date(now), timezone);
  /** Records of another account are never shown, not even for the moment of the switch. */
  const plans = useMemo(() => (evidenceSnapshot?.owner === owner ? evidenceSnapshot.plans : []), [evidenceSnapshot, owner]);
  const stored = plans.find((p) => p.date === date) ?? null, broken = !!stored && planShapeBroken(stored);
  const can = ready && cloudFlagKnown && !broken && (cloudSettled || !online || WITHOUT_CLOUD.includes(cloudStatus.state));
  const latest = useRef({ can, broken, trades, plans, getTradingPlan, saveTradingPlan, checkAndClosePlanQuests, recordPlanAchievements });
  latest.current = { can, broken, trades, plans, getTradingPlan, saveTradingPlan, checkAndClosePlanQuests, recordPlanAchievements };

  const write = useCallback(async (edit: (plan: TradingPlan) => TradingPlan | null): Promise<DayPlanAnswer> => {
    if (AppStorage.getActiveSpaceId() !== owner) return "stale";
    if (latest.current.broken) return "broken";
    if (!latest.current.can) return "waiting";
    await flushPlanEditors(owner); // what was just typed in the plan editor goes first
    const out = await editDayPlan({
      scope: owner, date, timezone, readTimezone: savedProfileTimezone, create: true,
      edit: (live) => { const next = edit(live); return next && { ...next, updatedAt: new Date().toISOString() }; },
      plans: () => latest.current.plans,
      read: (d) => latest.current.getTradingPlan(d),
      save: (plan) => {
        const l = latest.current, saved = saveWithRules(plan, { today: date, dates: l.plans.map((p) => p.date), read: l.getTradingPlan, save: l.saveTradingPlan });
        l.checkAndClosePlanQuests(saved, l.trades);
        l.recordPlanAchievements([saved, ...l.plans.filter((p) => p.date !== saved.date)]);
        return saved;
      },
    });
    if (out !== "saved" && AppStorage.getActiveSpaceId() === owner) refresh();
    return out;
  }, [owner, date, timezone, refresh]);
  return { date, timezone, plans, plan: broken ? null : stored, broken, can, write };
}
export type DayPlanStore = ReturnType<typeof useDayPlan>;
