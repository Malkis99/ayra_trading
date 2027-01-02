import { testPrices } from "./test-catalog";
import type { PaidPlan, Plan } from "./entitlement";

export type ChangeQuote = {
  from: PaidPlan;
  to: Plan;
  kind: "upgrade" | "downgrade" | "cancel";
  effectiveAt: string;
  estimatedDue: number;
  credit: number;
  newMonthlyPrice: number;
  currency: "USD";
};
export function quotePlanChange(from: PaidPlan, to: Plan, start: string, end: string, now: number): ChangeQuote {
  const first = Date.parse(start), last = Date.parse(end);
  if (from === to || !Number.isFinite(first) || !Number.isFinite(last) || !Number.isFinite(now)
    || first >= last || now < first || now >= last) throw Error("Invalid subscription period");
  const newMonthlyPrice = to === "Free" ? 0 : testPrices[to];
  const kind = to === "Free" ? "cancel" : from === "Pro" && to === "Elite" ? "upgrade" : "downgrade";
  // The immediate upgrade starts a new billing cycle. This is an estimate in minor
  // units, before provider taxes or discounts; it is never a payment receipt.
  const credit = kind === "upgrade" ? Math.floor(testPrices[from] * (last - now) / (last - first)) : 0;
  return { from, to, kind, effectiveAt: new Date(kind === "upgrade" ? now : last).toISOString(),
    estimatedDue: kind === "upgrade" ? newMonthlyPrice - credit : 0, credit, newMonthlyPrice, currency: "USD" };
}
