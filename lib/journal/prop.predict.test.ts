import { describe, it, expect } from "vitest";
import {
  predictPreTradeUsage,
  getPropDaysHistory,
  resolvePrimaryPropAccount,
} from "./prop";
import { Account, Trade, PropRules, PropLimitStatus } from "./types";

const DAY_RESET_UTC = { timezone: "UTC", hour: 0 };

const basePropRules: PropRules = {
  phaseLabel: "Phase 1",
  initialBalance: 20000,
  startedAt: "2026-05-01T00:00:00Z",
  maxTotalDrawdown: { type: "percent", value: 8, mode: "static" },
  dayReset: DAY_RESET_UTC,
};

const makeAccount = (overrides: Partial<Account> = {}): Account => ({
  id: "acc_1",
  name: "Test Account",
  type: "prop",
  currency: "USD",
  startBalance: 20000,
  platform: "manual",
  createdAt: "2026-01-01T00:00:00Z",
  propRules: { ...basePropRules },
  ...overrides,
});

const makeTrade = (overrides: Partial<Trade>): Trade => ({
  id: "t1",
  accountId: "acc_1",
  instrument: "EURUSD",
  direction: "long",
  status: "closed",
  openedAt: "2026-05-01T10:00:00Z",
  closedAt: "2026-05-01T12:00:00Z",
  pnlMoney: 0,
  result: "breakeven",
  emotions: [],
  mistakes: [],
  verification: "unverified",
  source: "manual",
  createdAt: "2026-05-01T12:00:00Z",
  updatedAt: "2026-05-01T12:00:00Z",
  schemaVersion: 4,
  ...overrides,
});

const now = new Date("2026-05-01T14:00:00Z");

describe("lib/journal/prop.ts — predictPreTradeUsage", () => {
  it("total drawdown: percent limit from initial balance, exact money (line 528)", () => {
    // initialBalance 20000, limit 8% -> limitInMoney = 1600
    // accumulated PnL +400 -> currentBalance 20400
    // risk 800 -> predictedBalance 19600
    // static mode: predictedUsedMoney = max(0, 20000 - 19600) = 400
    // totalDrawdownPct = 400 / 1600 * 100 = 25, status "ok"
    const acc = makeAccount();
    const trades = [makeTrade({ id: "t1", closedAt: "2026-05-01T12:00:00Z", pnlMoney: 400 })];

    const pred = predictPreTradeUsage(acc, trades, 800, undefined, now);

    expect(pred).toBeDefined();
    expect(pred!.totalDrawdownPct).toBe(25);
    expect(pred!.totalDrawdownStatus).toBe("ok");
    expect(pred!.maxUsedPct).toBe(25);
    expect(pred!.worstStatus).toBe("ok");
  });

  it("drawdown limit equals 0: status ok and pct 0 (line 518 guard)", () => {
    // maxTotalDrawdown.value = 0 -> block skipped entirely
    // totalDrawdownPct stays 0, status "ok"
    const acc = makeAccount({
      propRules: { ...basePropRules, maxTotalDrawdown: { type: "percent", value: 0, mode: "static" } },
    });
    const trades = [makeTrade({ id: "t1", pnlMoney: 400 })];

    const pred = predictPreTradeUsage(acc, trades, 500, undefined, now);

    expect(pred).toBeDefined();
    expect(pred!.totalDrawdownPct).toBe(0);
    expect(pred!.totalDrawdownStatus).toBe("ok");
  });

  it("drawdown percent with zero initial balance: limitInMoney 0 -> pct 0 status ok (line 547 ternary)", () => {
    // initialBalance 0, limit 10% -> limitInMoney = 0
    // predictedBalance = -100, static predictedUsedMoney = max(0, 0 - (-100)) = 100
    // limitInMoney > 0 ? 100/0*100 : 0 -> 0 (ternary false branch), status "ok"
    const acc = makeAccount({
      startBalance: 0,
      propRules: {
        ...basePropRules,
        initialBalance: 0,
        maxTotalDrawdown: { type: "percent", value: 10, mode: "static" },
      },
    });
    const trades = [makeTrade({ id: "t1", pnlMoney: 0 })];

    const pred = predictPreTradeUsage(acc, trades, 100, undefined, now);

    expect(pred).toBeDefined();
    expect(pred!.totalDrawdownPct).toBe(0);
    expect(pred!.totalDrawdownStatus).toBe("ok");
  });

  it("no prop rules returns undefined", () => {
    const acc = makeAccount({ propRules: null });
    const pred = predictPreTradeUsage(acc, [], 500, undefined, now);
    expect(pred).toBeUndefined();
  });

  it("zero risk amount returns undefined", () => {
    const acc = makeAccount();
    const pred = predictPreTradeUsage(acc, [], 0, undefined, now);
    expect(pred).toBeUndefined();
  });

  it("trailing drawdown: peak from closed trades, not initial (lines 530, 542)", () => {
    // initialBalance 10000, trailingClosed 10% -> limitInMoney = 1000
    // closed trade +3000 -> running 13000, peak 13000
    // risk 2000 -> predictedBalance 11000
    // predictedUsedMoney = max(0, 13000 - 11000) = 2000
    // totalDrawdownPct = 2000 / 1000 * 100 = 200, status "reached"
    const acc = makeAccount({
      startBalance: 10000,
      propRules: {
        ...basePropRules,
        initialBalance: 10000,
        maxTotalDrawdown: { type: "percent", value: 10, mode: "trailingClosed" },
      },
    });
    const trades = [makeTrade({ id: "t1", closedAt: "2026-05-01T12:00:00Z", pnlMoney: 3000 })];

    const pred = predictPreTradeUsage(acc, trades, 2000, undefined, now);

    expect(pred).toBeDefined();
    expect(pred!.totalDrawdownPct).toBe(200);
    expect(pred!.totalDrawdownStatus).toBe("reached");
    expect(pred!.maxUsedPct).toBe(200);
    expect(pred!.worstStatus).toBe("reached");
  });

  it("daily loss prediction falls back to initialBalance for base (line 502)", () => {
    // basePropRules: initialBalance 20000, dailyLoss 5% -> limitInMoney = 1000
    // day PnL -400, risk 400 -> predictedDayPnL -800 -> predictedUsedMoney 800
    // pct = 800 / 1000 * 100 = 80, status "caution" (thresholds 70/90/100)
    const acc = makeAccount({
      propRules: {
        ...basePropRules,
        maxDailyLoss: { type: "percent", value: 5, base: "initialBalance" },
      },
    });
    const trades = [makeTrade({ id: "t1", pnlMoney: -400 })];

    const pred = predictPreTradeUsage(acc, trades, 400, undefined, now);

    expect(pred).toBeDefined();
    expect(pred!.dailyLossPct).toBe(80);
    expect(pred!.dailyLossStatus).toBe("caution");
  });

  it("drawdown money limit uses exact limitInMoney (line 547)", () => {
    // limitInMoney = 500 (money type)
    // initialBalance 10000, accumulated 0, risk 600 -> predictedBalance 9400
    // static: predictedUsedMoney = max(0, 10000 - 9400) = 600
    // pct = 600 / 500 * 100 = 120, status "reached"
    const acc = makeAccount({
      startBalance: 10000,
      propRules: {
        ...basePropRules,
        initialBalance: 10000,
        maxTotalDrawdown: { type: "money", value: 500, mode: "static" },
      },
    });
    const trades = [makeTrade({ id: "t1", pnlMoney: 0 })];

    const pred = predictPreTradeUsage(acc, trades, 600, undefined, now);

    expect(pred).toBeDefined();
    expect(pred!.totalDrawdownPct).toBe(120);
    expect(pred!.totalDrawdownStatus).toBe("reached");
  });
});

describe("lib/journal/prop.ts — getPropDaysHistory", () => {
  it("shows the last 14 days when more than 14 days exist (line 469)", () => {
    // 20 trading days 2026-05-01 .. 2026-05-20, now = 2026-05-20
    // loop covers 2026-05-07 .. 2026-05-20 -> exactly 14 unique dayKeys
    const now = new Date("2026-05-20T12:00:00Z");
    const trades: Trade[] = [];
    for (let d = 1; d <= 20; d++) {
      const day = String(d).padStart(2, "0");
      trades.push(
        makeTrade({
          id: `t_day_${d}`,
          closedAt: `2026-05-${day}T10:00:00Z`,
          pnlMoney: d * 10,
        })
      );
    }
    const acc = makeAccount();

    const history = getPropDaysHistory(trades, acc.propRules!, acc.startBalance ?? 0, now);

    expect(history.length).toBe(14);
    expect(history[0].dayKey).toBe("2026-05-07");
    expect(history[13].dayKey).toBe("2026-05-20");
    expect(history[0].dayPnL).toBe(70);
    expect(history[13].dayPnL).toBe(200);
  });

  it("history dayPnL sums trades per day (line 449)", () => {
    // single trade pnlMoney 70 on 2026-05-20 -> history[13].dayPnL === 70
    const now = new Date("2026-05-20T12:00:00Z");
    const trades = [makeTrade({ id: "t1", closedAt: "2026-05-20T10:00:00Z", pnlMoney: 70 })];
    const acc = makeAccount();

    const history = getPropDaysHistory(trades, acc.propRules!, acc.startBalance ?? 0, now);

    expect(history.length).toBe(14);
    expect(history[13].dayKey).toBe("2026-05-20");
    expect(history[13].dayPnL).toBe(70);
  });

  it("minTradingDayMinPnl flips trading day flag (line 453)", () => {
    // minTradingDayMinPnl = 100; pnl 50 -> not trading; pnl 150 -> trading
    const now = new Date("2026-05-20T12:00:00Z");
    const trades = [
      makeTrade({ id: "t1", closedAt: "2026-05-19T10:00:00Z", pnlMoney: 50 }),
      makeTrade({ id: "t2", closedAt: "2026-05-20T10:00:00Z", pnlMoney: 150 }),
    ];
    const acc = makeAccount({
      propRules: { ...basePropRules, minTradingDayMinPnl: 100 },
    });

    const history = getPropDaysHistory(trades, acc.propRules!, acc.startBalance ?? 0, now);

    expect(history[12].dayKey).toBe("2026-05-19");
    expect(history[12].isTradingDay).toBe(false);
    expect(history[13].dayKey).toBe("2026-05-20");
    expect(history[13].isTradingDay).toBe(true);
  });

  it("returns 14 zero-filled days when there are no trades", () => {
    // no trades -> loop still fills 14 days with zero PnL, not trading
    const now = new Date("2026-05-20T12:00:00Z");
    const acc = makeAccount();

    const history = getPropDaysHistory([], acc.propRules!, acc.startBalance ?? 0, now);

    expect(history.length).toBe(14);
    expect(history[0].dayKey).toBe("2026-05-07");
    expect(history[13].dayKey).toBe("2026-05-20");
    const allZero = history.every(
      (h) => h.dayPnL === 0 && h.tradeCount === 0 && !h.isTradingDay
    );
    expect(allZero).toBe(true);
  });
});

describe("lib/journal/prop.ts — resolvePrimaryPropAccount", () => {
  const personal: Account = {
    id: "acc_personal",
    name: "Personal",
    type: "personal",
    currency: "USD",
    startBalance: 5000,
    platform: "manual",
    createdAt: "2026-01-01T00:00:00Z",
  };

  const archivedProp: Account = {
    id: "acc_archived",
    name: "Archived",
    type: "prop",
    currency: "USD",
    startBalance: 10000,
    platform: "manual",
    createdAt: "2026-01-01T00:00:00Z",
    archivedAt: "2026-03-01T00:00:00Z",
    propRules: { ...basePropRules },
  };

  const activeProp: Account = {
    id: "acc_active",
    name: "Active",
    type: "prop",
    currency: "USD",
    startBalance: 10000,
    platform: "manual",
    createdAt: "2026-01-01T00:00:00Z",
    propRules: { ...basePropRules },
  };

  it("archived prop account is skipped; no other prop account -> null (lines 634, 635)", () => {
    // auto mode: firstWithRules skips archived, firstProp skips archived -> null
    const accounts = [archivedProp, personal];
    expect(resolvePrimaryPropAccount(accounts, undefined)).toBeNull();
  });

  it("no prop account at all -> null (lines 634, 635)", () => {
    // no prop accounts -> firstWithRules undefined, firstProp undefined -> null
    const accounts = [personal];
    expect(resolvePrimaryPropAccount(accounts, undefined)).toBeNull();
  });

  it("archived account passed explicitly as string is not matched; falls back to auto -> active prop", () => {
    // explicit id points at archived account -> not matched (archivedAt set)
    // auto mode finds activeProp
    const accounts = [archivedProp, activeProp];
    expect(resolvePrimaryPropAccount(accounts, "acc_archived")).toBe(activeProp);
  });

  it("explicit string id picks that account even when another prop account is first (line 622)", () => {
    // archivedProp comes first but is archived; explicit id acc_active wins over auto
    const accounts = [archivedProp, activeProp];
    expect(resolvePrimaryPropAccount(accounts, "acc_active")).toBe(activeProp);
  });

  it("explicit string id selects second active prop over first in auto mode (line 622)", () => {
    // two active prop accounts; explicit id points at second
    // auto mode would return first; explicit must return second
    const secondProp: Account = {
      ...activeProp,
      id: "acc_second",
      name: "Second",
    };
    const accounts = [activeProp, secondProp];
    expect(resolvePrimaryPropAccount(accounts, "acc_second")).toBe(secondProp);
  });

  it("explicit null -> null", () => {
    expect(resolvePrimaryPropAccount([activeProp], null)).toBeNull();
  });
});
