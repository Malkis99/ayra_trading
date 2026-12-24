import { isTradeReviewed } from "./backtest";
import { emptyDayReview } from "./checklist";
import { summarizeToday } from "./overview";
import { getLocalDateString } from "./stats";
import type { Account, DayReview, DayStatus, RiskLimit, Trade, TradingDay, TradingPlan } from "./types";

/**
 * The course of the trading day over the person's own records (docs/companion-02.md): its status, what is prepared, how
 * much of the day's limits is used and which trades still lack something. Pure rules, no advice and no signals.
 */
export const FOCUS_TEXT = 200, SETUPS = 8, LESSON_TEXT = 300;
/** So many losses in a row are worth a soft word. */
export const STREAK_FROM = 2;
/** The same share of a limit from which the companion speaks (lib/companion/nudges.ts). */
export const LIMIT_FROM = 70;

/** What the person set last; completing the day in the Journal closes it too. */
export function dayStatus(plan: TradingPlan | null | undefined): DayStatus | null {
  const day = plan?.day, done = plan?.review?.completedAt;
  if (done && (!day || Date.parse(done) > Date.parse(day.changedAt))) return "closed";
  return day?.status ?? null;
}
const change = (plan: TradingPlan, patch: Partial<TradingDay>, now: Date): TradingPlan => ({ ...plan, day: { ...(plan.day ?? { status: dayStatus(plan) ?? "prep", changedAt: now.toISOString() }), ...patch } });

/** Closing is also «Complete day» of the Journal once something is written about the day; an earlier completion stays. */
export function setDayStatus(plan: TradingPlan, status: DayStatus, now: Date = new Date()): TradingPlan {
  // the person's last choice wins also when the clock was set back after the day had been completed
  const at = new Date(Math.max(now.getTime(), Date.parse(plan.review?.completedAt ?? "") || 0)).toISOString();
  const next = change(plan, { status, changedAt: at }, now), r = next.review;
  return status === "closed" && r && !r.completedAt && (r.followedPlanConfirmedAt || r.lesson?.trim()) ? { ...next, review: { ...r, completedAt: now.toISOString() } } : next;
}
export const setFocus = (plan: TradingPlan, focus: string, now: Date = new Date()) => change(plan, { focus: focus.trim().slice(0, FOCUS_TEXT) }, now);
export function toggleSetup(plan: TradingPlan, id: string, now: Date = new Date()): TradingPlan | null {
  const setups = plan.day?.setups ?? [], on = setups.includes(id);
  return !on && setups.length >= SETUPS ? null : change(plan, { setups: on ? setups.filter((s) => s !== id) : [...setups, id] }, now);
}
export const checkOpen = (plan: TradingPlan, now: Date = new Date()) => change(plan, { openCheckedAt: now.toISOString() }, now);
/**
 * Keeps the companion's own part of the plan within its size when a record from outside carries more. Applied at the next
 * change, never as a validation error: that would close the person's whole plan because of one long line.
 */
export function trimDay(plan: TradingPlan): TradingPlan {
  const d = plan.day;
  if (!d || ((d.focus?.length ?? 0) <= FOCUS_TEXT && (d.setups?.length ?? 0) <= SETUPS)) return plan;
  return { ...plan, day: { ...d, ...(d.focus && { focus: d.focus.slice(0, FOCUS_TEXT) }), ...(d.setups && { setups: d.setups.slice(0, SETUPS) }) } };
}
const review = (plan: TradingPlan, patch: Partial<DayReview>): TradingPlan => ({ ...plan, review: { ...(plan.review ?? emptyDayReview()), ...patch } });
export const setFollowed = (plan: TradingPlan, followedPlan: DayReview["followedPlan"], now: Date = new Date()) => review(plan, { followedPlan, followedPlanConfirmedAt: now.toISOString() });
export const setLesson = (plan: TradingPlan, lesson: string) => review(plan, { lesson: lesson.trim().slice(0, LESSON_TEXT) });

/** The Journal counts a trade on the day it was opened. */
export const tradesOf = (trades: Trade[], date: string, timezone: string | undefined) => trades.filter((t) => getLocalDateString(new Date(t.openedAt), timezone) === date);
/** Everything the day is about: opened or closed on it. */
export const dayTrades = (trades: Trade[], date: string, timezone: string | undefined) =>
  trades.filter((t) => getLocalDateString(new Date(t.openedAt), timezone) === date || (!!t.closedAt && getLocalDateString(new Date(t.closedAt), timezone) === date));

/** Money of the account now, when its starting balance is known. */
export function accountBalance(account: Account, trades: Trade[]): number | null {
  const start = account.propRules?.initialBalance ?? account.startBalance;
  if (typeof start !== "number" || !Number.isFinite(start) || start <= 0) return null;
  return start + trades.reduce((sum, t) => sum + (t.accountId === account.id && t.status === "closed" ? t.pnlMoney ?? 0 : 0), 0);
}

export interface DayLoss {
  /** The loss limit of the day plan. */
  limit: RiskLimit;
  /** Lost today in the unit of the limit, 0 on a positive day; null: the balance of no account is known. */
  used: number | null;
  /** Used share of the limit, percent. */
  pct: number | null;
  /** The balance now against the start of the day (limit in percent, one account): brings a risk to the same base. */
  scale: number;
  /** Limit in R only: lost today on trades opened earlier. The Journal counts R by the day of opening, so it is said apart. */
  carried: number;
}
const closedOn = (t: Trade, date: string, timezone: string | undefined) => t.status === "closed" && getLocalDateString(new Date(t.closedAt ?? t.openedAt), timezone) === date;
/**
 * The day's loss against the plan. In percent: the money of the trades closed today, whenever they were opened, as in the
 * daily limit of a prop account; the account that lost the most. In R it is the Journal's own «Today».
 */
export function dayLoss(plan: TradingPlan | null, trades: Trade[], accounts: Account[], timezone: string | undefined, now: Date): DayLoss | null {
  const limit = plan?.limits?.maxDailyLoss;
  if (!limit || !(limit.value > 0)) return null;
  const date = getLocalDateString(now, timezone), today = trades.filter((t) => closedOn(t, date, timezone));
  let used: number | null = null, scale = 1, carried = 0;
  if (limit.type === "r") {
    used = summarizeToday(trades, plan, timezone as string, now).usedR;
    const opened = new Set(tradesOf(trades, date, timezone));
    carried = Math.max(0, -today.reduce((sum, t) => sum + (opened.has(t) ? 0 : t.rMultiple ?? 0), 0));
  } else {
    for (const a of accounts) {
      const balance = accountBalance(a, trades), net = today.reduce((sum, t) => sum + (t.accountId === a.id ? t.pnlMoney ?? 0 : 0), 0);
      if (balance === null || balance - net <= 0) continue;
      const lost = Math.max(0, (-net / (balance - net)) * 100);
      if (used === null || lost > used) { used = lost; scale = balance / (balance - net); }
    }
  }
  return { limit, used, pct: used === null ? null : (used / limit.value) * 100, scale, carried };
}

/** Losses in a row at the end of the day's closed trades. */
export function lossStreak(trades: Trade[], date: string, timezone: string | undefined): number {
  const closed = trades.filter((t) => t.status === "closed" && !!t.closedAt && getLocalDateString(new Date(t.closedAt), timezone) === date).sort((a, b) => Date.parse(b.closedAt!) - Date.parse(a.closedAt!));
  const end = closed.findIndex((t) => t.result !== "loss");
  return end < 0 ? closed.length : end;
}

export const GAPS = ["reason", "stop", "risk", "result", "feeling"] as const;
export type TradeGap = (typeof GAPS)[number];
/** What is not written about a trade yet: the reason of the entry, the stop, the risk, the result, an emotion or a mistake. */
export function tradeGaps(t: Trade): TradeGap[] {
  const has: Record<TradeGap, boolean> = {
    reason: !!t.entryReason?.trim(), stop: typeof t.stopLoss === "number", risk: typeof t.riskAmount === "number" || typeof t.riskPercent === "number",
    result: t.status === "open" || typeof t.pnlMoney === "number" || typeof t.rMultiple === "number", feeling: t.status === "open" || isTradeReviewed(t) || t.emotions.length > 0 || t.mistakes.length > 0,
  };
  return GAPS.filter((g) => !has[g]);
}

export const READY_STEPS = ["news", "limits", "open", "focus", "checklist"] as const;
export type ReadyStep = (typeof READY_STEPS)[number];
/** The steps before the session. News and limits are the standard items of the same checklist, never a second tick. */
export function readiness(plan: TradingPlan | null, openTrades: number): Record<ReadyStep, boolean> {
  const ticked = (key: string) => !!plan?.checklist.some((i) => i.key === key && i.done);
  return {
    news: ticked("events_checked"), limits: ticked("risk_limits_checked"), open: openTrades === 0 || !!plan?.day?.openCheckedAt,
    focus: !!plan?.day?.focus || !!plan?.day?.setups?.length, checklist: !!plan?.checklist.length && plan.checklist.every((i) => i.done),
  };
}
/** The last conclusion written before this day. */
export function lastLesson(plans: TradingPlan[], date: string): { date: string; text: string } | null {
  const found = plans.filter((p) => p.date < date && !p.deletedAt && typeof p.review?.lesson === "string" && p.review.lesson.trim()).sort((a, b) => b.date.localeCompare(a.date))[0];
  return found ? { date: found.date, text: found.review!.lesson!.trim() } : null;
}
