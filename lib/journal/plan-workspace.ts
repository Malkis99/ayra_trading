import type { RiskLimit, Trade, TradingPlan } from "./types";
import { planDayFactsV1 } from "./plan-facts";

/** Reuse the shared date-key arithmetic; no fixed-offset navigation. */
export { addDaysToKey as shiftPlanDay } from "@/lib/day-key";

export function planLimitText(limit?: RiskLimit): string {
  if (!limit || !Number.isFinite(limit.value) || limit.value < 0) return "—";
  return `${limit.value} ${limit.type === "percent" ? "%" : "R"}`;
}

/** Read-only evidence; no PnL, open-risk or prop-limit calculation is performed here. */
export function planDayFacts(plan: TradingPlan, trades: Trade[], timezone?: string) {
  const facts = planDayFactsV1(plan, trades, {owner:'current', accounts:'all',from:plan.date,to:plan.date,timezone:timezone||Intl.DateTimeFormat().resolvedOptions().timeZone,asOf:new Date().toISOString()});
  return { tradesCount:facts.trades.value ?? 0, maxTrades:facts.maxTrades.value,
    firstSavedBeforeFirstTrade:facts.savedBeforeFirstTrade.value, isMaxTradesExceeded:facts.latestCountComparison.value==='exceeded' };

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
