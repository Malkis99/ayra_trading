import type { Account, RiskLimit, Trade } from "./types";
import { tradeDays } from "./trades-view";
import type { SortDir, TradeSortKey } from "./overview";

export const CORE_COLUMNS = ["actions", "date", "instrument", "direction", "result", "account"] as const;
export const EXTRA_COLUMNS = ["strategy", "process", "pnl", "fees", "returnPercent", "riskPercent", "riskAmount", "realizedR", "plannedRR", "outcome", "session", "rules", "mistakes"] as const;
export type ExtraColumn = typeof EXTRA_COLUMNS[number];
export type TradeColumn = typeof CORE_COLUMNS[number] | ExtraColumn;
export const DEFAULT_COLUMNS: ExtraColumn[] = ["strategy", "process"];
export function parseColumns(raw: string | null): ExtraColumn[] {
  try { const data: unknown = JSON.parse(raw ?? "null"); return Array.isArray(data) ? EXTRA_COLUMNS.filter(key => data.includes(key)) : [...DEFAULT_COLUMNS]; }
  catch { return [...DEFAULT_COLUMNS]; }
}
export const finiteNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
/** A plan contains a cap, not a target. The owner-approved 1% default never exceeds a finite non-negative percent cap. */
export function defaultRiskPercent(limit?: RiskLimit): number {
  return limit?.type === "percent" && finiteNumber(limit.value) && limit.value >= 0 ? Math.min(1, limit.value) : 1;
}
/** Account startBalance / prop initialBalance are not a per-trade capital snapshot. Never invent a money risk. */
export function realizedR(pnl: number | null | undefined, initialRisk: number | null | undefined): number | null {
  if (!finiteNumber(pnl) || !finiteNumber(initialRisk) || initialRisk <= 0) return null;
  const value = pnl / initialRisk;
  return finiteNumber(value) ? value : null;
}
export function plannedRR(trade: Pick<Trade, "direction" | "entryPrice" | "stopLoss" | "takeProfit">): number | null {
  const { entryPrice: entry, stopLoss: stop, takeProfit: target } = trade;
  if (!finiteNumber(entry) || !finiteNumber(stop) || !finiteNumber(target)) return null;
  const sign = trade.direction === "long" ? 1 : -1;
  const risk = (entry - stop) * sign, reward = (target - entry) * sign;
  const value = reward / risk;
  return risk > 0 && reward >= 0 && finiteNumber(value) ? value : null;
}
export type NumericColumn = "pnl" | "fees" | "riskPercent" | "riskAmount" | "realizedR" | "plannedRR";
export type ProfessionalSortKey = TradeSortKey | NumericColumn;
export function columnNumber(trade: Trade, column: NumericColumn): number | null {
  const value = column === "plannedRR" ? plannedRR(trade) : column === "realizedR" ? trade.status === "closed" ? trade.rMultiple : null : column === "pnl" ? trade.status === "closed" ? trade.pnlMoney : null : trade[column];
  if ((column === "riskPercent" || column === "riskAmount") && finiteNumber(value) && value < 0) return null;
  return finiteNumber(value) ? value : null;
}
const numericColumns: readonly string[] = ["pnl", "fees", "riskPercent", "riskAmount", "realizedR", "plannedRR"];
export function professionalTradeDays(trades: Trade[], tz: string, key: ProfessionalSortKey, dir: SortDir, unit: "R" | "money" | "percent", accounts: Account[]) {
  if (!numericColumns.includes(key)) return tradeDays(trades, tz, key as TradeSortKey, dir, unit, accounts);
  const money = key === "pnl" || key === "fees" || key === "riskAmount";
  return tradeDays(trades, tz, "date", "desc", unit, accounts).map(group => ({ ...group, trades: [...group.trades].sort((a, b) => {
    const x = columnNumber(a, key as NumericColumn), y = columnNumber(b, key as NumericColumn);
    const ax = accounts.find(account => account.id === a.accountId)?.currency, bx = accounts.find(account => account.id === b.accountId)?.currency;
    const xv = x !== null && (!money || Boolean(ax)), yv = y !== null && (!money || Boolean(bx));
    if (!xv || !yv) return xv ? -1 : yv ? 1 : a.id.localeCompare(b.id);
    return (money ? ax!.localeCompare(bx!) : 0) || (dir === "asc" ? 1 : -1) * (x! - y!) || a.id.localeCompare(b.id);
  }) }));
}
