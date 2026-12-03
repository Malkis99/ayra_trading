import { describe, expect, it } from "vitest";
import { MATERIALS } from "@/content/academy/materials";
import {
  averageFill, breakevenWinRate, drawdownAfterLosses, expectancy, losingStreakProbability, positionSize, recoveryGain, ruinProbability,
} from "./calc";

// Every worked example of the AC-2 materials, recomputed. Each number is also looked up in the material that teaches it
// (EN with a point, RU with a comma), so a changed figure in a material or a wrong formula fails here.

const textOf = (topic: string) => JSON.stringify(MATERIALS.find((m) => m.topic === topic));
const pct = (x: number) => (x * 100).toFixed(1);
const both = (topic: string, en: string, ru = en.replace(/(\d)\.(\d)/g, "$1,$2")) => {
  const t = textOf(topic);
  expect(t, en).toContain(en);
  expect(t, ru).toContain(ru);
};

describe("calculations behind the materials", () => {
  it("position size: $10,000 at 1%, stops of 25 and 30 pips, $10 per pip per lot", () => {
    expect(positionSize(10_000, 0.01, 25, 10)).toBeCloseTo(0.4, 10);
    expect(positionSize(10_000, 0.01, 30, 10)).toBeCloseTo(0.33, 10);
    expect(0.34 * 30 * 10).toBeCloseTo(102, 10); // rounding up would risk $102
    both("topic_risk_mgmt", "0.40 lot", "0,40 лота");
    both("topic_risk_mgmt", "0.33 lot", "0,33 лота");
    expect(textOf("topic_risk_mgmt")).toContain("$102");
  });

  it("the stop caps the planned loss only: an exit 5 pips beyond a 30-pip stop on 0.33 lot", () => {
    expect(30 * 10 * 0.33).toBeCloseTo(99, 10);
    expect(35 * 10 * 0.33).toBeCloseTo(115.5, 10);
    both("topic_risk_mgmt", "30 × 10 × 0.33 = $99", "30 × 10 × 0,33 = 99 $");
    both("topic_risk_mgmt", "35 × 10 × 0.33 = $115.50", "35 × 10 × 0,33 = 115,50 $");
    both("topic_risk_mgmt", "$16.50", "16,50 $");
    // 1R is the risk of the size actually chosen ($99), not the $100 budget
    expect((115.5 / 99).toFixed(2)).toBe("1.17");
    expect((0.33 * 30 * 10) / 10_000).toBeCloseTo(0.0099, 10);
    both("topic_risk_mgmt", "≈ −1.17R", "≈ −1,17R");
    both("topic_risk_mgmt", "0.99% of the account", "0,99% счёта");
  });

  it("the spread counted once: fill-to-fill and bid-chart-plus-entry-spread both give 10 pips", () => {
    const pip = 0.0001;
    const fills = Math.round((1.1001 - 1.0991) / pip);
    const chart = Math.round((1.1 - 1.0991) / pip) + Math.round((1.1001 - 1.1) / pip);
    expect(fills).toBe(10);
    expect(chart).toBe(10);
    both("topic_order_types", "1.1001 − 1.0991 = 10 pips", "1,1001 − 1,0991 = 10 пунктов");
    both("topic_order_types", "9 pips, plus 1 pip of entry spread = 10 pips", "9 пунктов, плюс спред на входе 1 пункт = 10 пунктов");
  });

  it("break-even win rate 1/(1+R) and expectancy of 40% winners at 2R", () => {
    expect(pct(breakevenWinRate(1))).toBe("50.0");
    expect(pct(breakevenWinRate(2))).toBe("33.3");
    expect(pct(breakevenWinRate(3))).toBe("25.0");
    both("topic_risk_mgmt", "33.3%");
    expect(expectancy(0.4, 200, 100)).toBeCloseTo(20, 10);
    expect(textOf("topic_risk_mgmt")).toContain("80 − 60 = +$20");
    expect(0.4 * 2 - 0.6 * 1).toBeCloseTo(0.2, 10); // +0.2R per trade, drawdown topic
    both("topic_drawdown", "+0.2R");
  });

  it("drawdown recovery and losses in a row", () => {
    expect([0.1, 0.2, 0.3, 0.5, 0.8].map((d) => pct(recoveryGain(d)))).toEqual(["11.1", "25.0", "42.9", "100.0", "400.0"]);
    for (const v of ["11.1%", "42.9%", "400%"]) both("topic_drawdown", v);
    expect([0.01, 0.02, 0.05].map((r) => pct(drawdownAfterLosses(r, 10)))).toEqual(["9.6", "18.3", "40.1"]);
    for (const v of ["9.6%", "18.3%", "40.1%"]) both("topic_drawdown", v);
    expect(Math.round(recoveryGain(drawdownAfterLosses(0.05, 10)) * 100)).toBe(67); // «about 67%»
    expect(textOf("topic_drawdown")).toContain("about 67%");
  });

  it("losing streaks in 100 trades (exact)", () => {
    expect(pct(losingStreakProbability(100, 5, 0.5))).toBe("81.0");
    expect(pct(losingStreakProbability(100, 8, 0.5))).toBe("17.0");
    expect(pct(losingStreakProbability(100, 5, 0.6))).toBe("97.6");
    expect(pct(losingStreakProbability(100, 8, 0.6))).toBe("49.0");
    for (const v of ["81.0%", "17.0%", "97.6%", "49.0%"]) both("topic_drawdown", v);
    // a sanity check of the method: one trade, a «streak» of one loss = the loss probability
    expect(losingStreakProbability(1, 1, 0.6)).toBeCloseTo(0.6, 12);
    expect(losingStreakProbability(2, 2, 0.5)).toBeCloseTo(0.25, 12);
  });

  it("risk of ruin: falling to 50% within 200 trades, 40% winners at 2R", () => {
    const at = (r: number) => ruinProbability(200, 0.4, r, 2, 0.5);
    expect(at(0.01)).toBeLessThan(0.001);
    expect(at(0.02)).toBeGreaterThanOrEqual(0.0005);
    expect(at(0.02)).toBeLessThan(0.0015);
    expect(pct(at(0.05))).toBe("10.7");
    expect(pct(at(0.1))).toBe("43.3");
    for (const v of ["under 0.1%", "about 0.1%", "10.7%", "43.3%"]) expect(textOf("topic_drawdown"), v).toContain(v);
    for (const v of ["менее 0,1%", "около 0,1%", "10,7%", "43,3%"]) expect(textOf("topic_drawdown"), v).toContain(v);
  });

  it("market order slippage and the cost of the spread", () => {
    const fill = averageFill([{ price: 1.1002, size: 2 }, { price: 1.1003, size: 3 }], 4);
    expect(fill).toBeCloseTo(1.10025, 10);
    const pips = (fill - 1.1002) / 0.0001;
    expect(pips).toBeCloseTo(0.5, 6);
    expect(pips * 10 * 4).toBeCloseTo(20, 6);
    both("topic_order_types", "1.10025");
    expect(textOf("topic_order_types")).toContain("0.5 × $10 × 4 lots = $20");
    expect(1 * 10 * 0.5).toBe(5);
    expect(textOf("topic_order_types")).toContain("1 pip × $10 × 0.5 = $5");
    expect(() => averageFill([{ price: 1, size: 1 }], 2)).toThrow();
  });

  it("real rate ≈ nominal − inflation in the example", () => {
    expect(4 - 3).toBe(1);
    expect(3 - 4).toBe(-1);
    expect(textOf("topic_policy_rate")).toContain("rate 4%, inflation 3% → real ≈ +1%");
  });
});
