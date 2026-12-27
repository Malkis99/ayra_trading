import { LIMIT_FROM, STREAK_FROM } from "@/lib/journal/trading-day";
import type { DayStatus } from "@/lib/journal/types";
import { weekTime } from "./insights";
import { addDaysToKey, weekdayOfKey } from "@/lib/day-key";
import { KEEP_DAYS, type CompanionMood, type CompanionReminder, type CompanionSettings, type CompanionState } from "./model";

/**
 * What the companion says first and when (docs/companion-01.md). A pure rule set over the person's own saved data: one
 * thing at a time, the most useful first, never blaming, never a trade signal. Nothing here grants or removes rewards.
 */
export const NUDGE_IDS = ["hello", "limit", "reminder", "entry", "soon", "news", "brief", "session", "streak", "cap", "plan", "wrap", "week", "close", "old", "tomorrow", "review", "quests"] as const;
export type NudgeId = (typeof NUDGE_IDS)[number];
export type NudgeAction = "done" | "later" | "gate" | "plan" | "trades" | "quests" | "market" | "panel" | "account" | "look" | "tick" | "calendar" | "pause" | "wrap" | "week" | "brief" | "move" | "moveall" | "drop" | "off";

export interface Nudge {
  /** What is not repeated: «plan», «reminder:abc», «news:id». */
  key: string;
  id: NudgeId;
  mood: CompanionMood;
  params: Record<string, string | number>;
  actions: NudgeAction[];
}

export interface NudgeFacts {
  now: number;
  /** The person's calendar day and clock in the time zone of the account. */
  day: string;
  minute: number;
  /** 0 = Monday … 6 = Sunday. */
  weekday: number;
  /** Trading day: the forex market is open and today is not a rest day. */
  trading: boolean;
  rest: boolean;
  hasPlan: boolean;
  /** Closed trades of the last two days with nothing written about them. */
  unreviewed: number;
  questsOpen: number;
  /** Used share of the daily loss limit of a prop account, percent; null: no such limit. */
  limitPct: number | null;
  /** The next main session that opens. */
  session: { id: string; at: number } | null;
  /** The next important calendar event. */
  news: { id: string; title: string; at: number } | null;
  /** Own entries of the companion's calendar with a time, not done yet. */
  entries?: { id: string; text: string; at: string }[];
  /** How many own entries wait tomorrow, and the first of them. */
  tomorrow?: { n: number; text: string } | null;
  /** Own plans and goals of today that are not done, and the first of them. */
  undone?: { n: number; text: string } | null;
  /** The newest thing left open on an earlier day. */
  old?: { id: string; day: string; back: number; text: string } | null;
  /** There is something to tell about the day in the morning. */
  brief?: boolean;
  /** Status of the trading day; null: the person has not touched it. */
  status?: DayStatus | null;
  /** Used share of the day plan's own loss limit, percent. */
  planLossPct?: number | null;
  /** Losses in a row today. */
  streak?: number;
  /** Trades opened today and how many the plan has. */
  tradesToday?: number;
  maxTrades?: number | null;
  /** The week so far: its Monday and the trades closed in it. */
  week?: { monday: string; closed: number };
}

const MIN = 60_000;
export const LATER_MS = 30 * MIN;
/** An own entry with a time is announced so many minutes before it. */
const SOON_MIN = 15;
/** Between two soft remarks. */
const GAP: Record<CompanionSettings["often"], number> = { rare: 150 * MIN, normal: 50 * MIN, often: 20 * MIN };
/** The same soft remark in one day. */
const TIMES: Record<CompanionSettings["often"], number> = { rare: 1, normal: 2, often: 3 };

export const reminderDue = (r: CompanionReminder, facts: Pick<NudgeFacts, "minute" | "weekday">) => {
  const [h, m] = r.at.split(":").map(Number);
  return (r.days.length === 0 || r.days.includes(facts.weekday)) && facts.minute >= h * 60 + m;
};
const lasting = (done: string[], day: string) => { const from = addDaysToKey(day, -KEEP_DAYS); return done.filter((d) => d.slice(0, 10) > from); };
export const plannedOn = (r: Pick<CompanionReminder, "days">, day: string) => r.days.length === 0 || r.days.includes(weekdayOfKey(day));
/** Days in a row a reminder was done. A day it is not set for is skipped, and today breaks nothing until it is over. */
export function daysInRow(state: Pick<CompanionState, "done">, r: Pick<CompanionReminder, "id" | "days">, today: string): number {
  const done = new Set(state.done);
  let n = 0;
  for (let i = 0; i < KEEP_DAYS; i++) {
    const day = addDaysToKey(today, -i);
    if (!plannedOn(r, day)) continue;
    if (done.has(`${day}|${r.id}`)) n += 1;
    else if (i > 0) break;
  }
  return n;
}
export const reminderDone = (state: CompanionState, day: string, id: string) => state.done.includes(`${day}|${id}`);

/** Everything worth saying now, the most useful first (before quiet time and repeats are applied). */
export function candidates(settings: CompanionSettings, state: CompanionState, f: NudgeFacts): Nudge[] {
  const out: Nudge[] = [];
  const add = (key: string, id: NudgeId, mood: CompanionMood, actions: NudgeAction[], params: Nudge["params"] = {}) => out.push({ key, id, mood, actions, params });
  if (!state.met) add("hello", "hello", "talk", ["panel", "look", "off"]);
  // while the day is paused or closed the person has already stopped: nothing more about losses, sessions and trades
  const working = f.status !== "paused" && f.status !== "closed", used = Math.max(f.limitPct ?? 0, f.planLossPct ?? 0);
  if (working && used >= LIMIT_FROM) add("limit", "limit", "alert", ["pause", "wrap", "later"], { pct: Math.floor(used) });
  for (const r of [...settings.reminders].sort((a, b) => a.at.localeCompare(b.at)))
    if (reminderDue(r, f) && !reminderDone(state, f.day, r.id)) add(`reminder:${r.id}`, "reminder", "wait", ["done", "later"], { text: r.text, id: r.id });
  for (const e of f.entries ?? []) {
    const [h, m] = e.at.split(":").map(Number);
    if (f.minute >= h * 60 + m) add(`entry:${e.id}`, "entry", "wait", ["tick", "later"], { text: e.text, id: e.id });
    else if (h * 60 + m - f.minute <= SOON_MIN) add(`soon:${e.id}`, "soon", "wait", ["tick", "later"], { text: e.text, id: e.id, min: h * 60 + m - f.minute });
  }
  const toNews = f.news ? Math.ceil((f.news.at - f.now) / MIN) : null;
  if (f.news && toNews !== null && toNews > 0 && toNews <= 20) add(`news:${f.news.id}`, "news", "alert", ["market", "later"], { title: f.news.title, min: toNews });
  if (f.brief && !f.rest && f.status !== "closed" && f.minute >= 5 * 60 && f.minute < 12 * 60) add("brief", "brief", "talk", ["brief", "later"]);
  const toSession = f.session ? Math.ceil((f.session.at - f.now) / MIN) : null;
  if (working && (f.streak ?? 0) >= STREAK_FROM) add(`streak:${f.streak}`, "streak", "wait", ["pause", "wrap", "later"], { n: f.streak! });
  if (working && f.maxTrades && (f.tradesToday ?? 0) >= f.maxTrades) add("cap", "cap", "wait", ["wrap", "later"], { n: f.tradesToday!, max: f.maxTrades });
  if (working && f.trading && f.session && toSession !== null && toSession > 0 && toSession <= 10) add(`session:${f.session.id}`, "session", "talk", ["gate", "later"], { session: f.session.id, min: toSession });
  if (f.status !== "closed" && f.trading && !f.hasPlan && f.minute >= 7 * 60 && f.minute < 20 * 60) add("plan", "plan", "wait", ["plan", "later"]);
  if ((f.status === "active" || f.status === "paused") && f.minute >= 20 * 60) add("wrap", "wrap", "talk", ["wrap", "later"]);
  if (f.week && f.week.closed > 0 && weekTime(f.weekday, f.minute)) add(`week:${f.week.monday}`, "week", "talk", ["week", "later"], { n: f.week.closed });
  if (f.undone && f.minute >= 21 * 60) add("close", "close", "talk", ["moveall", "calendar", "later"], { n: f.undone.n, text: f.undone.text });
  if (f.old && f.minute >= 8 * 60 && f.minute < 21 * 60) add(`old:${f.old.id}`, "old", "wait", ["move", "tick", "drop"], { id: f.old.id, day: f.old.day, back: f.old.back, text: f.old.text });
  if (f.tomorrow && f.minute >= 20 * 60) add("tomorrow", "tomorrow", "talk", ["calendar", "later"], { n: f.tomorrow.n, text: f.tomorrow.text });
  if (f.unreviewed > 0) add("review", "review", "wait", ["trades", "later"], { n: f.unreviewed });
  if (!f.rest && f.questsOpen > 0 && f.minute >= 17 * 60 && f.minute < 23 * 60) add("quests", "quests", "talk", ["quests", "later"], { n: f.questsOpen });
  return out;
}

/** What the person wrote down for themselves: it is said on a quiet day too, until it is done. */
export const isOwn = (id: NudgeId) => id === "reminder" || id === "entry" || id === "soon";
const URGENT: ReadonlySet<NudgeId> = new Set<NudgeId>(["hello", "limit", "streak", "cap", "news", "session", "tomorrow", "brief", "close"]);

/** The one thing to say now, or nothing. */
export function pickNudge(settings: CompanionSettings, state: CompanionState, f: NudgeFacts, quiet = false): Nudge | null {
  if (!settings.on || !settings.talks || quiet) return null;
  return candidates(settings, state, f).find((n) => {
    // a quiet day keeps only what the person asked to be reminded of
    if (state.mute === f.day && !isOwn(n.id)) return false;
    if ((state.later[n.key] ?? 0) > f.now) return false;
    const said = state.said[`${f.day}|${n.key}`] ?? 0;
    if (isOwn(n.id)) return said < 3;
    if (URGENT.has(n.id)) return said < 1 && !(n.id === "session" && settings.often === "rare");
    return said < TIMES[settings.often] && f.now - state.last >= GAP[settings.often];
  }) ?? null;
}

const keep = <T,>(rec: Record<string, T>, ok: (k: string, v: T) => boolean) => Object.fromEntries(Object.entries(rec).filter(([k, v]) => ok(k, v)));

export function markSaid(state: CompanionState, n: Nudge, f: Pick<NudgeFacts, "now" | "day">): CompanionState {
  const key = `${f.day}|${n.key}`;
  return {
    ...state,
    met: true,
    last: f.now,
    done: lasting(state.done, f.day),
    said: { ...keep(state.said, (k) => k.startsWith(`${f.day}|`)), [key]: (state.said[key] ?? 0) + 1 },
    // not again in the next minutes, even when the bubble was only closed
    later: { ...keep(state.later, (_, at) => at > f.now), [n.key]: f.now + LATER_MS },
  };
}
export const markDone = (state: CompanionState, day: string, id: string, done = true): CompanionState => ({
  ...state,
  done: [...lasting(state.done, day).filter((d) => d !== `${day}|${id}`), ...(done ? [`${day}|${id}`] : [])],
});
export const setMute = (state: CompanionState, day: string, on: boolean): CompanionState => ({ ...state, mute: on ? day : "" });
