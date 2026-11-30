import type { Account, Trade } from "./types";
import { calculateJournalAnalytics } from "./stats";
import { dayKeyInZone } from "@/lib/day-key";
export type DashboardUnit = "R" | "money" | "percent";
export const tradeInstant = (trade: Trade) => Date.parse(trade.closedAt || trade.openedAt || trade.createdAt);
/** Unknown result labels are not breakeven. Never silently complete an incomplete distribution. */
export function dashboardOutcomes(trades: Trade[]) {
  const rows=trades.filter(trade=>trade.status==="closed" && !trade.deletedAt);
  const wins=rows.filter(trade=>trade.result==="win").length,losses=rows.filter(trade=>trade.result==="loss").length,breakeven=rows.filter(trade=>trade.result==="breakeven").length;
  const unknown=rows.length-wins-losses-breakeven;
  return {total:rows.length,wins,losses,breakeven,unknown,winRate:rows.length && !unknown ? wins/rows.length : null};
}
export function dashboardTrades(trades: Trade[], filter: { account: string; period: string; verified: boolean; instrument: string }, now: Date, timezone: string) {
  const today = dayKeyInZone(now, timezone);
  return trades.filter(trade => {
    const at = tradeInstant(trade);
    if (trade.deletedAt || trade.status !== "closed" || !Number.isFinite(at) || at > now.getTime()) return false;
    if (filter.account !== "all" && trade.accountId !== filter.account) return false;
    if (filter.verified && trade.verification !== "verified") return false;
    if (!trade.instrument.toUpperCase().includes(filter.instrument.trim().toUpperCase())) return false;
    if (filter.period === "currentMonth") return dayKeyInZone(new Date(at), timezone).slice(0, 7) === today.slice(0, 7);
    const days = { "7d": 7, "30d": 30, "90d": 90 }[filter.period];
    return days === undefined || now.getTime() - at <= days * 86400000;
  });
}
/** Presentation guard only: the existing financial aggregators remain unchanged. */
export function completeResult(trades: Trade[], accounts: Account[], unit: DashboardUnit): boolean {
  if (!trades.length) return false;
  if (unit === "percent") {
    // Existing methodology: closed P&L / explicitly saved journal starting balance.
    // This is not a per-trade historical capital/risk snapshot or a cash-flow-adjusted return.
    const ids = new Set(trades.map(trade => trade.accountId));
    const base = accounts.find(account => account.id === trades[0].accountId)?.startBalance;
    return ids.size === 1 && typeof base === "number" && Number.isFinite(base) && base > 0 && completeResult(trades, accounts, "money");
  }
  if (unit === "R") return trades.every(trade => typeof trade.rMultiple === "number" && Number.isFinite(trade.rMultiple));
  const currencies = trades.map(trade => accounts.find(account => account.id === trade.accountId)?.currency);
  return currencies.every(Boolean) && new Set(currencies).size === 1 && trades.every(trade => typeof trade.pnlMoney === "number" && Number.isFinite(trade.pnlMoney));
}
export function dashboardResult(trades: Trade[], accounts: Account[], unit: DashboardUnit): number | null {
  if (!completeResult(trades, accounts, unit)) return null;
  const stats = calculateJournalAnalytics(trades, accounts);
  return unit === "R" ? stats.totalR : unit === "percent" ? stats.totalPnlPercent : stats.totalMoney;
}
export function executionEvidence(trades: Trade[]) {
  const scores = trades.flatMap(trade => typeof trade.processScore === "number" && Number.isFinite(trade.processScore) && trade.processScore >= 0 && trade.processScore <= 100 ? [trade.processScore] : []);
  // Explicit user checks only. NA/unanswered are not failures, and score is not checklist compliance.
  const checks = trades.flatMap(trade => Object.values(trade.ruleChecks || {})).filter(check => check === "passed" || check === "failed");
  const passed = checks.filter(check => check === "passed").length;
  return { avgScore: scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null, rated: scores.length, passed, assessed: checks.length, compliancePercent: checks.length ? Math.round(passed / checks.length * 100) : null };
}
