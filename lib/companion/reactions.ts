import { addDaysToKey, weekdayOfKey } from "@/lib/day-key";
import type { DayStatus, TradingPlan } from "@/lib/journal/types";

/**
 * How the companion answers to what really happened in the person's records (docs/companion-07.md). It compares two looks
 * at the same saved data. The result of a trade is never judged: writing it down is what is noticed. No rewards here.
 */
export const REACTIONS = ["closed", "level", "list", "quests", "review", "trade"] as const;
export type ReactionId = (typeof REACTIONS)[number];

export interface Pulse {
  day: string;
  status: DayStatus | null;
  /** Every item of today's checklist is ticked. */
  listDone: boolean;
  trades: number;
  /** When the newest trade was written down, ms. */
  made: number;
  reviewed: number;
  questsDone: number;
  questsTotal: number;
  level: number;
  /** Working days in a row that had a plan. */
  planDays: number;
}

/** A record that came from another device or an import is not something that happened just now. */
const FRESH_MS = 2 * 60_000;

export function reactionTo(was: Pulse, is: Pulse, now: number): ReactionId | null {
  if (is.level === was.level + 1) return "level";
  if (is.day !== was.day) return null; // a new day starts clean
  if (is.status === "closed" && was.status !== "closed") return "closed";
  if (is.listDone && !was.listDone) return "list";
  if (is.questsTotal > 0 && is.questsDone === is.questsTotal && was.questsTotal === is.questsTotal && was.questsDone < is.questsDone) return "quests";
  if (is.trades === was.trades && is.reviewed === was.reviewed + 1) return "review";
  if (is.trades === was.trades + 1 && Math.abs(now - is.made) < FRESH_MS) return "trade";
  return null;
}

/** Working days in a row with a plan up to today. A weekend is skipped, and today without a plan breaks nothing yet. */
export function planStreak(plans: readonly TradingPlan[], today: string): number {
  const has = new Set(plans.filter((p) => !p.deletedAt).map((p) => p.date));
  let n = has.has(today) && weekdayOfKey(today) < 5 ? 1 : 0;
  for (let day = addDaysToKey(today, -1); ; day = addDaysToKey(day, -1)) {
    if (weekdayOfKey(day) > 4) continue;
    if (!has.has(day)) return n;
    n += 1;
  }
}

export const AWAY_MS = 3 * 86_400_000;
/** The person has not been here for days: a calm word first, reminders later. */
export const isBack = (last: number, now: number) => last > 0 && now - last >= AWAY_MS;
