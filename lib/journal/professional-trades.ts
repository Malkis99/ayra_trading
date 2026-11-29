import type { Account, RiskLimit, Trade } from "./types";
import { tradeDays } from "./trades-view";
import type { SortDir, TradeSortKey } from "./overview";

export const CORE_COLUMNS = ["actions", "date", "account", "instrument", "direction"] as const;
export const EXTRA_COLUMNS = ["result", "strategy", "process", "pnl", "fees", "returnPercent", "riskPercent", "riskAmount", "realizedR", "plannedRR", "outcome", "session", "rules", "mistakes"] as const;
export type ExtraColumn = typeof EXTRA_COLUMNS[number];
export type TradeColumn = typeof CORE_COLUMNS[number] | ExtraColumn;
export const DEFAULT_COLUMNS: ExtraColumn[] = ["pnl", "fees", "returnPercent", "riskPercent", "realizedR", "outcome", "session", "strategy", "rules", "mistakes"];
export const DEFAULT_COLUMN_ORDER: TradeColumn[] = [...CORE_COLUMNS, ...DEFAULT_COLUMNS];
const LEGACY_ORDER: TradeColumn[] = ["actions", "date", "instrument", "direction", "result", "strategy", "process", "account", ...EXTRA_COLUMNS.filter(key => !["result", "strategy", "process"].includes(key))];
const allowed = [...CORE_COLUMNS, ...EXTRA_COLUMNS] as readonly string[];
/** Old arrays keep their exact historical layout. A v2 object adds ordering without resetting old preferences. */
export function columnPreferences(raw: string | null): { visible: ExtraColumn[]; order: TradeColumn[] } {
  try {
    const data: unknown = JSON.parse(raw ?? "null");
    if (Array.isArray(data)) {
      const visible = EXTRA_COLUMNS.filter(key => key === "result" || data.includes(key));
      return { visible, order: LEGACY_ORDER };
    }
    if (data && typeof data === "object" && "version" in data && data.version === 2 && "visible" in data && Array.isArray(data.visible) && "order" in data && Array.isArray(data.order)) {
      const visible = EXTRA_COLUMNS.filter(key => (data.visible as unknown[]).includes(key));
      const order = [...new Set(data.order.filter((key): key is TradeColumn => typeof key === "string" && allowed.includes(key)))];
      return { visible, order: [...order, ...allowed.filter(key => !order.includes(key as TradeColumn)) as TradeColumn[]] };
    }
  } catch {}
  return { visible: [...DEFAULT_COLUMNS], order: [...DEFAULT_COLUMN_ORDER, ...EXTRA_COLUMNS.filter(key => !DEFAULT_COLUMNS.includes(key))] };
}
export function parseColumns(raw: string | null): ExtraColumn[] { return columnPreferences(raw).visible; }
/** Swap visible neighbours only, keeping hidden columns in their existing slots. */
export function moveVisibleColumn(order: TradeColumn[], visible: TradeColumn[], column: TradeColumn, delta: -1 | 1): TradeColumn[] {
  const neighbour = visible[visible.indexOf(column) + delta];
  if (!neighbour || neighbour === "actions" || column === "actions") return order;
  const next = [...order], index = next.indexOf(column), target = next.indexOf(neighbour);
  if (index < 0 || target < 0) return order;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
export function mistakeCountText(count: number, template: string, lang: string): string {
  const forms = template.split("|"); const last = count % 10, teen = count % 100;
  const index = lang === "ru" ? last === 1 && teen !== 11 ? 0 : last >= 2 && last <= 4 && (teen < 12 || teen > 14) ? 1 : 2 : count === 1 ? 0 : 1;
  return forms[index].replace("{count}", String(count));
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
