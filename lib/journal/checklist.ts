import type { DayReview, PlanChecklistItem, TradingPlan } from "./types";

/**
 * The day checklist: one model for the plan editor, the dashboard and the companion (docs/companion-02.md). Everything
 * here is a pure change of the plan record; who writes it and how is lib/journal/day-plan-write.ts and the editor's queue.
 */
export const STANDARD_CHECKLIST_KEYS = ["bias_defined", "key_levels_marked", "events_checked", "risk_limits_checked", "ready_to_follow_plan"] as const;
export const CHECKLIST_TEXT = 80;

/** The plan of a day nobody has planned yet. */
export function newDayPlan(date: string, now: Date = new Date()): TradingPlan {
  const at = now.toISOString();
  return { date, bias: [], levels: [], events: [], checklist: STANDARD_CHECKLIST_KEYS.map((key) => ({ key, done: false })), createdAt: at, updatedAt: at };
}
/** A fresh review for a plan that has none yet (unchanged legacy defaults: rating 0, followedPlan "yes" until confirmed). */
export const emptyDayReview = (): DayReview => ({ rating: 0, followedPlan: "yes", emotions: [], whatWorked: "", whatToImprove: "", lesson: "" });

/** Names one item so that a change made elsewhere cannot move the tick to its neighbour. */
export const itemRef = (item: PlanChecklistItem, index: number): string => (item.id ? `id:${item.id}` : item.key ? `key:${item.key}` : `at:${index}:${item.text ?? ""}`);
const at = (plan: TradingPlan, ref: string) => plan.checklist.findIndex((item, i) => itemRef(item, i) === ref);
const put = (plan: TradingPlan, i: number, item: PlanChecklistItem): TradingPlan => ({ ...plan, checklist: plan.checklist.map((x, n) => (n === i ? item : x)) });

/** All of them give null when there is nothing to change: the item is gone, or the text is empty. */
export function tickItem(plan: TradingPlan, ref: string, done: boolean): TradingPlan | null {
  const i = at(plan, ref);
  return i < 0 ? null : put(plan, i, { ...plan.checklist[i], done });
}
export function addItem(plan: TradingPlan, text: string, id: string = crypto.randomUUID()): TradingPlan | null {
  const clean = text.trim().slice(0, CHECKLIST_TEXT);
  return clean ? { ...plan, checklist: [...plan.checklist, { id, text: clean, done: false }] } : null;
}
/** Own items only: a standard one has its text from the dictionary. */
export function renameItem(plan: TradingPlan, ref: string, text: string): TradingPlan | null {
  const i = at(plan, ref), clean = text.trim().slice(0, CHECKLIST_TEXT);
  return i < 0 || plan.checklist[i].key || !clean ? null : put(plan, i, { ...plan.checklist[i], text: clean });
}
export function removeItem(plan: TradingPlan, ref: string): TradingPlan | null {
  const i = at(plan, ref);
  return i < 0 || plan.checklist[i].key ? null : { ...plan, checklist: plan.checklist.filter((_, n) => n !== i) };
}
