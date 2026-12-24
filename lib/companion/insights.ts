import { addDaysToKey, mondayOfKey, weekdayOfKey } from "@/lib/day-key";
import { resultDay, sumR } from "@/lib/journal/overview";
import { getLocalDateString } from "@/lib/journal/stats";
import { dayStatus, tradeGaps } from "@/lib/journal/trading-day";
import type { DayReview, Trade, TradingPlan, WeekPlan } from "@/lib/journal/types";

/**
 * What repeats in the person's own trades and the sum of a week (docs/companion-05.md). Only counting over the Journal's
 * records: no AI, no forecast, no signals. A difference is shown only when there are enough trades on both sides and it
 * stands out from the usual spread of results.
 */
export const PATTERN_DAYS = 90;
/** Trades needed on each side of a comparison, and those from which it is called steady. */
export const MIN_GROUP = 8, STEADY_GROUP = 20;
/** The smallest difference of the averages worth a word, in R, and how far it must stand out from the spread. */
export const MIN_GAP = 0.3, MIN_SCORE = 1.5, STEADY_SCORE = 2;
/** «After losses»: so many in a row on the same day. «Late»: trades of a day beyond this number. */
export const AFTER_LOSSES = 2, LATE_AFTER = 3;

export const PATTERN_KINDS = ["session", "weekday", "instrument", "strategy", "direction", "mistake", "emotion", "afterLosses", "late", "plan"] as const;
export type PatternKind = (typeof PATTERN_KINDS)[number];
export interface Pattern {
  kind: PatternKind;
  /** Session, weekday (0 = Monday, as `weekdayOfKey`), instrument, id of a strategy, mistake or emotion; empty for the rest. */
  key: string;
  n: number;
  avg: number;
  total: number;
  /** The other trades of the same comparison. */
  restN: number;
  restAvg: number;
  /** avg − restAvg */
  gap: number;
  steady: boolean;
}
export interface Patterns {
  found: Pattern[];
  /** Closed trades with a result in R that were compared, and those without it. */
  n: number;
  unknown: number;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const spread = (xs: number[], m: number) => xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1);

function compare(kind: PatternKind, key: string, group: number[], rest: number[]): (Pattern & { score: number }) | null {
  if (group.length < MIN_GROUP || rest.length < MIN_GROUP) return null;
  const avg = mean(group), restAvg = mean(rest), gap = avg - restAvg;
  const error = Math.sqrt(spread(group, avg) / group.length + spread(rest, restAvg) / rest.length), score = error > 0 ? Math.abs(gap) / error : Infinity;
  if (Math.abs(gap) < MIN_GAP || score < MIN_SCORE) return null;
  return { kind, key, n: group.length, avg, total: avg * group.length, restN: rest.length, restAvg, gap, steady: score >= STEADY_SCORE && Math.min(group.length, rest.length) >= STEADY_GROUP, score };
}

/** Trades opened when the last results of that day were `AFTER_LOSSES` losses in a row or more, and the late ones. */
function courseOfDay(all: Trade[], zone: string | undefined): { afterLosses: Set<string>; late: Set<string> } {
  const days = new Map<string, Trade[]>(), afterLosses = new Set<string>(), late = new Set<string>();
  for (const t of all) {
    const day = getLocalDateString(t.openedAt, zone);
    days.set(day, [...(days.get(day) ?? []), t]);
  }
  for (const list of days.values()) {
    const opened = [...list].sort((a, b) => Date.parse(a.openedAt) - Date.parse(b.openedAt)), closed = list.filter((t) => t.status === "closed" && t.closedAt).sort((a, b) => Date.parse(a.closedAt!) - Date.parse(b.closedAt!));
    opened.forEach((t, i) => {
      if (i >= LATE_AFTER) late.add(t.id);
      let row = 0;
      for (const x of closed) {
        if (x.id === t.id || Date.parse(x.closedAt!) > Date.parse(t.openedAt)) continue;
        row = x.result === "loss" ? row + 1 : 0;
      }
      if (row >= AFTER_LOSSES) afterLosses.add(t.id);
    });
  }
  return { afterLosses, late };
}

export function findPatterns(trades: Trade[], plans: TradingPlan[], zone: string | undefined, now: number): Patterns {
  const from = now - PATTERN_DAYS * 86_400_000;
  const closed = trades.filter((t) => t.status === "closed" && !t.deletedAt && Date.parse(t.closedAt || t.openedAt) >= from && Date.parse(t.closedAt || t.openedAt) <= now);
  const rows = closed.filter((t) => typeof t.rMultiple === "number" && Number.isFinite(t.rMultiple)), found: (Pattern & { score: number })[] = [];
  /** `keys` gives the groups of a trade; null: the trade says nothing about this comparison and is on neither side. */
  const split = (kind: PatternKind, keys: (t: Trade) => string[] | null) => {
    const known = rows.flatMap((t) => { const k = keys(t); return k ? [{ r: t.rMultiple!, k }] : []; });
    for (const key of new Set(known.flatMap((x) => x.k))) {
      const p = compare(kind, key, known.filter((x) => x.k.includes(key)).map((x) => x.r), known.filter((x) => !x.k.includes(key)).map((x) => x.r));
      if (p) found.push(p);
    }
  };
  const course = courseOfDay(trades.filter((t) => !t.deletedAt), zone);
  const answers = new Map(plans.filter((p) => !p.deletedAt && p.review?.followedPlanConfirmedAt).map((p) => [p.date, p.review!.followedPlan]));
  split("session", (t) => (t.session ? [t.session] : null));
  split("weekday", (t) => [String(weekdayOfKey(resultDay(t, zone)))]);
  split("instrument", (t) => (t.instrument ? [t.instrument] : null));
  split("strategy", (t) => (t.strategyId ? [t.strategyId] : null));
  split("mistake", (t) => t.mistakes ?? []);
  split("emotion", (t) => (t.emotions?.length ? t.emotions : null));
  // two sides of one comparison: only one of them is told
  split("direction", (t) => (t.direction === "long" ? ["long"] : []));
  split("afterLosses", (t) => (course.afterLosses.has(t.id) ? [""] : []));
  split("late", (t) => (course.late.has(t.id) ? [""] : []));
  split("plan", (t) => { const a = answers.get(getLocalDateString(t.openedAt, zone)); return a ? (a === "yes" ? [""] : []) : null; });
  found.sort((a, b) => Number(b.steady) - Number(a.steady) || b.score - a.score || Math.abs(b.gap) - Math.abs(a.gap));
  return { found: found.map(({ score: _score, ...p }) => p), n: rows.length, unknown: closed.length - rows.length };
}

export interface WeekSum {
  monday: string;
  sunday: string;
  /** Closed in the week, their sum in R and how many have no result in R. */
  closed: number;
  netR: number;
  unknown: number;
  wins: number;
  /** Opened in the week. */
  entries: number;
  /** The week before: null when nothing was closed. */
  before: number | null;
  best: { date: string; r: number } | null;
  worst: { date: string; r: number } | null;
  /** Mistakes of the week's closed trades, the most frequent first; `r` is the sum of those trades. */
  mistakes: { id: string; n: number; r: number }[];
  /** Closed trades that still lack something in the record. */
  unfilled: number;
  planned: number;
  closedDays: number;
  followed: Record<DayReview["followedPlan"], number>;
  lessons: { date: string; text: string }[];
  goals: string[];
  tasks: { done: number; all: number } | null;
  summary: string;
}
export function weekSum(trades: Trade[], plans: TradingPlan[], weeks: WeekPlan[], zone: string | undefined, date: string): WeekSum {
  const monday = mondayOfKey(date), sunday = addDaysToKey(monday, 6), inside = (d: string) => d >= monday && d <= sunday;
  const live = trades.filter((t) => !t.deletedAt), done = live.filter((t) => t.status === "closed"), closed = done.filter((t) => inside(resultDay(t, zone)));
  const last = done.filter((t) => { const d = resultDay(t, zone); return d >= addDaysToKey(monday, -7) && d < monday; }), { netR, unknown } = sumR(closed);
  const days = new Map<string, Trade[]>();
  for (const t of closed) { const d = resultDay(t, zone); days.set(d, [...(days.get(d) ?? []), t]); }
  const results = [...days].filter(([, list]) => sumR(list).unknown < list.length).map(([d, list]) => ({ date: d, r: sumR(list).netR })).sort((a, b) => b.r - a.r || a.date.localeCompare(b.date));
  const mistakes = new Map<string, Trade[]>();
  for (const t of closed) for (const id of new Set(t.mistakes ?? [])) mistakes.set(id, [...(mistakes.get(id) ?? []), t]);
  const own = plans.filter((p) => !p.deletedAt && inside(p.date)).sort((a, b) => a.date.localeCompare(b.date)), followed = { yes: 0, partly: 0, no: 0 };
  for (const p of own) if (p.review?.followedPlanConfirmedAt && p.review.followedPlan in followed) followed[p.review.followedPlan]++;
  const week = weeks.find((w) => w.weekStartDate === monday && !w.deletedAt), tasks = Array.isArray(week?.tasks) ? week.tasks : [];
  return {
    monday, sunday, closed: closed.length, netR, unknown, wins: closed.filter((t) => t.result === "win").length, entries: live.filter((t) => inside(getLocalDateString(t.openedAt, zone))).length,
    before: last.length > sumR(last).unknown ? sumR(last).netR : null, best: results.length && results[0].r > 0 ? results[0] : null, worst: results.length && results[results.length - 1].r < 0 ? results[results.length - 1] : null,
    mistakes: [...mistakes].map(([id, list]) => ({ id, n: list.length, r: sumR(list).netR })).sort((a, b) => b.n - a.n || a.r - b.r || a.id.localeCompare(b.id)),
    unfilled: closed.filter((t) => tradeGaps(t).length > 0).length, planned: own.length, closedDays: own.filter((p) => dayStatus(p) === "closed").length, followed,
    lessons: own.flatMap((p) => (typeof p.review?.lesson === "string" && p.review.lesson.trim() ? [{ date: p.date, text: p.review.lesson.trim() }] : [])),
    goals: (Array.isArray(week?.goals) ? week.goals : []).filter((g) => typeof g === "string" && g.trim()), tasks: tasks.length ? { done: tasks.filter((x) => x?.done === true).length, all: tasks.length } : null,
    summary: typeof week?.summary === "string" ? week.summary.trim() : "",
  };
}
/** The time to look back: Friday evening and the weekend. `weekday` is that of `weekdayOfKey`: Monday is 0. */
export const weekTime = (weekday: number, minute: number): boolean => (weekday === 4 ? minute >= 20 * 60 : weekday > 4 && minute >= 10 * 60);
