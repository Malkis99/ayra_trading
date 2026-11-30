import type { RiskLimit, Trade, TradingPlan } from "./types";
import { dayKeyInZone } from "@/lib/day-key";

/** Reuse the shared date-key arithmetic; no fixed-offset navigation. */
export { addDaysToKey as shiftPlanDay } from "@/lib/day-key";

export function planLimitText(limit?: RiskLimit): string {
  if (!limit || !Number.isFinite(limit.value) || limit.value < 0) return "—";
  return `${limit.value} ${limit.type === "percent" ? "%" : "R"}`;
}

/** Read-only evidence; no PnL, open-risk or prop-limit calculation is performed here. */
export function planDayFacts(plan: TradingPlan, trades: Trade[], timezone?: string) {
  const dayTrades = trades.filter(trade => !trade.deletedAt && Number.isFinite(Date.parse(trade.openedAt)) && dayKeyInZone(new Date(trade.openedAt), timezone) === plan.date);
  const firstTrade = dayTrades.length ? Math.min(...dayTrades.map(trade => Date.parse(trade.openedAt))) : null;
  const firstSaved = plan.firstSavedAt ? Date.parse(plan.firstSavedAt) : NaN;
  const maximum = plan.limits?.maxTrades;
  const maxTrades = maximum != null && Number.isInteger(maximum) && maximum >= 0 ? maximum : null;
  return {
    tradesCount: dayTrades.length, maxTrades,
    firstSavedBeforeFirstTrade: firstTrade !== null && Number.isFinite(firstSaved) ? firstSaved <= firstTrade : null,
    isMaxTradesExceeded: maxTrades !== null && dayTrades.length > maxTrades,
  };
}

export type PlanSaveState = "idle" | "saving" | "saved" | "error";

/** A bounded local debounce. Failed drafts stay pending; navigation can refuse a failed flush. */
export class PlanSaveQueue<T> {
  private pending: T | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  constructor(private write: (value: T) => void, private currentScope: () => string,
    private scope: string, private onState: (state: PlanSaveState) => void) {}
  hasPending(): boolean { return this.pending !== null; }
  enqueue(value: T) {
    this.pending = value;
    this.onState("saving");
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), 500);
  }
  flush(): boolean {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    if (this.pending === null) return true;
    if (this.currentScope() !== this.scope) { this.pending = null; return false; }
    const value = this.pending;
    try {
      this.write(value);
      if (this.pending === value) this.pending = null;
      this.onState("saved");
      return true;
    } catch { this.onState("error"); return false; }
  }
}
