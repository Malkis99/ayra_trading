import { describe, it, expect } from "vitest";
import { calculateJournalAnalytics, calculateProcessOutcomeMatrix } from "./stats";
import { Trade, Account } from "./types";

const accUSD: Account = {
  id: "acc_usd",
  name: "Main USD Account",
  type: "personal",
  currency: "USD",
  startBalance: 10000,
  platform: "manual",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

function trade(overrides: Partial<Trade>): Trade {
  return {
    id: overrides.id ?? "t",
    accountId: "acc_usd",
    instrument: "EURUSD",
    direction: "long",
    status: "closed",
    openedAt: "2026-03-01T10:00:00.000Z",
    closedAt: "2026-03-01T11:00:00.000Z",
    result: "win",
    rMultiple: 1,
    pnlMoney: 100,
    emotions: [],
    mistakes: [],
    verification: "unverified",
    source: "manual",
    createdAt: "2026-03-01T10:00:00.000Z",
    updatedAt: "2026-03-01T11:00:00.000Z",
    schemaVersion: 1,
    ...overrides,
  };
}

describe("lib/journal/stats.ts — calculateJournalAnalytics (targeted cases)", () => {
  it("best/worst trade in R and money when best is neither first nor last", () => {
    // Sorted by openedAt: t1 first, t2 middle (best R & best money), t3 last (worst R & worst money).
    // Non-symmetric values so a sign/order/field mix-up gives a different number.
    // R: 1 + 7.5 - 3 = 5.5; best R = 7.5 (t2), worst R = -3 (t3).
    // Money: 100 + 750 - 300 = 550; best money = 750 (t2), worst money = -300 (t3).
    const trades: Trade[] = [
      trade({ id: "a", openedAt: "2026-03-01T10:00:00.000Z", rMultiple: 1, pnlMoney: 100, result: "win" }),
      trade({ id: "b", openedAt: "2026-03-02T10:00:00.000Z", rMultiple: 7.5, pnlMoney: 750, result: "win" }),
      trade({ id: "c", openedAt: "2026-03-03T10:00:00.000Z", rMultiple: -3, pnlMoney: -300, result: "loss" }),
    ];

    const res = calculateJournalAnalytics(trades, [accUSD]);

    expect(res.totalTrades).toBe(3);
    expect(res.bestTradeR).toBe(7.5);
    expect(res.worstTradeR).toBe(-3);
    expect(res.bestTradeMoney).toBe(750);
    expect(res.worstTradeMoney).toBe(-300);
    expect(res.totalR).toBeCloseTo(5.5);
    expect(res.expectancyR).toBeCloseTo(5.5 / 3);
    // grossProfitR = 1 + 7.5 = 8.5; grossLossR = 3; profitFactorR = 8.5 / 3
    expect(res.profitFactorR).toBeCloseTo(8.5 / 3);
    // totalMoney = 100 + 750 - 300 = 550
    expect(res.totalMoney).toBe(550);
  });

  it("averages and holding duration with trades missing closedAt", () => {
    // t1: closed, win, r=2, pnl=200, 60 min holding
    // t2: NO closedAt, loss, r=-4, pnl=-400 -> excluded from holding time
    // t3: closed, win, r=1, pnl=50, 30 min holding
    // totalR = 2 - 4 + 1 = -1; expectancyR = -1/3
    // avgWinR = (2 + 1) / 2 = 1.5; avgLossR = -4; payoff = 1.5 / 4 = 0.375
    // avgHoldingTimeMinutes = (60 + 30) / 2 = 45
    const trades: Trade[] = [
      trade({
        id: "a",
        openedAt: "2026-03-01T10:00:00.000Z",
        closedAt: "2026-03-01T11:00:00.000Z",
        rMultiple: 2,
        pnlMoney: 200,
        result: "win",
      }),
      trade({
        id: "b",
        openedAt: "2026-03-02T10:00:00.000Z",
        closedAt: undefined,
        rMultiple: -4,
        pnlMoney: -400,
        result: "loss",
      }),
      trade({
        id: "c",
        openedAt: "2026-03-03T10:00:00.000Z",
        closedAt: "2026-03-03T10:30:00.000Z",
        rMultiple: 1,
        pnlMoney: 50,
        result: "win",
      }),
    ];

    const res = calculateJournalAnalytics(trades, [accUSD]);

    expect(res.totalTrades).toBe(3);
    expect(res.knownRCount).toBe(3);
    expect(res.expectancyR).toBeCloseTo(-1 / 3);
    expect(res.avgWinR).toBe(1.5);
    expect(res.avgLossR).toBe(-4);
    expect(res.payoff).toBeCloseTo(0.375);
    expect(res.avgHoldingTimeMinutes).toBe(45);
  });

  it("win/loss streaks with a breakeven trade inside a series", () => {
    // Sequence: win, win, breakeven, loss, loss.
    // Breakeven resets both streaks, so longest win = 2, longest loss = 2.
    // R: 3 + 2 + 0 - 1 - 2 = 2
    const trades: Trade[] = [
      trade({ id: "a", openedAt: "2026-03-01T10:00:00.000Z", rMultiple: 3, pnlMoney: 300, result: "win" }),
      trade({ id: "b", openedAt: "2026-03-02T10:00:00.000Z", rMultiple: 2, pnlMoney: 200, result: "win" }),
      trade({ id: "c", openedAt: "2026-03-03T10:00:00.000Z", rMultiple: 0, pnlMoney: 0, result: "breakeven" }),
      trade({ id: "d", openedAt: "2026-03-04T10:00:00.000Z", rMultiple: -1, pnlMoney: -100, result: "loss" }),
      trade({ id: "e", openedAt: "2026-03-05T10:00:00.000Z", rMultiple: -2, pnlMoney: -200, result: "loss" }),
    ];

    const res = calculateJournalAnalytics(trades, [accUSD]);

    expect(res.totalTrades).toBe(5);
    expect(res.winsCount).toBe(2);
    expect(res.lossesCount).toBe(2);
    expect(res.breakevenCount).toBe(1);
    expect(res.longestWinStreak).toBe(2);
    expect(res.longestLossStreak).toBe(2);
    expect(res.totalR).toBe(2);
  });

  it("max drawdown in R and money when all trades lose", () => {
    // All losses: cumR = -2, -5; peakR stays 0 -> maxDrawdownR = 5 (peakR=1 would give 6).
    // cumMoney = -200, -500; peakMoney stays 0 -> maxDrawdownMoney = 500 (peakMoney=1 would give 600).
    const trades: Trade[] = [
      trade({ id: "a", rMultiple: -2, pnlMoney: -200, result: "loss" }),
      trade({ id: "b", rMultiple: -3, pnlMoney: -300, result: "loss" }),
    ];

    const res = calculateJournalAnalytics(trades, [accUSD]);

    expect(res.totalTrades).toBe(2);
    expect(res.maxDrawdownR).toBe(5);
    expect(res.maxDrawdownMoney).toBe(500);
  });

  it("trades per day is zero for empty array and calculated for non-empty with openedAt!=createdAt", () => {
    // Empty array: tradesPerDay stays 0.
    const emptyRes = calculateJournalAnalytics([], [accUSD]);
    expect(emptyRes.tradesPerDay).toBe(0);

    // Non-empty: trade a opened Mar 1 10:00, created Mar 2 10:00, closed Mar 1 11:00
    // trade b opened Mar 2 10:00, closed Mar 2 11:00
    // Correct: firstTime = Mar 1 10:00 (openedAt), lastTime = Mar 2 11:00 (closedAt), span = 1d 1h -> daysSpan = 2, tradesPerDay = 1.
    // Line 322 || became &&: firstTime = Mar 2 10:00 (createdAt), lastTime = Mar 2 11:00, span = 1h -> daysSpan = 1, tradesPerDay = 2.
    // Line 321 if flipped: block skipped, tradesPerDay = 0.
    const trades: Trade[] = [
      trade({
        id: "a",
        openedAt: "2026-03-01T10:00:00.000Z",
        createdAt: "2026-03-02T10:00:00.000Z",
        closedAt: "2026-03-01T11:00:00.000Z",
      }),
      trade({ id: "b", openedAt: "2026-03-02T10:00:00.000Z", closedAt: "2026-03-02T11:00:00.000Z" }),
    ];

    const res = calculateJournalAnalytics(trades, [accUSD]);

    expect(res.totalTrades).toBe(2);
    expect(res.tradesPerDay).toBe(1);
  });
});

describe("lib/journal/stats.ts — calculateProcessOutcomeMatrix (targeted cases)", () => {
  it("trade exactly on the process-score threshold, empty cell, and fallback flag", () => {
    // PROCESS_SCORE.THRESHOLDS: GOOD = 80, BAD = 50.
    // t1: processScore = 80 (exactly GOOD) -> good, win, r=5  -> goodWin
    // t2: processScore = 50 (exactly BAD threshold) -> NOT bad (bad is < 50), so medium -> mediumExecutionCount
    // t3: executionRating = 1 (bad), win, r=3 -> badWin
    // t4: executionRating = 5 (good), loss, r=-4 -> goodLoss
    // t5: executionRating = 3 (medium) -> mediumExecutionCount
    // t6: no rating, no score -> unrated
    // Expected:
    //   goodWinCount=1 goodWinAvgR=5 ; goodLossCount=1 goodLossAvgR=-4
    //   badWinCount=1 badWinAvgR=3 ; badLossCount=0 badLossAvgR=null (empty cell)
    //   mediumExecutionCount=2 ; unratedCount=1 ; usedProcessScoreFallback=true
    const trades: Trade[] = [
      trade({ id: "a", processScore: 80, executionRating: undefined, rMultiple: 5, pnlMoney: 500, result: "win" }),
      trade({ id: "b", processScore: 50, executionRating: undefined, rMultiple: -2, pnlMoney: -200, result: "loss" }),
      trade({ id: "c", processScore: undefined, executionRating: 1, rMultiple: 3, pnlMoney: 300, result: "win" }),
      trade({ id: "d", processScore: undefined, executionRating: 5, rMultiple: -4, pnlMoney: -400, result: "loss" }),
      trade({ id: "e", processScore: undefined, executionRating: 3, rMultiple: 1, pnlMoney: 100, result: "win" }),
      trade({ id: "f", processScore: undefined, executionRating: undefined, rMultiple: 1, pnlMoney: 100, result: "win" }),
    ];

    const res = calculateProcessOutcomeMatrix(trades);

    expect(res.usedProcessScoreFallback).toBe(true);
    expect(res.goodWinCount).toBe(1);
    expect(res.goodWinAvgR).toBe(5);
    expect(res.goodLossCount).toBe(1);
    expect(res.goodLossAvgR).toBe(-4);
    expect(res.badWinCount).toBe(1);
    expect(res.badWinAvgR).toBe(3);
    expect(res.badLossCount).toBe(0);
    expect(res.badLossAvgR).toBeNull(); // empty cell
    expect(res.mediumExecutionCount).toBe(2);
    expect(res.unratedCount).toBe(1);
  });
});
