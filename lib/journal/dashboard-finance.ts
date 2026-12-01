import type { Account, Trade } from "./types";
import { tradeInstant, type DashboardUnit } from "./dashboard";
import { dayKeyInZone } from "@/lib/day-key";
import { dashboardCapital, type DashboardCapital } from "./dashboard-capital";

export type FinanceReason = "none" | "no-trades" | "missing-values" | "mixed-currency" | "missing-currency" | "percent-base" | "invalid-values";
export interface FinanceBasis extends DashboardCapital { currency: string | null; currencyReason: "none" | "mixed-currency" | "missing-currency"; accountId?: string }
export interface FinancePoint { id?: string; date: string; value: number | null; gap: boolean }
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const sum = (values: number[]): number | null => { const total = values.reduce((a,b)=>a+b,0); return Number.isFinite(total) ? total : null; };
const closed = (trades: Trade[]) => trades.filter(trade=>!trade.deletedAt && trade.status === "closed" && Number.isFinite(tradeInstant(trade)));

/** One selection-wide basis. Calendar subgroups inherit it, never invent their own percent denominator. */
export function financeBasis(trades: Trade[], accounts: Account[], selectedAccount?: string): FinanceBasis {
  const rows=closed(trades), currencies=rows.map(trade=>accounts.find(account=>account.id===trade.accountId)?.currency);
  const unique=new Set(currencies);
  const currencyReason=currencies.some(value=>!value) ? "missing-currency" : unique.size>1 ? "mixed-currency" : "none";
  const ids=new Set(rows.map(trade=>trade.accountId));
  const accountId=ids.size===1 ? rows[0].accountId : !rows.length ? selectedAccount : undefined;
  const capital=ids.size>1 ? {capital:null,capitalIssue:"multiple-accounts" as const} : dashboardCapital(accounts.find(account=>account.id===accountId),rows);
  return { currency:currencyReason==="none" ? currencies[0] ?? accounts.find(account=>account.id===accountId)?.currency ?? null : null, currencyReason, accountId, ...capital };
}
export function financeTradeValue(trade: Trade, unit: DashboardUnit, basis: FinanceBasis): number | null {
  if(unit==="R") return finite(trade.rMultiple) ? trade.rMultiple : null;
  if(basis.currencyReason!=="none" || !basis.currency || !finite(trade.pnlMoney)) return null;
  if(unit==="money") return trade.pnlMoney;
  if(basis.capital===null) return null;
  const value=trade.pnlMoney/basis.capital*100;
  return Number.isFinite(value) ? value : null;
}

/** PF basis is selection-dependent, NOT unit-dependent. Complete comparable money first, then complete R.
 * No-loss denominator is explicitly undefined; it is not manufactured as 0 or a capped 3.
 */
export function dashboardProfitFactor(trades: Trade[], accounts: Account[]) {
  const rows=closed(trades), basis=financeBasis(rows,accounts);
  const money=rows.map(trade=>financeTradeValue(trade,"money",basis));
  const risk=rows.map(trade=>financeTradeValue(trade,"R",basis));
  const mode=rows.length && money.every(finite) ? "money" : rows.length && risk.every(finite) ? "R" : null;
  const values=(mode==="money" ? money : mode==="R" ? risk : []).filter(finite);
  const profit=sum(values.filter(value=>value>0)), loss=sum(values.filter(value=>value<0).map(value=>-value));
  const valid=mode!==null && profit!==null && loss!==null;
  const value=valid && loss>0 ? profit/loss : null;
  return { basis:mode, currency:mode==="money" ? basis.currency : null, value:finite(value) ? value : null,
    state:!valid ? "unavailable" as const : loss===0 ? profit>0 ? "no-losses" as const : "zero-only" as const : finite(value) ? "ready" as const : "unavailable" as const };
}

/** Dashboard-only read projection. Partial sums always carry known/total and series breaks.
 * Original records, shared Reports aggregators and stored financial semantics are untouched.
 */
export function dashboardFinance(trades: Trade[], accounts: Account[], unit: DashboardUnit, timezone="UTC", inheritedBasis?: FinanceBasis) {
  const rows=closed(trades).sort((a,b)=>tradeInstant(a)-tradeInstant(b)), basis=inheritedBasis ?? financeBasis(rows,accounts);
  const values=rows.map(trade=>financeTradeValue(trade,unit,basis)), known=values.filter(finite), total=rows.length;
  const blocked=unit!=="R" && basis.currencyReason!=="none" ? basis.currencyReason : unit==="percent" && basis.capital===null ? "percent-base" : null;
  const result=known.length ? sum(known) : null;
  const reason: FinanceReason=!total ? "no-trades" : blocked ?? (known.length && result===null ? "invalid-values" : known.length<total ? "missing-values" : "none");
  const positive=known.filter(value=>value>0), negative=known.filter(value=>value<0);
  const avg=(items:number[])=>{const total=sum(items);return items.length && total!==null ? total/items.length : null;};
  let running=0, gap=false, invalid=false;
  const points: FinancePoint[]=total ? [{date:dayKeyInZone(new Date(tradeInstant(rows[0])),timezone),value:0,gap:false}] : [];
  rows.forEach((trade,index)=>{
    const value=values[index];
    if(value===null){points.push({id:trade.id,date:dayKeyInZone(new Date(tradeInstant(trade)),timezone),value:null,gap:true});gap=true;return;}
    running+=value; if(!Number.isFinite(running)) invalid=true;
    points.push({id:trade.id,date:dayKeyInZone(new Date(tradeInstant(trade)),timezone),value:invalid ? null : running,gap});gap=false;
  });
  const avgWin=avg(positive), avgLoss=avg(negative);
  const payoff=avgWin!==null && avgLoss!==null ? avgWin/Math.abs(avgLoss) : null;
  return { unit, basis, total, known:known.length, missing:total-known.length, result, partial:known.length>0&&known.length<total,
    reason, values, points, avgWin, avgLoss, payoffRatio:finite(payoff) ? payoff : null, factor:dashboardProfitFactor(rows,accounts) };
}
export type DashboardFinance = ReturnType<typeof dashboardFinance>;
export function formatFinance(value: number | null, unit: DashboardUnit, currency: string | null, lang: string): string {
  if(!finite(value)) return "—";
  const prefix=value>0 ? "+" : "";
  if(unit==="R") return `${prefix}${value.toFixed(2)} R`;
  if(unit==="percent") return `${prefix}${value.toFixed(2)}%`;
  if(!currency) return "—";
  try { return prefix+new Intl.NumberFormat(lang,{style:"currency",currency,minimumFractionDigits:2,maximumFractionDigits:2}).format(value); }
  catch { return prefix+new Intl.NumberFormat(lang,{minimumFractionDigits:2,maximumFractionDigits:2}).format(value)+" "+currency; }
}
