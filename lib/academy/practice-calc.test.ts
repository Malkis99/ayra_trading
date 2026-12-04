import { describe, expect, it } from "vitest";
import { PRACTICE_SETS } from "@/content/academy/practice";
import { SWING_TASK_HIGHS } from "@/content/academy/practice/market-structure";
import type { NumericTask } from "@/content/academy/types";
import { averageFill, breakevenWinRate, drawdownAfterLosses, expectancy, positionSize, recoveryGain } from "./calc";

// Every numeric practice answer, recomputed here from the task's data — independently of the number written in the task.
// A new numeric task without a line here fails the last test.

const PIP = 0.0001;
const round = (x: number, decimals: number) => Math.round(x * 10 ** decimals) / 10 ** decimals;

/** Swing highs: above the highs of n candles on each side. */
function swingHighs(highs: number[], n: number): number {
  let count = 0;
  for (let i = n; i < highs.length - n; i += 1) {
    const around = [...highs.slice(i - n, i), ...highs.slice(i + 1, i + 1 + n)];
    if (around.every((h) => highs[i] > h)) count += 1;
  }
  return count;
}

/** The best ask after a market buy has taken `quantity` from the listed offers. */
function bestAskAfter(levels: { price: number; size: number }[], quantity: number): number {
  let left = quantity;
  for (const level of levels) {
    if (left < level.size) return level.price;
    left -= level.size;
  }
  throw new Error("book exhausted");
}

const RECOMPUTED: Record<string, () => number> = {
  "pr-market-participants-02": () => bestAskAfter([{ price: 1.1002, size: 1 }, { price: 1.1003, size: 2 }, { price: 1.1004, size: 3 }], 4),
  "pr-order-types-02": () => {
    const fill = averageFill([{ price: 1.2501, size: 1 }, { price: 1.2502, size: 2 }, { price: 1.2504, size: 5 }], 5);
    return ((fill - 1.2501) / PIP) * 10 * 5;
  },
  "pr-order-types-03": () => (1.2003 - 1.1983) / PIP,
  "pr-market-structure-03": () => swingHighs(SWING_TASK_HIGHS, 2),
  "pr-macro-indicators-02": () => 210 - 180,
  "pr-policy-rate-02": () => ((1 + 0.05) / (1 + 0.03) - 1) * 100,
  "pr-risk-mgmt-01": () => positionSize(8000, 0.015, 35, 10),
  "pr-risk-mgmt-02": () => {
    const lots = positionSize(8000, 0.015, 35, 10);
    return (41 * 10 * lots) / (35 * 10 * lots);
  },
  "pr-risk-mgmt-03": () => breakevenWinRate(1.5) * 100,
  "pr-risk-mgmt-04": () => expectancy(0.35, 250, 100) - 8,
  "pr-drawdown-01": () => recoveryGain(0.25) * 100,
  "pr-drawdown-02": () => drawdownAfterLosses(0.03, 6) * 100,
  "pr-journal-02": () => -6 / 7,
};

const numeric = PRACTICE_SETS.flatMap((s) => s.tasks).filter((t): t is NumericTask => t.kind === "numeric");

describe("numeric practice answers, recomputed", () => {
  for (const t of numeric) {
    it(`${t.id}: ${t.prompt.en}`, () => {
      const compute = RECOMPUTED[t.id];
      expect(compute, "no independent recomputation for this task").toBeDefined();
      const value = compute();
      // the stored answer is exactly the recomputed value rounded to the asked precision
      expect(t.answer).toBe(round(value, t.decimals));
    });
  }

  it("MAJOR 2 (Codex) pr-drawdown-02: six planned losses from the peak — 5,85% at 1%, 16,70% at 3%, 26,49% at 5%", () => {
    expect((drawdownAfterLosses(0.01, 6) * 100).toFixed(2)).toBe("5.85");
    expect((drawdownAfterLosses(0.03, 6) * 100).toFixed(2)).toBe("16.70");
    expect((drawdownAfterLosses(0.05, 6) * 100).toFixed(2)).toBe("26.49");
    const task = PRACTICE_SETS.flatMap((s) => s.tasks).find((t) => t.id === "pr-drawdown-02")!;
    for (const [en, ru] of [["5.85%", "5,85%"], ["16.70%", "16,70%"], ["26.49%", "26,49%"]]) {
      expect(task.explanation.en).toContain(en);
      expect(task.explanation.ru).toContain(ru);
    }
    // the old claim — five percent losses wipe out nearly half the account in this streak — is gone
    expect(JSON.stringify(task)).not.toMatch(/почти половина|nearly half/);
    expect(task.context![0].en).toContain("at its peak");
    expect(task.context![0].en).toContain("every loss equals the planned one");
    expect(task.prompt.ru).toContain("от максимума");
  });

  it("MAJOR 3 (Codex) pr-risk-mgmt-03: the question itself states the model behind 40%", () => {
    const task = PRACTICE_SETS.flatMap((s) => s.tasks).find((t) => t.id === "pr-risk-mgmt-03")!;
    expect(task.prompt.ru).toContain("средний выигрыш +1,5R, средний проигрыш −1R, издержек нет");
    expect(task.prompt.en).toContain("the average win is +1.5R, the average loss −1R, no costs");
    expect(breakevenWinRate(1.5)).toBeCloseTo(0.4, 12);
  });

  it("MAJOR 4 (Codex) pr-macro-indicators-03: the basis of comparison is given, and −10k is called surprise plus revision", () => {
    const task = PRACTICE_SETS.flatMap((s) => s.tasks).find((t) => t.id === "pr-macro-indicators-03")!;
    expect(task.context!.map((c) => c.en).join(" ")).toContain("Consensus for the new month: +180k. Actual: +210k.");
    expect(task.context!.map((c) => c.en).join(" ")).toContain("The consensus has no forecast of the revision.");
    expect(task.explanation.en).toContain("−10k is the surprise plus the revision");
    expect(task.explanation.ru).toContain("−10 тыс. — сумма сюрприза и пересмотра");
  });

  it("recomputes every numeric task and nothing else", () => {
    expect(Object.keys(RECOMPUTED).sort()).toEqual(numeric.map((t) => t.id).sort());
  });

  it("pr-macro-indicators-03: the revision outweighs the surprise, as its right answer says", () => {
    const surprise = 210 - 180;
    const revision = 110 - 150;
    expect(surprise + revision).toBe(-10);
    const task = PRACTICE_SETS.flatMap((s) => s.tasks).find((t) => t.id === "pr-macro-indicators-03")!;
    const right = task.kind !== "numeric" ? task.choices.find((c) => c.id === task.correct[0])! : undefined;
    expect(right?.text.ru).toContain("на 10 тыс. меньше");
    expect(right?.text.en).toContain("10k fewer jobs");
    expect(JSON.stringify(task)).not.toMatch(/частично|partly/);
  });

  it("trap values come from the mistakes they describe", () => {
    expect(round(0.35 * 35 * 10, 2)).toBe(122.5); // rounding up the size
    expect(swingHighs(SWING_TASK_HIGHS, 1)).toBe(3); // the N = 1 rule
    expect(round((41 * 10 * 0.34) / 120, 2)).toBe(1.16); // dividing by the budget instead of 1R
    expect(round((1 / 1.5) * 100, 2)).toBe(66.67); // 1 ÷ R instead of 1 ÷ (1 + R)
    expect(round(expectancy(0.35, 250, 100) - 16, 1)).toBe(6.5); // costs subtracted twice
    expect(round(-6 / 25, 2)).toBe(-0.24); // dividing by all trades
    expect(round(120 / 35, 2)).toBe(3.43); // leaving out the pip value
  });
});
