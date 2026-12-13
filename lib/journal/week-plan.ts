import { addDaysToKey } from "@/lib/day-key";
import type { WeekPlan } from "./types";

/**
 * PLAN2-W limits. The worst case at these limits (every list full, every text at its maximum, 4-byte characters) is
 * about 58 KiB of the 256 KiB cloud record (`jsonbTextLength`), so none of them is driven by storage: they keep each
 * section readable on a phone. Text lengths reuse existing plan limits (120 per list row, 200 focus, 500 summary).
 */
export const WEEK_PLAN_LIMITS = {
  goals: 10,
  priorities: 10,
  instruments: 20,
  events: 20,
  tasks: 30,
  rowText: 120,
  instrument: 20,
  eventText: 160,
  focus: 200,
  limitNote: 300,
  reviewText: 1000,
  summary: 500,
  maxTradingDays: 7,
} as const;

/** A real calendar date in YYYY-MM-DD form that falls on a Monday. A damaged record may hold any value here. */
export function validWeekStart(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const at = Date.parse(`${value}T12:00:00Z`);
  return Number.isFinite(at) && new Date(at).toISOString().slice(0, 10) === value && new Date(at).getUTCDay() === 1;
}

/**
 * The seven calendar days of a week as YYYY-MM-DD keys (date arithmetic on keys, no device time zone).
 * An invalid week start gives no days instead of throwing, so a damaged record cannot break validation or the page.
 */
export const weekDays = (weekStartDate: unknown): string[] => (validWeekStart(weekStartDate) ? Array.from({ length: 7 }, (_, i) => addDaysToKey(weekStartDate, i)) : []);

/** Trades store instruments UPPERCASE without spaces; the week list uses the same form. */
export const normalizeWeekInstrument = (value: string) => value.toUpperCase().replace(/\s+/g, "").slice(0, WEEK_PLAN_LIMITS.instrument);

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown) => v === undefined || typeof v === "string";
const strings = (v: unknown) => v === undefined || (Array.isArray(v) && v.every(item => typeof item === "string"));
const count = (v: unknown, max: number) => v === undefined || (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max);
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Checks of the optional PLAN2-W fields. `weekSections` = a field has the wrong shape (the editor cannot show it);
 * `weekLimits` = a limit value is out of range (shown as an alert, the record stays editable).
 * Weeks without these fields have no errors here.
 */
export function weekPlanValidation(record: WeekPlan): string[] {
  const errors: string[] = [];
  // Without a valid week start no event day can be checked: any event then makes the shape unreadable.
  const days = new Set(weekDays(record.weekStartDate));
  const shape =
    strings(record.priorities) &&
    strings(record.instruments) &&
    (record.events === undefined || (Array.isArray(record.events) && record.events.every(e => object(e) && typeof e.id === "string" && typeof e.text === "string" && typeof e.date === "string" && days.has(e.date) && (e.time === undefined || e.time === "" || (typeof e.time === "string" && TIME.test(e.time)))))) &&
    (record.tasks === undefined || (Array.isArray(record.tasks) && record.tasks.every(t => object(t) && typeof t.id === "string" && typeof t.text === "string" && typeof t.done === "boolean"))) &&
    (record.review === undefined || (object(record.review) && text(record.review.whatWorked) && text(record.review.mistakes) && text(record.review.improve))) &&
    (record.limits === undefined || (object(record.limits) && text(record.limits.note)));
  if (!shape) errors.push("weekSections");
  const l = record.limits;
  if (object(l)) {
    const loss = l.maxLoss;
    if (loss !== undefined && (!object(loss) || !["r", "percent"].includes(String(loss.type)) || typeof loss.value !== "number" || !Number.isFinite(loss.value) || loss.value < 0 || (loss.type === "percent" && loss.value > 100))) errors.push("weekLimits");
    else if (!count(l.maxTrades, Number.MAX_SAFE_INTEGER) || !count(l.maxTradingDays, WEEK_PLAN_LIMITS.maxTradingDays)) errors.push("weekLimits");
  }
  return errors;
}
