import { planShapeBroken } from "./plan-validation";
import type { DayReview, PlanChecklistItem, TradingPlan } from "./types";

/**
 * The day checklist: one model for the plan editor, the dashboard and the companion (docs/companion-02.md). Everything
 * here is a pure change of the plan record; who writes it and how is lib/journal/day-plan-write.ts and the editor's queue.
 */
export const STANDARD_CHECKLIST_KEYS = ["bias_defined", "key_levels_marked", "events_checked", "risk_limits_checked", "ready_to_follow_plan"] as const;
export const CHECKLIST_TEXT = 80;

/** So many own rules may repeat every day. */
export const DAILY_RULES = 10;

const rulesOf = (plan: TradingPlan) => plan.checklist.filter((i) => i.daily === true && !i.key && !!i.id && !!i.text?.trim());
/** The rules a day starts with: those of the last plan before it, not ticked. The plans themselves are the only list. */
export function dailyRules(plans: readonly TradingPlan[], date: string): PlanChecklistItem[] {
  let last: TradingPlan | null = null;
  for (const p of plans) if (p.date < date && !p.deletedAt && (!last || p.date > last.date) && !planShapeBroken(p)) last = p;
  return last ? rulesOf(last).slice(0, DAILY_RULES).map(({ id, text }) => ({ id, text, done: false, daily: true })) : [];
}
/** The plan of a day nobody has planned yet: the standard items and the person's own daily rules. */
export function newDayPlan(date: string, now: Date = new Date(), plans: readonly TradingPlan[] = []): TradingPlan {
  const at = now.toISOString();
  return { date, bias: [], levels: [], events: [], checklist: [...STANDARD_CHECKLIST_KEYS.map((key) => ({ key, done: false })), ...dailyRules(plans, date)], createdAt: at, updatedAt: at };
}
/**
 * Days planned ahead when a rule changes: a new rule is added to them, a renamed one renamed, a stopped one leaves unless
 * it is already ticked there. Only what this very change did is repeated, so a rule deleted in tomorrow's plan stays out.
 */
export function plansAhead(before: TradingPlan | null, after: TradingPlan, later: readonly TradingPlan[], now: Date = new Date()): TradingPlan[] {
  const was = new Map((before ? rulesOf(before) : []).map((i) => [i.id!, i.text!])), is = new Map(rulesOf(after).map((i) => [i.id!, i.text!]));
  const stopped = [...was.keys()].filter((id) => !is.has(id)), changed = [...is].filter(([id, text]) => was.get(id) !== text);
  if (!stopped.length && !changed.length) return [];
  return later.flatMap((plan) => {
    if (plan.date <= after.date || plan.deletedAt || planShapeBroken(plan)) return [];
    let list = plan.checklist.filter((i) => !(i.daily && i.id && !i.done && stopped.includes(i.id)));
    for (const [id, text] of changed) {
      if (list.some((i) => i.id === id)) list = list.map((i) => (i.id === id ? { ...i, text, daily: true } : i));
      else if (!was.has(id) && !list.some((i) => i.text === text)) list = [...list, { id, text, done: false, daily: true }];
    }
    return JSON.stringify(list) === JSON.stringify(plan.checklist) ? [] : [{ ...plan, checklist: list, updatedAt: now.toISOString() }];
  });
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
export function addItem(plan: TradingPlan, text: string, id: string = crypto.randomUUID(), daily = false): TradingPlan | null {
  const clean = text.trim().slice(0, CHECKLIST_TEXT);
  return clean && !(daily && rulesFull(plan)) ? { ...plan, checklist: [...plan.checklist, { id, text: clean, done: false, ...(daily && { daily: true as const }) }] } : null;
}
export const rulesFull = (plan: TradingPlan): boolean => rulesOf(plan).length >= DAILY_RULES;
/** Repeats an own item every day, or stops it. An old item without an id gets one, so that the next days know it. */
export function repeatItem(plan: TradingPlan, ref: string, daily: boolean): TradingPlan | null {
  const i = at(plan, ref);
  if (i < 0 || plan.checklist[i].key || (daily && !plan.checklist[i].daily && rulesFull(plan))) return null;
  const { daily: _was, ...item } = plan.checklist[i];
  return put(plan, i, daily ? { ...item, id: item.id ?? crypto.randomUUID(), daily: true } : item);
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
