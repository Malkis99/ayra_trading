import type { ChoiceTask, Localized, NumericTask, PracticeTask } from "@/content/academy/types";

export type { ChoiceTask, NumericTask, PracticeSet, PracticeTask, TaskKind } from "@/content/academy/types";

/** single and scenario take one answer; multiple and mistake ask for every right one, so their form never hints at how many. */
export const takesMany = (task: ChoiceTask) => task.kind === "multiple" || task.kind === "mistake";

/** «0,33», «0.33», «1 234,5», «−1.17», «+15 $» → a number; anything else → null. */
export function parseNumber(input: string): number | null {
  const cleaned = input.trim().replace(/[\s  ]/g, "").replace(/[−–]/g, "-").replace(/[$%€R]/gi, "").replace(",", ".");
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(cleaned)) return null;
  return Number(cleaned);
}

export type Answer = { kind: "choice"; ids: string[] } | { kind: "numeric"; text: string };

export interface Verdict {
  correct: boolean;
  /** For a number: the typical mistake it matches, if any. */
  trap?: Localized;
  /** For a number that could not be read. */
  unreadable?: boolean;
}

const near = (a: number, b: number, tolerance: number) => Math.abs(a - b) <= tolerance + 1e-9;

export function checkNumeric(task: NumericTask, text: string): Verdict {
  const value = parseNumber(text);
  if (value === null) return { correct: false, unreadable: true };
  if (near(value, task.answer, task.tolerance)) return { correct: true };
  const trap = task.traps?.find((t) => near(value, t.value, task.tolerance));
  return { correct: false, trap: trap?.feedback };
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

/** A number the way the reader writes it: 0,33 in Russian, 0.33 in English. */
export function formatNumber(value: number, decimals: number, lang: "ru" | "en"): string {
  const text = value.toLocaleString(lang === "ru" ? "ru-RU" : "en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  return text.replace(/ | /g, " ").replace(/^-/, "−");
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
