import type { Account, Trade, TradingPlan } from "../types";
import { dayKeyInZone, addDaysToKey } from "@/lib/day-key";
import { plannedRR } from "../professional-trades";
import { calculateJournalAnalytics } from "../stats";
import type { RiskCheck, RiskDay, RiskReason, RiskRule, RiskVersion } from "./types";
import { validateRiskRule } from "./model";

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const timestamp = (value: unknown): value is string => typeof value === "string" && Number.isFinite(Date.parse(value));
export interface RiskContext { account: Account; trade: Trade; trades: Trade[]; timezone: string; plan?: TradingPlan | null; daily?:RiskDay; }
/** Pure entry-time check. No storage, reward, network, trade mutation or broker blocking. */
function checkBaseRule(rule: RiskRule, context: RiskContext): RiskCheck {
  const result = (state: RiskCheck["state"], reason: RiskReason, actual?: number, limit = rule.value, evidence?: Record<string, unknown>): RiskCheck => ({ ruleId: rule.id, state, reason, ...(actual === undefined ? {} : { actual }), ...(limit === undefined ? {} : { limit }), ...(rule.unit ? { unit: rule.unit } : {}), ...(evidence ? { evidence } : {}) });
  try { validateRiskRule(rule); } catch { return result("insufficient", "invalid"); }
  if (!rule.enabled) return result("na", "disabled");
  const { account, trade, timezone } = context;
  if (trade.accountId !== account.id || !trade.id || trade.deletedAt) return result("na", "scope");
  if (!timestamp(trade.openedAt)) return result("insufficient", "missingDate");
  try { new Intl.DateTimeFormat("en", { timeZone: timezone }).format(new Date(trade.openedAt)); } catch { return result("insufficient", "invalid"); }
  if (rule.scopeSessions?.length) {
    if (!trade.session) return result("insufficient", "missingSession");
    if (!rule.scopeSessions.includes(trade.session)) return result("na", "scope");
  }
  if (rule.kind === "instrumentRisk" && trade.instrument.trim().toUpperCase() !== rule.instrument!.trim().toUpperCase()) return result("na", "scope");
  if (rule.mode === "manual") return result("pending", "manual");
  const source = context.trades.filter(row => row.accountId === account.id && !row.deletedAt);
  if (new Set(source.map(row => row.id)).size !== source.length) return result("insufficient", "duplicate");
  if (source.some(row => !timestamp(row.openedAt) || !["open", "closed"].includes(row.status))) return result("insufficient", "missingDate");
  const at = Date.parse(trade.openedAt);
  const rows = [...source.filter(row => row.id !== trade.id), trade].filter(row => Date.parse(row.openedAt) <= at);
  const day = dayKeyInZone(new Date(at), timezone);
  const weekday = new Date(day + "T12:00:00Z").getUTCDay();
  const monday = addDaysToKey(day, -((weekday + 6) % 7));
  // Binary floating point is not evidence of a financial breach (e.g. 0.1 + 0.2 versus 0.3).
  // Retain exact recorded inputs and actual sum; tolerate only machine representation error, not a business margin.
  const cap = (actual: number, limit = rule.value!, evidence?: Record<string, unknown>) => finite(actual) && finite(limit) && Math.abs(actual)<=Number.MAX_SAFE_INTEGER && Math.abs(limit)<=Number.MAX_SAFE_INTEGER ? result(actual-limit > Number.EPSILON*Math.max(1,Math.abs(actual),Math.abs(limit))*8 ? "violated" : "passed", "checked", actual, limit, evidence) : result("insufficient", "invalid");
  if (rule.kind === "tradeRisk" || rule.kind === "instrumentRisk") {
    const actual = rule.unit === "percent" ? trade.riskPercent : trade.riskAmount;
    if (!finite(actual) || actual < 0) return result("insufficient", "missingRisk");
    return cap(actual, rule.value, { currency: account.currency, basis: rule.unit === "percent" ? "storedRiskPercent" : "storedInitialRiskAmount" });
  }
  if (rule.kind === "dailyTrades") {
    const count = rows.filter(row => dayKeyInZone(new Date(row.openedAt), timezone) === day).length;
    return cap(count, rule.value, { day, timezone });
  }
  if (rule.kind === "dailyRisk" || rule.kind === "weeklyRisk") {
    const selected = rows.filter(row => { const key = dayKeyInZone(new Date(row.openedAt), timezone); return rule.kind === "dailyRisk" ? key === day : key >= monday && key <= day; });
    if (selected.some(row => !finite(row.riskAmount) || row.riskAmount < 0)) return result("insufficient", "missingRisk");
    return cap(selected.reduce((sum, row) => sum + row.riskAmount!, 0), rule.value, { from: rule.kind === "dailyRisk" ? day : monday, through: day, timezone, currency: account.currency, basis: "sumInitialPlannedRisk", count: selected.length });
  }
  if (rule.kind === "openRisk" || rule.kind === "openPositions") {
    if (rows.some(row => row.id !== trade.id && row.status === "closed" && (!timestamp(row.closedAt)||Date.parse(row.closedAt)<Date.parse(row.openedAt)))) return result("insufficient", "missingDate");
    const open = rows.filter(row => row.id === trade.id || row.status === "open" || Date.parse(row.closedAt!) > at);
    if (rule.kind === "openPositions") return cap(open.length, rule.value, { basis: "journalOpenRecords", at: trade.openedAt });
    if (open.some(row => !finite(row.riskAmount) || row.riskAmount < 0)) return result("insufficient", "missingRisk");
    return cap(open.reduce((sum, row) => sum + row.riskAmount!, 0), rule.value, { basis: "journalOpenInitialRisk", currency: account.currency });
  }
  if (rule.kind === "minRR") {
    const rr = plannedRR(trade);
    if (rr === null) return result("insufficient", "missingPrices");
    return result(rr < rule.value! ? "violated" : "passed", "checked", rr, rule.value, { basis: "storedPriceDistances", entry: trade.entryPrice, stop: trade.stopLoss, target: trade.takeProfit });
  }
  if (rule.kind === "sessions") return trade.session ? result(rule.sessions!.includes(trade.session) ? "passed" : "violated", "checked", undefined, undefined, { session: trade.session }) : result("insufficient", "missingSession");
  if (rule.kind === "weekdays") return result(rule.weekdays!.includes(weekday) ? "passed" : "violated", "checked", weekday, undefined, { day, timezone });
  if (rule.kind === "strategy") return trade.strategyId ? result(rule.strategyIds!.includes(trade.strategyId) ? "passed" : "violated", "checked", undefined, undefined, { strategyId: trade.strategyId, strategyVersion: trade.strategyVersion ?? null }) : result("insufficient", "missingStrategy");
  if (rule.kind === "exposure") return result("insufficient", "unsupportedExposure");
  const prior = rows.filter(row => row.id !== trade.id && row.status === "closed");
  if (prior.some(row => !timestamp(row.closedAt) || Date.parse(row.closedAt) < Date.parse(row.openedAt))) return result("insufficient", "missingDate");
  const closed = prior.filter(row => Date.parse(row.closedAt!) <= at).sort((a,b) => Date.parse(b.closedAt!) - Date.parse(a.closedAt!) || a.id.localeCompare(b.id));
  if (rule.kind === "pauseAfterSL") {
    const stop = closed.find(row => row.outcome === "sl");
    // A journal loss without an explicit exit reason does not prove that no Stop Loss occurred.
    if (closed.some(row => !row.outcome && (!finite(row.pnlMoney) || row.pnlMoney < 0) && (!stop || Date.parse(row.closedAt!) > Date.parse(stop.closedAt!)))) return result("insufficient", "missingPnl");
    const elapsed = stop ? (at - Date.parse(stop.closedAt!)) / 60000 : null;
    return elapsed === null ? result("passed", "checked", undefined, rule.value, { basis: "recordedStopLossesOnly", count: closed.length }) : result(elapsed < rule.value! ? "violated" : "passed", "checked", elapsed, rule.value, { stopTradeId: stop!.id });
  }
  if (closed.some(row => !finite(row.pnlMoney))) return result("insufficient", "missingPnl");
  if (rule.kind === "lossStreak" || rule.kind === "lossStop") {
    if (rule.kind === "lossStreak" && new Set(closed.map(row => row.closedAt)).size !== closed.length) return result("insufficient", "missingDate");
    let streak = 0;
    for (const row of closed) { if (row.pnlMoney! >= 0) break; streak++; }
    const actual = rule.kind === "lossStop" ? closed.filter(row => dayKeyInZone(new Date(row.closedAt!), timezone) === day && row.pnlMoney! < 0).length : streak;
    return result(actual >= rule.value! ? "violated" : "passed", "checked", actual, rule.value, { basis: "priorClosedNetPnl", breakevenBreaksStreak: true });
  }
  if (rule.kind === "drawdown") {
    if (new Set(closed.map(row => row.closedAt)).size !== closed.length) return result("insufficient", "missingDate");
    const metric = calculateJournalAnalytics(closed.map(row => ({...row,openedAt:row.closedAt!})), [account], { timeZone: timezone }).maxDrawdownMoney;
    return metric === null ? result("insufficient", "missingPnl") : cap(metric, rule.value, { basis: "historicalClosedNetPnlPeakToTrough", currency: account.currency, count: closed.length });
  }
  return result("insufficient", "invalid");
}
export function checkRiskRule(rule:RiskRule,context:RiskContext):RiskCheck{
 const daily=context.daily,override=daily?.overrides[rule.id];
 let compatible=false;
 try{compatible=!!daily&&daily.accountId===context.account.id&&daily.accountId===context.trade.accountId&&Date.parse(daily.effectiveAt)<=Date.parse(context.trade.openedAt)&&dayKeyInZone(new Date(context.trade.openedAt),daily.timezone)===daily.date;}catch{/* unknown dates do not activate daily caps */}
 const eligible=compatible&&override&&rule.enabled&&rule.mode==="automatic"&&["tradeRisk","dailyRisk","dailyTrades","minRR"].includes(rule.kind)&&override.unit===rule.unit&&finite(override.value)&&override.value>=0&&override.value<=Number.MAX_SAFE_INTEGER&&(rule.kind!=="dailyTrades"||Number.isSafeInteger(override.value))&&finite(rule.value);
 if(eligible&&rule.unit==="money"&&daily!.currency!==context.account.currency)return{ruleId:rule.id,state:"insufficient",reason:"incomparableCurrency",unit:rule.unit,evidence:{currency:context.account.currency,dayCurrency:daily!.currency,limitSource:"day"}};
 const value=eligible?(rule.kind==="minRR"?Math.max(rule.value!,override.value):Math.min(rule.value!,override.value)):rule.value;
 const result=checkBaseRule({...rule,value},{...context,timezone:compatible?daily!.timezone:context.timezone});
 return {...result,evidence:{...result.evidence,systemLimit:rule.value??null,dayLimit:eligible?override.value:null,dayId:compatible?daily?.id??null:null,limitSource:eligible&&value!==rule.value?"day":"system"}};
}
export const evaluateRisk = (version: RiskVersion, context: RiskContext) => version.rules.map(rule => checkRiskRule(rule, {...context,daily:context.daily?.versionId===version.id?context.daily:undefined}));
