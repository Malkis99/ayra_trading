import { addDaysToKey, tryAddDaysToKey } from "@/lib/day-key";
import type { WeekPlan } from "./types";
import { capProblem, type LimitProblem } from "./limit-problems";
import { parseCivilDateTime } from "@/lib/date-time-input";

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

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A civil date of the picker's contract (0001-01-01 … 9999-12-31, lib/date-time-input.ts) that falls on a Monday and
 * whose whole week is inside it: the first start is 0001-01-01, the last 9999-12-20. A damaged record may hold any value.
 */
export function validWeekStart(value: unknown): value is string {
  if (typeof value !== "string" || !DATE_KEY.test(value)) return false;
  const date = parseCivilDateTime(value);
  return date !== null && date.getUTCDay() === 1 && tryAddDaysToKey(value, 6) !== null;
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
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const optionalFinite = (v: unknown) => v === undefined || finite(v);
const count = (v: unknown, max: number) => v === undefined || (finite(v) && Number.isInteger(v) && v >= 0 && v <= max);
// Strict comparison only: a damaged unit is never converted to a string (["percent"] or { toString: null } stay invalid).
const lossUnit = (v: unknown): v is "r" | "percent" => v === "r" || v === "percent";
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Limits the editor can render: every value it puts into an input has the right type. Ranges are checked separately. */
function limitsShape(l: unknown): boolean {
  if (l === undefined) return true;
  if (!object(l) || !text(l.note) || !optionalFinite(l.maxTrades) || !optionalFinite(l.maxTradingDays)) return false;
  return l.maxLoss === undefined || (object(l.maxLoss) && lossUnit(l.maxLoss.type) && finite(l.maxLoss.value));
}

/**
 * Checks of the optional PLAN2-W fields. `weekSections` = a field has the wrong shape (the editor cannot show it;
 * the record opens protected and is never rewritten); `weekLimits` = a well-formed limit is out of range (the record
 * stays editable and is not saved until the value is corrected). Weeks without these fields have no errors here.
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
    limitsShape(record.limits);
  if (!shape) return ["weekSections"];
  if (Object.keys(weekLimitProblems(record)).length) errors.push("weekLimits");
  return errors;
}

/**
 * Which well-formed weekly limit is out of range, per field, so the form can say what to fix. Empty for valid limits
 * and for a malformed shape (that week is shown protected instead of being edited).
 */
export function weekLimitProblems(record: WeekPlan): Partial<Record<"maxLoss" | "maxTrades" | "maxTradingDays", LimitProblem>> {
  const l: unknown = record.limits;
  if (l === undefined || !limitsShape(l)) return {};
  const limits = record.limits!;
  const out: Partial<Record<"maxLoss" | "maxTrades" | "maxTradingDays", LimitProblem>> = {};
  const loss = capProblem(limits.maxLoss);
  if (loss) out.maxLoss = loss;
  if (!count(limits.maxTrades, Number.MAX_SAFE_INTEGER)) out.maxTrades = "wholeNumber";
  if (!count(limits.maxTradingDays, WEEK_PLAN_LIMITS.maxTradingDays)) out.maxTradingDays = "tradingDays";
  return out;
}
