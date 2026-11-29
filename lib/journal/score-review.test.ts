import { describe, expect, it, vi } from "vitest";
import type { Strategy, Trade } from "./types";
import { canReviewScore, persistReviewedTrade, reviewScore, ruleSummary } from "./score-review";

const strategy: Strategy = { id: "s", version: 2, name: "Test", color: "#50348f", tags: [], createdAt: "2026-11-29T00:00:00Z", rules: [
  { id: "one", text: "One", group: "entry", weight: "required" }, { id: "two", text: "Two", group: "exit", weight: "optional" },
] };
const trade: Trade = { id: "t", accountId: "a", instrument: "EURUSD", direction: "long", status: "closed", openedAt: "2026-11-28T10:00:00Z", createdAt: "2026-11-28T10:00:00Z", updatedAt: "2026-11-28T10:00:00Z", schemaVersion: 6, result: "win", emotions: [], mistakes: [], source: "manual", verification: "unverified", strategyId: "s", strategyVersion: 2, ruleChecks: { one: "passed", two: "na" } };

describe("historical score review", () => {
  it("100% rules plus early entry = 85; removing the mistake restores 100 without linking PnL", () => {
    const penalized = reviewScore({ ...trade, mistakes: ["early_entry"], pnlMoney: 500 }, strategy);
    expect(penalized.trade.processScore).toBe(85);
    expect(penalized.trade.processScoreSnapshot?.components).toEqual([{ key: "rules", score: 100, weight: 100, rawContribution: 100 }]);
    expect(penalized.trade.processScoreSnapshot?.mistakesPenalty).toBe(15);
    const corrected = reviewScore({ ...penalized.trade, mistakes: [], pnlMoney: -500 }, strategy);
    expect(corrected.trade.processScore).toBe(100);
    expect(corrected.trade.processScoreSnapshot?.mistakesPenalty).toBe(0);
    expect(ruleSummary(trade, strategy)).toBe("1/1");
  });
  it("unknown versions, missing strategy and future formula preserve the exact historical snapshot", () => {
    const scored = reviewScore(trade, strategy).trade;
    for (const candidate of [{ ...scored, strategyVersion: 1 }, { ...scored, strategyVersion: null }, { ...scored, processScoreSnapshot: { ...scored.processScoreSnapshot!, formulaVersion: "2.0" } }]) {
      const before = JSON.stringify(candidate);
      expect(canReviewScore(candidate, strategy)).toBe(false);
      expect(reviewScore(candidate, strategy)).toEqual({ status: "blocked", trade: candidate });
      expect(JSON.stringify(candidate)).toBe(before);
    }
    expect(reviewScore(scored, null).status).toBe("blocked");
  });
  it("unchanged assessment retains its calculatedAt and never writes", () => {
    const saved = reviewScore(trade, strategy, null, "2026-11-28T12:00:00Z").trade;
    const save = vi.fn();
    const result = persistReviewedTrade(saved, () => saved, save, fresh => reviewScore(fresh, strategy, null, "2026-11-29T12:00:00Z").trade);
    expect(result).toBe(saved); expect(save).not.toHaveBeenCalled();
    expect(reviewScore(saved, strategy).status).toBe("unchanged");
  });
  it("N/A is excluded, no applicable components does not invent 100", () => {
    expect(ruleSummary({ ...trade, ruleChecks: { one: "failed", two: "na" } }, strategy)).toBe("0/1");
    expect(ruleSummary({ ...trade, ruleChecks: { one: "na", two: "na" } }, strategy)).toBe("—");
    expect(reviewScore({ ...trade, ruleChecks: {} }, strategy).trade.processScore).toBeNull();
  });
  it("confirmed persistence returns the actual saved object; failure never returns success", () => {
    const saved = { ...trade, updatedAt: "2026-11-29T12:00:00Z" };
    const result = persistReviewedTrade(trade, () => trade, () => saved, fresh => ({ ...fresh, session: "london" }));
    expect(result).toBe(saved);
    expect(() => persistReviewedTrade(trade, () => trade, () => { throw new Error("No storage"); }, fresh => ({ ...fresh, session: "london" }))).toThrow("No storage");
  });
  it("stale/deleted trades are not overwritten", () => {
    const save = vi.fn();
    for (const fresh of [null, { ...trade, deletedAt: "2026-11-29T12:00:00Z" }, { ...trade, updatedAt: "new" }]) {
      expect(() => persistReviewedTrade(trade, () => fresh, save, row => ({ ...row, instrument: "GBPUSD" }))).toThrow();
    }
    expect(save).not.toHaveBeenCalled();
  });
});
