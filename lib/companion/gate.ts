import { evaluateRisk } from "@/lib/journal/risk/engine";
import { dayForEntry } from "@/lib/journal/risk/daily";
import { assignedRisk } from "@/lib/journal/risk/model";
import type { RiskBundle, RiskRule, RiskState } from "@/lib/journal/risk/types";
import { getPhaseTrades, predictPreTradeUsage } from "@/lib/journal/prop";
import { accountBalance, dayLoss } from "@/lib/journal/trading-day";
import { plannedRR } from "@/lib/journal/professional-trades";
import type { Account, NoTradeReason, Strategy, Trade, TradeDirection, TradeSession, TradingPlan } from "@/lib/journal/types";
import { chosenBias } from "@/lib/journal/types";
import type { NewsStatus } from "./use-news";

/**
 * «Before the trade»: compares what the person is about to do with the person's OWN rules (risk system, prop limits,
 * strategy, day plan). It never says to enter, gives no direction, no levels and no signals; the decision stays with
 * the person. Not financial advice.
 */
export type GateState = "ok" | "no" | "warn" | "info";
export type GateId = "stop" | "stopSide" | "stopNoEntry" | "target" | "rr" | "risk" | "planRisk" | "planTrades" | "planLoss" | "setup" | "strategyRisk" | "session" | "system" | "prop" | "news" | "newsUnknown" | "newsLoading" | "bias" | "noPlan" | "rule" | "calm";
export interface GateRow {
  id: GateId;
  key: string;
  state: GateState;
  params: Record<string, string | number>;
}
export interface GateInput {
  account: Account;
  strategy: Strategy | null;
  instrument: string;
  direction: TradeDirection;
  entry?: number;
  stop?: number;
  target?: number;
  riskPercent?: number;
  /** Ticked conditions: strategy rules and manual rules of the risk system. */
  ticks: Record<string, boolean>;
  calm: boolean;
}
export interface GateContext {
  now: number;
  timezone: string;
  trades: Trade[];
  /** Trades opened today on this account. */
  tradesToday: number;
  bundle: RiskBundle | null;
  plan: TradingPlan | null;
  /** Main sessions open now. */
  sessions: TradeSession[];
  /** Minutes to (or after, negative) the nearest important event. */
  news: { title: string; minutes: number } | null;
  /** Anything but «ready»: the absence of news is not known. */
  newsStatus: NewsStatus;
}

const num = (v: number | undefined): v is number => typeof v === "number" && Number.isFinite(v);
export const NEWS_WINDOW = 30;

/** Money at stake, only when the account has a known starting balance. */
export function riskMoney(account: Account, trades: Trade[], percent?: number): number | undefined {
  const balance = accountBalance(account, trades);
  return balance !== null && balance > 0 && num(percent) && percent > 0 ? (balance * percent) / 100 : undefined;
}

/** In the London–New York overlap the session is the one the person's rule allows. */
export function sessionFor(open: TradeSession[], allowed?: readonly TradeSession[] | null): TradeSession {
  const names: TradeSession[] = open.includes("london") && open.includes("newyork") ? ["overlap", "newyork", "london"] : open.length ? open : ["other"];
  return names.find((s) => allowed?.includes(s)) ?? names[0];
}

/** Manual rules of the assigned risk system: the person ticks them. */
export const manualRules = (bundle: RiskBundle | null, accountId: string, now: number): RiskRule[] =>
  (bundle && assignedRisk(bundle, accountId, new Date(now).toISOString())?.version.rules.filter((r) => r.enabled && r.mode === "manual")) || [];

const SYSTEM_STATE: Record<RiskState, GateState | null> = { passed: "ok", violated: "no", pending: null, insufficient: "info", na: null };

export function checkGate(input: GateInput, ctx: GateContext): GateRow[] {
  const rows: GateRow[] = [];
  const add = (id: GateId, state: GateState, params: GateRow["params"] = {}, key: string = id) => rows.push({ id, key, state, params });
  const { account, strategy, entry, stop, target, riskPercent } = input;
  const at = new Date(ctx.now).toISOString();
  const instrument = input.instrument.trim().toUpperCase().replace(/\s+/g, "");
  const assigned = ctx.bundle ? assignedRisk(ctx.bundle, account.id, at) : null;
  const rules = (assigned?.version.rules ?? []).filter((r) => r.enabled);

  if (!num(stop)) add("stop", "no");
  else if (num(entry) && (input.direction === "long" ? stop >= entry : stop <= entry)) add("stopSide", "no");
  else {
    add("stop", "ok");
    if (!num(entry)) add("stopNoEntry", "info");
  }
  const rr = plannedRR({ direction: input.direction, entryPrice: entry, stopLoss: stop, takeProfit: target });
  if (rr !== null) {
    if (!rules.some((r) => r.kind === "minRR" && r.mode === "automatic")) add("rr", "info", { rr: Math.round(rr * 100) / 100 });
  } else if (!num(target)) add("target", "warn");

  if (!num(riskPercent) || riskPercent <= 0) add("risk", "no");
  else {
    const planCap = ctx.plan?.limits?.maxRiskPerTrade, own = strategy?.riskLimit;
    if (planCap?.type === "percent") add("planRisk", riskPercent > planCap.value ? "no" : "ok", { risk: riskPercent, max: planCap.value });
    if (own?.type === "percent") add("strategyRisk", riskPercent > own.value ? "no" : "ok", { risk: riskPercent, max: own.value });
  }
  const maxTrades = ctx.plan?.limits?.maxTrades;
  if (num(maxTrades) && maxTrades > 0) add("planTrades", ctx.tradesToday >= maxTrades ? "no" : "ok", { n: ctx.tradesToday, max: maxTrades });

  // the day's loss if this stop is hit, in the unit of the plan's own limit
  const loss = dayLoss(ctx.plan, ctx.trades, [account], ctx.timezone, new Date(ctx.now)), more = loss?.limit.type === "r" ? 1 : num(riskPercent) ? riskPercent * (loss?.scale ?? 1) : undefined;
  if (loss && loss.used !== null && num(more) && more > 0) {
    const after = loss.used + more;
    add("planLoss", after > loss.limit.value + 1e-9 ? "no" : "ok", { pct: Math.round((after / loss.limit.value) * 100) });
  }
  const setups = ctx.plan?.day?.setups ?? [];
  if (setups.length) add("setup", strategy && setups.includes(strategy.id) ? "ok" : "no", { name: strategy?.name ?? "" });

  const allowed = strategy?.allowedSessions;
  if (allowed?.length) {
    const session = sessionFor(ctx.sessions, allowed);
    add("session", allowed.includes(session) ? "ok" : "no", { session });
  }

  if (assigned && ctx.bundle) {
    const money = riskMoney(account, ctx.trades, riskPercent);
    for (const rule of rules.filter((r) => r.mode === "automatic")) {
      const trade: Trade = {
        id: "companion-check", accountId: account.id, instrument, direction: input.direction, status: "open", openedAt: at, entryPrice: entry, stopLoss: stop, takeProfit: target,
        riskPercent, riskAmount: money, result: "breakeven", strategyId: strategy?.id ?? null, session: sessionFor(ctx.sessions, rule.sessions ?? rule.scopeSessions), emotions: [], mistakes: [],
        verification: "unverified", source: "manual", createdAt: at, updatedAt: at, schemaVersion: 1,
      };
      const [check] = evaluateRisk({ ...assigned.version, rules: [rule] }, { account, trade, trades: ctx.trades, timezone: ctx.timezone, plan: ctx.plan, daily: dayForEntry(ctx.bundle, account.id, at) });
      const state = check && SYSTEM_STATE[check.state];
      if (state) add("system", state, { kind: rule.kind, name: rule.name, reason: check.reason }, `system:${rule.id}`);
    }
  }
  const usage = predictPreTradeUsage(account, account.propRules ? getPhaseTrades(ctx.trades, account.propRules, account.id) : [], riskMoney(account, ctx.trades, riskPercent) ?? 0, undefined, new Date(ctx.now));
  if (usage) add("prop", usage.worstStatus === "reached" ? "no" : usage.worstStatus === "close" ? "warn" : "ok", {
    pct: Math.round(usage.maxUsedPct),
    // the forecast is built from closed trades only (lib/journal/prop.ts)
    open: ctx.trades.filter((t) => t.accountId === account.id && t.status === "open").length,
  });

  if (ctx.news && Math.abs(ctx.news.minutes) <= NEWS_WINDOW) add("news", "no", { title: ctx.news.title, min: Math.abs(ctx.news.minutes), past: ctx.news.minutes < 0 ? 1 : 0 });
  if (ctx.newsStatus !== "ready") add(ctx.newsStatus === "unknown" ? "newsUnknown" : "newsLoading", "warn");

  if (!ctx.plan) add("noPlan", "warn");
  else if (instrument) {
    const bias = chosenBias(ctx.plan.bias).find((b) => b.instrument.toUpperCase() === instrument);
    const same = bias && (bias.direction === "neutral" || (bias.direction === "bullish") === (input.direction === "long"));
    add("bias", bias ? (same ? "ok" : "no") : "warn", { instrument }, bias ? "bias" : "biasNone");
  }
  for (const rule of strategy?.rules ?? []) add("rule", input.ticks[rule.id] ? "ok" : rule.weight === "required" ? "no" : "info", { text: rule.text }, `rule:${rule.id}`);
  for (const rule of rules.filter((r) => r.mode === "manual")) add("rule", input.ticks[rule.id] ? "ok" : "no", { text: rule.name, kind: rule.kind }, `rule:${rule.id}`);
  add("calm", input.calm ? "ok" : "no");
  return rows;
}

export const gateGaps = (rows: GateRow[]) => rows.filter((r) => r.state === "no");

/** The reason of a skipped trade for the journal, from the first thing that did not match. */
export function skipReason(rows: GateRow[]): NoTradeReason {
  const ids = new Set(gateGaps(rows).map((r) => r.id));
  if (ids.has("news")) return "news";
  if (["system", "prop", "planRisk", "planTrades", "planLoss", "strategyRisk", "risk"].some((i) => ids.has(i as GateId))) return "risk_limit";
  if (ids.has("session")) return "outside_session";
  if (ids.has("bias") || ids.has("setup")) return "plan_not_matching";
  if (ids.has("calm")) return "emotional_state";
  if (["rule", "stop", "stopSide"].some((i) => ids.has(i as GateId))) return "setup_incomplete";
  return "other";
}

/** «1,25» and «1.25» are the same number; anything else is not a number. */
export function parseNumber(raw: string): number | undefined {
  const v = raw.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(v)) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}
