import type { AnswerUnit, ChoiceTask, Localized, NumericTask, PracticeTask } from "@/content/academy/types";

export type { AnswerUnit, ChoiceTask, NumericTask, PracticeSet, PracticeTask, TaskKind } from "@/content/academy/types";

/** single and scenario take one answer; multiple and mistake ask for every right one, so their form never hints at how many. */
export const takesMany = (task: ChoiceTask) => task.kind === "multiple" || task.kind === "mistake";

/**
 * The words an answer may end with, per unit, in either language (case does not matter). An answer may also carry no unit.
 * A dollar sign may stand before the number too. Any other ending is not accepted: «80%» is not an answer in dollars.
 */
export const UNIT_SUFFIXES: Record<AnswerUnit, readonly string[]> = {
  none: [],
  usd: ["$", "usd", "долл", "долл."],
  percent: ["%"],
  r: ["r"],
  lot: ["лот", "лота", "лотов", "lot", "lots"],
  pips: ["пункт", "пункта", "пунктов", "п.", "pip", "pips"],
  thousands: ["тыс", "тыс.", "k"],
};
const KNOWN_SUFFIXES = new Set(Object.values(UNIT_SUFFIXES).flat());

/**
 * The longest number an answer may hold. Every answer in the practice fits well inside these limits;
 * past them a number is no longer exact as a JavaScript number (more than 15 whole digits)
 * or cannot be shown back by Intl.NumberFormat in every engine (more than 20 decimals).
 */
export const MAX_WHOLE_DIGITS = 15;
export const MAX_DECIMALS = 20;
/** The longest text the answer field takes and a saved attempt keeps (AC-4a); longer text is never an answer. */
export const MAX_ANSWER_TEXT = 500;

export type Reading =
  | { ok: true; value: number; /** decimals actually written, trailing zeros not counted; never above MAX_DECIMALS */ decimals: number }
  | { ok: false; reason: "unreadable" | "unit" | "range" };

/**
 * The input contract of a numeric answer:
 * - an optional sign (+, -, −), an optional «$» (dollar answers only);
 * - digits, with spaces allowed only between groups of three (1 234 567);
 * - an optional decimal part after one point or one comma;
 * - an optional unit word of this task's unit, with or without a space.
 * Nothing else: «1R.17», «3 0», «1,2,3» and text are unreadable; a unit of another kind («80%» for dollars) is the wrong unit.
 * A number with more than MAX_WHOLE_DIGITS whole digits or MAX_DECIMALS decimals (leading and trailing zeros not counted),
 * or one that is not a finite number, is out of range and is never read as a value.
 */
const NUMBER = /^([+\-−])?\s*(\$)?\s*(\d{1,3}(?:[   ]\d{3})+|\d+)(?:[.,](\d+))?(?:\s*(.+))?$/;
export function readAnswer(input: string, unit: AnswerUnit): Reading {
  if (input.length > MAX_ANSWER_TEXT) return { ok: false, reason: "range" };
  const m = NUMBER.exec(input.trim());
  if (!m) return { ok: false, reason: "unreadable" };
  const [, sign, dollar, whole, fraction = "", rest = ""] = m;
  const suffix = rest.trim().toLowerCase();
  if (suffix) {
    if (!KNOWN_SUFFIXES.has(suffix)) return { ok: false, reason: "unreadable" };
    if (!UNIT_SUFFIXES[unit].includes(suffix) || dollar) return { ok: false, reason: dollar && suffix === "$" ? "unreadable" : "unit" };
  }
  if (dollar && unit !== "usd") return { ok: false, reason: "unit" };
  const wholeDigits = whole.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  const decimals = fraction.replace(/0+$/, "").length;
  if (wholeDigits.length > MAX_WHOLE_DIGITS || decimals > MAX_DECIMALS) return { ok: false, reason: "range" };
  const value = Number(wholeDigits + (fraction ? `.${fraction}` : "")) * (sign === "-" || sign === "−" ? -1 : 1);
  if (!Number.isFinite(value)) return { ok: false, reason: "range" };
  return { ok: true, value: value === 0 ? 0 : value, decimals };
}

export type Answer = { kind: "choice"; ids: string[] } | { kind: "numeric"; text: string };

export interface Verdict {
  correct: boolean;
  /** For a number: the typical mistake it matches, if any. */
  trap?: Localized;
  /** For a number that could not be read. */
  unreadable?: boolean;
  /** For a number too long to be an answer (see MAX_WHOLE_DIGITS and MAX_DECIMALS). */
  outOfRange?: boolean;
  /** For a number given in another unit than the task's. */
  wrongUnit?: boolean;
  /** For a number written more precisely than asked; it would be right rounded to the asked precision. */
  tooPrecise?: boolean;
}

const decimalsOf = (x: number) => (String(x).split(".")[1] ?? "").length;
const roundTo = (x: number, decimals: number) => Math.round(x * 10 ** decimals) / 10 ** decimals;

/** Right only when the number equals the answer at the asked precision, written with no more decimals than asked. */
export function checkNumeric(task: NumericTask, text: string): Verdict {
  const reading = readAnswer(text, task.unit);
  if (!reading.ok) {
    if (reading.reason === "unit") return { correct: false, wrongUnit: true };
    return reading.reason === "range" ? { correct: false, outOfRange: true } : { correct: false, unreadable: true };
  }
  const { value, decimals } = reading;
  if (decimals <= task.decimals && Math.abs(value - task.answer) < 1e-9) return { correct: true };
  // a typical mistake is recognised within half a step of its own value at the finer of the two precisions
  const trap = task.traps?.find((t) => Math.abs(value - t.value) <= 0.5 * 10 ** -Math.max(task.decimals, decimalsOf(t.value)) + 1e-12);
  if (trap) return { correct: false, trap: trap.feedback };
  return { correct: false, tooPrecise: decimals > task.decimals && Math.abs(roundTo(value, task.decimals) - task.answer) < 1e-9 };
}

export function checkChoice(task: ChoiceTask, ids: string[]): Verdict {
  const chosen = new Set(ids);
  return { correct: chosen.size === task.correct.length && task.correct.every((id) => chosen.has(id)) };
}

export function check(task: PracticeTask, answer: Answer): Verdict {
  if (task.kind === "numeric") return checkNumeric(task, answer.kind === "numeric" ? answer.text : "");
  return checkChoice(task, answer.kind === "choice" ? answer.ids : []);
}

/** Whether an answer has been given at all (the check button waits for one). */
export const answered = (task: PracticeTask, answer: Answer | undefined) =>
  !!answer && (task.kind === "numeric" ? answer.kind === "numeric" && answer.text.trim() !== "" : answer.kind === "choice" && answer.ids.length > 0);

/**
 * A number the way the reader writes it: 0,33 in Russian, 0.33 in English.
 * Never throws: decimals are clamped to 0…MAX_DECIMALS, and a value that is not finite is shown as a dash.
 */
export function formatNumber(value: number, decimals: number, lang: "ru" | "en"): string {
  if (!Number.isFinite(value)) return "—";
  decimals = Number.isFinite(decimals) ? Math.min(MAX_DECIMALS, Math.max(0, Math.trunc(decimals))) : 0;
  const text = value.toLocaleString(lang === "ru" ? "ru-RU" : "en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return text.replace(/ | /g, " ").replace(/^-/, "−");
}

/** The step of the asked precision: 1, 0,1, 0,01… */
export const precisionStep = (decimals: number, lang: "ru" | "en") => formatNumber(10 ** -decimals, decimals, lang);

/**
 * The given numeric answer for the review: the read number in the reader's notation with its unit once,
 * or, when it cannot be read as an answer, the text exactly as typed (trimmed).
 */
export function givenNumber(task: NumericTask, text: string, lang: "ru" | "en", unitText: string): string {
  const reading = readAnswer(text, task.unit);
  if (!reading.ok) return text.trim();
  const number = formatNumber(reading.value, reading.decimals, lang);
  return unitText ? `${number} ${unitText}` : number;
}

export interface AttemptSummary {
  total: number;
  correct: number;
  wrongIds: string[];
}

export function summarize(tasks: PracticeTask[], verdicts: Record<string, Verdict | undefined>): AttemptSummary {
  const wrongIds = tasks.filter((t) => !verdicts[t.id]?.correct).map((t) => t.id);
  return { total: tasks.length, correct: tasks.length - wrongIds.length, wrongIds };
}
