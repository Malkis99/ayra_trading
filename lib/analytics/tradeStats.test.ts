import { describe, it, expect } from "vitest";
import { computeTradeStats } from "./tradeStats";

describe("computeTradeStats", () => {
  it("empty", () => {
    const s = computeTradeStats([]);
    expect(s.totalTrades).toBe(0);
    expect(s.winRate).toBeNull();
    expect(s.profitFactor).toBeNull();
    expect(s.expectancy).toBeNull();
    expect(s.maxDrawdown).toBe(0);
    expect(s.longestWinStreak).toBe(0);
    expect(s.longestLossStreak).toBe(0);
    expect(s.currentStreak).toBe(0);
    expect(s.rCount).toBe(0);
    expect(s.totalR).toBe(0);
    expect(s.avgR).toBeNull();
    expect(s.avgWin).toBeNull();
    expect(s.avgLoss).toBeNull();
  });

  it("basic", () => {
    const s = computeTradeStats([{ pnl: 100 }, { pnl: -50 }, { pnl: 0 }, { pnl: 200 }, { pnl: -100 }, { pnl: -25 }]);
    expect(s.totalTrades).toBe(6);
    expect(s.wins).toBe(2);
    expect(s.losses).toBe(3);
    expect(s.breakeven).toBe(1);
    expect(s.winRate).toBeCloseTo(0.333333, 5);
    expect(s.profitFactor).toBeCloseTo(1.7142857, 5);
    expect(s.expectancy).toBeCloseTo(20.833333, 5);
    expect(s.avgWin).toBe(150);
    expect(s.avgLoss).toBeCloseTo(58.333333, 5);
    expect(s.maxDrawdown).toBe(125);
    expect(s.longestWinStreak).toBe(1);
    expect(s.longestLossStreak).toBe(2);
    expect(s.currentStreak).toBe(-2);
  });

  it("rMultiple", () => {
    const s = computeTradeStats([
      { pnl: 1, rMultiple: 2 },
      { pnl: 1, rMultiple: -1 },
      { pnl: 1, rMultiple: 0 },
      { pnl: 1, rMultiple: 1.5 },
      { pnl: 1, rMultiple: -1 },
      { pnl: 1, rMultiple: null },
    ]);
    expect(s.rCount).toBe(5);
    expect(s.totalR).toBe(1.5);
    expect(s.avgR).toBe(0.3);
  });

  it("invalid pnl ignored", () => {
    const s = computeTradeStats([
      { pnl: NaN, rMultiple: 1 },
      { pnl: 50, rMultiple: Infinity },
      { pnl: -10, rMultiple: -1 },
    ]);
    expect(s.totalTrades).toBe(2);
    expect(s.winRate).toBe(0.5);
    expect(s.profitFactor).toBe(5);
    expect(s.expectancy).toBe(20);
    expect(s.rCount).toBe(1);
    expect(s.totalR).toBe(-1);
    expect(s.avgR).toBe(-1);
  });

  it("all wins", () => {
    const s = computeTradeStats([{ pnl: 10 }, { pnl: 20 }]);
    expect(s.profitFactor).toBeNull();
    expect(s.maxDrawdown).toBe(0);
    expect(s.longestWinStreak).toBe(2);
    expect(s.currentStreak).toBe(2);
    expect(s.avgLoss).toBeNull();
  });

  it("all losses", () => {
    const s = computeTradeStats([{ pnl: -10 }, { pnl: -20 }]);
    expect(s.profitFactor).toBe(0);
    expect(s.maxDrawdown).toBe(30);
    expect(s.longestLossStreak).toBe(2);
    expect(s.currentStreak).toBe(-2);
    expect(s.avgWin).toBeNull();
  });

  it("breakeven resets current streak", () => {
    const s = computeTradeStats([{ pnl: 10 }, { pnl: 0 }]);
    expect(s.currentStreak).toBe(0);
  });

  it("all breakeven", () => {
    const s = computeTradeStats([{ pnl: 0 }, { pnl: 0 }]);
    expect(s.wins).toBe(0);
    expect(s.losses).toBe(0);
    expect(s.breakeven).toBe(2);
    expect(s.winRate).toBe(0);
    expect(s.profitFactor).toBeNull();
    expect(s.expectancy).toBe(0);
    expect(s.avgWin).toBeNull();
    expect(s.avgLoss).toBeNull();
  });

  it("max value", () => {
    const s = computeTradeStats([{ pnl: Number.MAX_VALUE }, { pnl: Number.MAX_VALUE }]);
    expect(s.maxDrawdown).toBe(0);
    expect(s.expectancy).toBeNull();
    expect(s.profitFactor).toBeNull();
    expect(s.avgWin).toBeNull();
    for (const v of Object.values(s)) {
      expect(v === null || Number.isFinite(v), `field not null/finite: ${v}`).toBe(true);
    }
  });

  it("grossLoss overflow gives null profitFactor", () => {
    const s = computeTradeStats([{ pnl: 1e308 }, { pnl: -1e308 }, { pnl: -1e308 }]);
    expect(s.profitFactor).toBeNull();
  });

  it("profitFactor overflow to Infinity gives null", () => {
    const s = computeTradeStats([{ pnl: 1e300 }, { pnl: -1e-300 }]);
    expect(s.profitFactor).toBeNull();
  });

  it("rMultiple overflow avgR null", () => {
    const s = computeTradeStats([
      { pnl: 1, rMultiple: Number.MAX_VALUE },
      { pnl: 1, rMultiple: Number.MAX_VALUE },
    ]);
    expect(s.avgR).toBeNull();
    expect(s.totalR).toBe(0);
  });

  it("win after loss resets streak to 1", () => {
    const s = computeTradeStats([{ pnl: -10 }, { pnl: 10 }]);
    expect(s.currentStreak).toBe(1);
    expect(s.longestWinStreak).toBe(1);
  });

  it("breakeven resets current loss streak mid-sequence", () => {
    const s = computeTradeStats([{ pnl: -10 }, { pnl: 0 }, { pnl: -20 }]);
    expect(s.longestLossStreak).toBe(1);
    expect(s.currentStreak).toBe(-1);
  });
});