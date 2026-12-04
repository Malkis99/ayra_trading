import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PRACTICE_SETS } from "@/content/academy/practice";
import { PRACTICE_CATALOG } from "@/content/academy/practice/catalog";
import { PUBLISHED_TOPIC_IDS } from "@/content/academy/published";
import type { AnswerUnit, ChoiceTask, Localized, NumericTask, PracticeTask, TaskKind } from "@/content/academy/types";
import { en } from "@/lib/i18n/dictionaries/en";
import { ru } from "@/lib/i18n/dictionaries/ru";
import { materialOf } from "./materials";
import { topicById } from "./registry";
import { answered, check, checkChoice, checkNumeric, formatNumber, readAnswer, summarize, takesMany, UNIT_SUFFIXES } from "./practice";

// AC-3 editorial checks of the practice sets: what a reviewer would otherwise verify by hand in every task.

const isLocalized = (v: unknown): v is Localized =>
  !!v && typeof v === "object" && Object.keys(v as object).sort().join() === "en,ru";
function texts(value: unknown, out: Localized[] = []): Localized[] {
  if (isLocalized(value)) out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => texts(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => texts(v, out));
  return out;
}
const CYRILLIC = /[А-Яа-яЁё]/;
const allTasks = PRACTICE_SETS.flatMap((s) => s.tasks);
const choiceTasks = allTasks.filter((t): t is ChoiceTask => t.kind !== "numeric");
const numericTasks = allTasks.filter((t): t is NumericTask => t.kind === "numeric");
const idPrefix = (topic: string) => `pr-${topic.replace(/^topic_/, "").replace(/_/g, "-")}-`;

describe("Academy practice sets (AC-3)", () => {
  it("has one set for each of the twelve published materials, and the light catalog matches the files", () => {
    expect(PRACTICE_SETS.map((s) => s.topic).sort()).toEqual([...PUBLISHED_TOPIC_IDS].sort());
    expect(PRACTICE_CATALOG.map((c) => c.topic).sort()).toEqual([...PUBLISHED_TOPIC_IDS].sort());
    for (const c of PRACTICE_CATALOG) expect(PRACTICE_SETS.find((s) => s.topic === c.topic)?.tasks.length, c.topic).toBe(c.tasks);
    const perDirection = new Map<string, number>();
    for (const s of PRACTICE_SETS) perDirection.set(topicById(s.topic)!.direction, (perDirection.get(topicById(s.topic)!.direction) ?? 0) + s.tasks.length);
    expect(perDirection.size).toBe(6);
    for (const [d, n] of perDirection) expect(n, d).toBeGreaterThanOrEqual(10);
  });

  it("uses all five task kinds, several kinds in every set, and right answers are not always in the same place", () => {
    const kinds = new Set<TaskKind>(allTasks.map((t) => t.kind));
    expect([...kinds].sort()).toEqual(["mistake", "multiple", "numeric", "scenario", "single"]);
    for (const s of PRACTICE_SETS) expect(new Set(s.tasks.map((t) => t.kind)).size, s.topic).toBeGreaterThanOrEqual(3);
    // single-answer tasks: no position holds more than half of the right answers
    const positions = new Map<number, number>();
    const singles = choiceTasks.filter((t) => !takesMany(t));
    for (const t of singles) {
      const i = t.choices.findIndex((c) => c.id === t.correct[0]);
      positions.set(i, (positions.get(i) ?? 0) + 1);
    }
    for (const [i, n] of positions) expect(n, `position ${i}`).toBeLessThanOrEqual(singles.length / 2);
  });

  it("gives every task a stable, unique id in its topic's sequence", () => {
    const ids = allTasks.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of PRACTICE_SETS) s.tasks.forEach((t, i) => expect(t.id).toBe(`${idPrefix(s.topic)}${String(i + 1).padStart(2, "0")}`));
  });

  for (const s of PRACTICE_SETS) describe(s.topic, () => {
    const material = materialOf(s.topic)!;

    it("has 5–8 tasks, a version and a review date, and every task points at a real section of the material", () => {
      expect(s.tasks.length).toBeGreaterThanOrEqual(5);
      expect(s.tasks.length).toBeLessThanOrEqual(8);
      expect(s.version).toMatch(/^\d+\.\d+$/);
      expect(s.reviewedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const sections = material.sections.map((x) => x.id);
      for (const t of s.tasks) expect(sections, t.id).toContain(t.section);
    });

    it("says everything in both languages: Russian in RU, no Cyrillic in EN", () => {
      for (const t of texts(s)) {
        expect(t.ru.trim() === "" && t.en.trim() === "" || (t.ru.trim() !== "" && t.en.trim() !== ""), JSON.stringify(t)).toBe(true);
        expect(t.en, t.en).not.toMatch(CYRILLIC);
        if (/[a-z]{4,}/.test(t.en)) expect(t.ru, t.en).toMatch(CYRILLIC);
      }
    });

    it("explains every task, and promises no profit", () => {
      for (const t of s.tasks) {
        expect(t.prompt.ru.length, t.id).toBeGreaterThan(10);
        expect(t.explanation.ru.length, t.id).toBeGreaterThan(40);
      }
      const all = texts(s).flatMap((t) => [t.ru, t.en]).join("\n");
      expect(all).not.toMatch(/гарантированн\S* (прибыл|доход)|без риска|guaranteed (profit|return)|risk-free/i);
    });
  });

  it("choice tasks: unique choices with feedback, right answers among them, the right number of them", () => {
    for (const t of choiceTasks) {
      const ids = t.choices.map((c) => c.id);
      expect(ids, t.id).toEqual("abcdef".slice(0, ids.length).split(""));
      expect(ids.length, t.id).toBeGreaterThanOrEqual(3);
      for (const c of t.choices) expect(c.feedback.ru.length, `${t.id}/${c.id}`).toBeGreaterThan(3);
      for (const id of t.correct) expect(ids, t.id).toContain(id);
      expect(new Set(t.correct).size, t.id).toBe(t.correct.length);
      if (t.kind === "single" || t.kind === "scenario") expect(t.correct, t.id).toHaveLength(1);
      if (t.kind === "multiple") expect(t.correct.length, t.id).toBeGreaterThanOrEqual(2);
      // never «all of the above»: at least one choice is wrong
      expect(t.correct.length, t.id).toBeLessThan(ids.length);
      // a mistake-finding task lists the record it refers to
      if (t.kind === "mistake") expect(t.context?.length, t.id).toBeGreaterThanOrEqual(3);
    }
  });

  it("numeric tasks: the shown answer appears in the worked solution in both languages; traps are really wrong", () => {
    for (const t of numericTasks) {
      expect(Number.isFinite(t.answer), t.id).toBe(true);
      // the stored answer is already at the asked precision
      expect(t.answer, t.id).toBe(Math.round(t.answer * 10 ** t.decimals) / 10 ** t.decimals);
      expect(t.solution.length, t.id).toBeGreaterThan(0);
      const enShown = formatNumber(Math.abs(t.answer), t.decimals, "en");
      const ruShown = formatNumber(Math.abs(t.answer), t.decimals, "ru");
      expect(t.solution.map((x) => x.en).join(" "), `${t.id} ${enShown}`).toContain(enShown);
      expect(t.solution.map((x) => x.ru).join(" "), `${t.id} ${ruShown}`).toContain(ruShown);
      for (const trap of t.traps ?? []) expect(trap.value, `${t.id} trap`).not.toBe(t.answer);
      // the right answer is accepted in both languages, bare and with the unit as the interface shows it
      for (const lang of ["ru", "en"] as const) {
        const number = formatNumber(t.answer, t.decimals, lang).replace(/ /g, " ");
        expect(checkNumeric(t, number).correct, `${t.id} ${number}`).toBe(true);
        const unit = (lang === "ru" ? ru : en).academy.practice.units[t.unit];
        if (unit) expect(checkNumeric(t, `${number} ${unit}`).correct, `${t.id} ${number} ${unit}`).toBe(true);
      }
      for (const trap of t.traps ?? []) expect(checkNumeric(t, String(trap.value)).trap, `${t.id} ${trap.value}`).toBe(trap.feedback);
    }
  });

  it("every unit the interface shows is one the answer check accepts", () => {
    for (const unit of Object.keys(UNIT_SUFFIXES) as AnswerUnit[]) {
      for (const dict of [ru, en]) {
        const shown = dict.academy.practice.units[unit].toLowerCase();
        if (unit === "none") expect(shown).toBe("");
        else expect(UNIT_SUFFIXES[unit], `${unit}: ${shown}`).toContain(shown);
      }
    }
  });
});

describe("the review package (docs/academy-ac3-review-package.md)", () => {
  it("lists every task with its right answer, so the registry cannot drift from the files", () => {
    const doc = readFileSync(join(process.cwd(), "docs/academy-ac3-review-package.md"), "utf8");
    for (const t of allTasks) {
      const row = doc.split("\n").find((line) => line.startsWith(`| \`${t.id}\` |`));
      expect(row, t.id).toBeDefined();
      if (t.kind === "numeric") expect(row, t.id).toContain(formatNumber(t.answer, t.decimals, "ru"));
      else for (const id of t.correct) expect(row, `${t.id}/${id}`).toContain(`${id}) ${t.choices.find((c) => c.id === id)!.text.ru}`);
      expect(row, t.id).toContain(`#${t.section})`);
    }
  });
});

describe("self-review fixes stay fixed (review package, 2026-12-03)", () => {
  it("pr-psychology-04 asks for a condition checkable against facts, and a feeling is not one", () => {
    const t = choiceTasks.find((x) => x.id === "pr-psychology-04")!;
    expect(t.prompt.ru).toContain("проверить по фактам");
    expect(t.prompt.en).toContain("check against facts");
    expect(t.choices.find((c) => c.id === "c")!.feedback.en).toContain("the condition is a feeling that cannot be checked against facts");
    expect(t.correct).toEqual(["b"]);
  });
});

describe("checking answers", () => {
  // the numeric input contract (lib/academy/practice.ts → readAnswer), right and wrong formats per unit
  const READS: [string, AnswerUnit, number, number][] = [
    ["0,34", "lot", 0.34, 2], [" 0.34 ", "lot", 0.34, 2], ["0,34 лота", "lot", 0.34, 2], ["0.34lot", "lot", 0.34, 2], ["0,340", "lot", 0.34, 2],
    ["1 234,5", "usd", 1234.5, 1], ["1 234 567", "none", 1234567, 0], ["−0,86", "r", -0.86, 2], ["-0.86 R", "r", -0.86, 2], ["−0,86R", "r", -0.86, 2],
    ["+15 $", "usd", 15, 0], ["$80", "usd", 80, 0], ["80 USD", "usd", 80, 0], ["−$5", "usd", -5, 0], ["40%", "percent", 40, 0], ["40 %", "percent", 40, 0],
    ["30k", "thousands", 30, 0], ["30 тыс.", "thousands", 30, 0], ["30 тыс", "thousands", 30, 0], ["20 pips", "pips", 20, 0], ["20 пунктов", "pips", 20, 0],
    ["1,1004", "none", 1.1004, 4], ["2", "none", 2, 0],
  ];
  for (const [input, unit, value, decimals] of READS) {
    it(`reads «${input}» as ${value} (${unit})`, () => expect(readAnswer(input, unit)).toEqual({ ok: true, value, decimals }));
  }
  const REJECTS: [string, AnswerUnit, "unreadable" | "unit"][] = [
    ["80%", "usd", "unit"], ["80 $", "percent", "unit"], ["$40", "percent", "unit"], ["30k", "usd", "unit"], ["1,1004 pips", "none", "unit"], ["0,34 R", "lot", "unit"],
    ["1R.17", "r", "unreadable"], ["3 0", "thousands", "unreadable"], ["1 23", "none", "unreadable"], ["1,2,3", "none", "unreadable"], ["1.2.3", "none", "unreadable"],
    ["$80$", "usd", "unreadable"], ["80 $ $", "usd", "unreadable"], ["abc", "none", "unreadable"], ["", "none", "unreadable"], [",5", "none", "unreadable"],
    ["0,34 лотаx", "lot", "unreadable"], ["1e3", "none", "unreadable"], ["около трети", "lot", "unreadable"],
  ];
  for (const [input, unit, reason] of REJECTS) {
    it(`rejects «${input}» for ${unit}: ${reason}`, () => expect(readAnswer(input, unit)).toEqual({ ok: false, reason }));
  }

  it("MAJOR 1 (Codex): a foreign unit, a broken number and an over-precise answer are not counted as right", () => {
    const slippage = numericTasks.find((x) => x.id === "pr-order-types-02")!; // $80
    expect(checkNumeric(slippage, "80").correct).toBe(true);
    expect(checkNumeric(slippage, "$80").correct).toBe(true);
    expect(checkNumeric(slippage, "80%")).toEqual({ correct: false, wrongUnit: true });
    const loss = numericTasks.find((x) => x.id === "pr-risk-mgmt-02")!; // 1.17R
    expect(checkNumeric(loss, "1R.17")).toEqual({ correct: false, unreadable: true });
    expect(checkNumeric(loss, "1,17 R").correct).toBe(true);
    const surprise = numericTasks.find((x) => x.id === "pr-macro-indicators-02")!; // 30k
    expect(checkNumeric(surprise, "3 0")).toEqual({ correct: false, unreadable: true });
    expect(checkNumeric(surprise, "30k").correct).toBe(true);
    expect(checkNumeric(surprise, "30 тыс.").correct).toBe(true);
    // MINOR 1: the asked precision is exact — 1,95 is not 1,94, and 0,3401 lot is not a size on a 0,01 step
    const real = numericTasks.find((x) => x.id === "pr-policy-rate-02")!;
    expect(checkNumeric(real, "1,95").correct).toBe(false);
    expect(checkNumeric(real, "1,9417")).toEqual({ correct: false, tooPrecise: true });
    const size = numericTasks.find((x) => x.id === "pr-risk-mgmt-01")!;
    expect(checkNumeric(size, "0,3401")).toEqual({ correct: false, tooPrecise: true });
    expect(checkNumeric(size, "0,340").correct).toBe(true);
    expect(checkNumeric(size, "0,3428")).toEqual({ correct: false, tooPrecise: true }); // the exact 120 ÷ 350, not yet on the 0,01 step
    expect(checkNumeric(size, "0,347").trap?.en).toContain("Round down"); // a size that would round up to 0,35
    expect(checkNumeric(size, "0,33")).toEqual({ correct: false, tooPrecise: false });
  });

  it("accepts a choice only when the chosen set equals the right one", () => {
    const t = choiceTasks.find((x) => x.id === "pr-market-participants-03")!;
    expect(checkChoice(t, ["a", "c"]).correct).toBe(true);
    expect(checkChoice(t, ["c", "a"]).correct).toBe(true);
    expect(checkChoice(t, ["a"]).correct).toBe(false);
    expect(checkChoice(t, ["a", "b", "c"]).correct).toBe(false);
  });

  it("names the typical mistake behind a wrong number and tells an unreadable one apart", () => {
    const t = numericTasks.find((x) => x.id === "pr-risk-mgmt-01")!;
    expect(checkNumeric(t, "0,34")).toEqual({ correct: true });
    expect(checkNumeric(t, "0.35").trap?.en).toContain("Round down");
    expect(checkNumeric(t, "0,5")).toEqual({ correct: false, tooPrecise: false });
    expect(checkNumeric(t, "около трети")).toEqual({ correct: false, unreadable: true });
  });

  it("waits for an answer, and counts a whole attempt", () => {
    const [a, b] = [choiceTasks[0], numericTasks[0]];
    expect(answered(a, undefined)).toBe(false);
    expect(answered(a, { kind: "choice", ids: [] })).toBe(false);
    expect(answered(b, { kind: "numeric", text: "  " })).toBe(false);
    expect(answered(b, { kind: "numeric", text: "1" })).toBe(true);
    const verdicts = { [a.id]: check(a, { kind: "choice", ids: a.correct }), [b.id]: check(b, { kind: "numeric", text: "999999" }) };
    expect(summarize([a, b] as PracticeTask[], verdicts)).toEqual({ total: 2, correct: 1, wrongIds: [b.id] });
  });

  it("formats numbers for each language", () => {
    expect(formatNumber(0.34, 2, "ru")).toBe("0,34");
    expect(formatNumber(1.1004, 4, "en")).toBe("1.1004");
    expect(formatNumber(-0.86, 2, "ru")).toBe("−0,86");
    expect(formatNumber(8000, 0, "en")).toBe("8,000");
  });
});
