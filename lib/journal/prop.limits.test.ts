import { describe, it, expect } from "vitest";
import {
  getPropFirmDayKey,
  calculateDailyLoss,
  calculateTotalDrawdown,
  calculateTradingDays,
  calculateConsistency,
  getLimitStatus,
} from "./prop";
import { Trade, PropRules } from "./types";

describe("lib/journal/prop.limits", () => {
  const accountId = "acc_limits_1";

  const makeTrade = (overrides: Partial<Trade>): Trade => ({
    id: "t_limits",
    accountId,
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

  const baseRules: PropRules = {
    phaseLabel: "Phase 1",
    initialBalance: 100000,
    startedAt: "2026-05-01T00:00:00Z",
    maxDailyLoss: { type: "percent", value: 5, base: "initialBalance" },
    maxTotalDrawdown: { type: "percent", value: 10, mode: "static" },
    dayReset: { timezone: "UTC", hour: 0 },
  };

  describe("getLimitStatus (границы порогов)", () => {
    it("ровно на пороге и на 0.01 ниже порога", () => {
      // CAUTION = 70%, CLOSE = 90%, REACHED = 100% (GAME_CONFIG.PROP_RULE_THRESHOLDS)
      expect(getLimitStatus(70)).toBe("caution");
      expect(getLimitStatus(69.99)).toBe("ok");
      expect(getLimitStatus(90)).toBe("close");
      expect(getLimitStatus(89.99)).toBe("caution");
      expect(getLimitStatus(100)).toBe("reached");
      expect(getLimitStatus(99.99)).toBe("close");
    });
  });

  describe("getPropFirmDayKey (час сброса не задан)", () => {
    it("час сброса не задан — сдвига дня не происходит (hour по умолчанию 0)", () => {
      // dayReset не передан: timezone = "UTC", resetHour = 0 (через ?? 0 в функции),
      // hour < resetHour никогда не истинно — день не сдвигается ни в 23:30, ни в 00:30 UTC
      expect(getPropFirmDayKey("2026-05-01T23:30:00Z")).toBe("2026-05-01");
      expect(getPropFirmDayKey("2026-05-01T00:30:00Z")).toBe("2026-05-01");
    });

    it("невалидный таймзона — fallback в UTC, возвращается дата без сдвига", () => {
      // Intl бросает RangeError для несуществующего таймзоны, код уходит в catch (prop.ts:146-152)
      expect(getPropFirmDayKey("2026-05-01T23:30:00Z", { timezone: "Asia/No_Such_Zone", hour: 0 })).toBe("2026-05-01");
    });

    it("невалидный таймзона с сменой даты в catch — сдвиг на предыдущий день", () => {
      // catch: resetHour = 5, utcGetUTCHours = 0 < 5 -> setUTCDate(... - 1) (prop.ts:149)
      expect(getPropFirmDayKey("2026-05-01T00:30:00Z", { timezone: "Asia/No_Such_Zone", hour: 5 })).toBe("2026-04-30");
    });
  });

  describe("calculateDailyLoss (сделки без результата)", () => {
    const rules: PropRules = {
      ...baseRules,
      maxDailyLoss: { type: "percent", value: 5, base: "initialBalance" },
    };
    // limitInMoney = 100000 * 5% = 5000

    it("сделка без pnlMoney считается как 0 (день без результата)", () => {
      const trades = [
        makeTrade({ closedAt: "2026-05-01T12:00:00Z", pnlMoney: undefined, result: "win" }),
      ];
      const res = calculateDailyLoss(trades, rules, 100000, "2026-05-01");
      // dayPnL = 0, usedMoney = max(0, -0) = 0, usedPct = 0/5000*100 = 0, status ok,
      // remainingMoney = 5000 - 0 = 5000
      expect(res).toBeDefined();
      expect(res?.dayPnL).toBe(0);
      expect(res?.usedMoney).toBe(0);
      expect(res?.usedPct).toBe(0);
      expect(res?.status).toBe("ok");
      expect(res?.remainingMoney).toBe(5000);
      expect(res?.limitInMoney).toBe(5000);
    });

    it("отрицательный день: точный остаток до дневного лимита в деньгах", () => {
      const trades = [
        makeTrade({ closedAt: "2026-05-01T12:00:00Z", pnlMoney: -1250, result: "loss" }),
      ];
      const res = calculateDailyLoss(trades, rules, 100000, "2026-05-01");
      // usedPct = 1250/5000*100 = 25, remainingMoney = 5000 - 1250 = 3750
      expect(res?.dayPnL).toBe(-1250);
      expect(res?.usedMoney).toBe(1250);
      expect(res?.usedPct).toBe(25);
      expect(res?.remainingMoney).toBe(3750);
      expect(res?.status).toBe("ok");
    });

    it("без правила maxDailyLoss — undefined", () => {
      const rulesNoLimit: PropRules = { ...baseRules, maxDailyLoss: undefined };
      const res = calculateDailyLoss([makeTrade({})], rulesNoLimit, 100000, "2026-05-01");
      expect(res).toBeUndefined();
    });

    it("значение лимита равно 0 — undefined", () => {
      const rulesZero: PropRules = {
        ...baseRules,
        maxDailyLoss: { type: "percent", value: 0, base: "initialBalance" },
      };
      const res = calculateDailyLoss([makeTrade({})], rulesZero, 100000, "2026-05-01");
      expect(res).toBeUndefined();
    });
  });

  describe("calculateTotalDrawdown (остаток до лимита просадки)", () => {
    const rules: PropRules = {
      ...baseRules,
      maxTotalDrawdown: { type: "percent", value: 10, mode: "static" },
    };
    // limitInMoney = 100000 * 10% = 10000, drawdownLevel (static) = 100000 - 10000 = 90000

    it("без сделок: начальные нули и точный остаток currentBalance - drawdownLevel", () => {
      const res = calculateTotalDrawdown([], rules, 100000);
      // currentBalance = 100000, peak = 100000, drawdownLevel = 90000,
      // usedMoney = max(0, 100000 - 100000) = 0, usedPct = 0/10000*100 = 0,
      // remainingMoney = 100000 - 90000 = 10000
      expect(res).toBeDefined();
      expect(res?.currentBalance).toBe(100000);
      expect(res?.peakBalance).toBe(100000);
      expect(res?.drawdownLevel).toBe(90000);
      expect(res?.usedMoney).toBe(0);
      expect(res?.usedPct).toBe(0);
      expect(res?.remainingMoney).toBe(10000);
      expect(res?.status).toBe("ok");
    });

    it("убыток -1250: точный остаток currentBalance - drawdownLevel", () => {
      const trades = [
        makeTrade({ closedAt: "2026-05-01T12:00:00Z", pnlMoney: -1250, result: "loss" }),
      ];
      const res = calculateTotalDrawdown(trades, rules, 100000);
      // currentBalance = 100000 - 1250 = 98750, peak = 100000, drawdownLevel = 90000,
      // usedMoney = 100000 - 98750 = 1250, usedPct = 1250/10000*100 = 12.5,
      // remainingMoney = 98750 - 90000 = 8750
      expect(res?.currentBalance).toBe(98750);
      expect(res?.peakBalance).toBe(100000);
      expect(res?.drawdownLevel).toBe(90000);
      expect(res?.usedMoney).toBe(1250);
      expect(res?.usedPct).toBe(12.5);
      expect(res?.remainingMoney).toBe(8750);
      expect(res?.status).toBe("ok");
    });

    it("без правила maxTotalDrawdown — undefined", () => {
      const rulesNoLimit: PropRules = { ...baseRules, maxTotalDrawdown: undefined };
      const res = calculateTotalDrawdown([makeTrade({})], rulesNoLimit, 100000);
      expect(res).toBeUndefined();
    });

    it("trailingClosed без lockAtInitial: drawdownLevel = peak - limitInMoney", () => {
      const rules: PropRules = {
        ...baseRules,
        maxTotalDrawdown: { type: "percent", value: 10, mode: "trailingClosed" },
      };
      const trades = [
        makeTrade({ id: "a", closedAt: "2026-05-01T12:00:00Z", pnlMoney: 15000, result: "win" }),
        makeTrade({ id: "b", closedAt: "2026-05-02T12:00:00Z", pnlMoney: -5000, result: "loss" }),
      ];
      const res = calculateTotalDrawdown(trades, rules, 100000);
      // peak = 115000, limitInMoney = 10000, drawdownLevel = 115000 - 10000 = 105000,
      // currentBalance = 110000, usedMoney = 115000 - 110000 = 5000,
      // remainingMoney = 110000 - 105000 = 5000
      expect(res?.drawdownLevel).toBe(105000);
      expect(res?.currentBalance).toBe(110000);
      expect(res?.peakBalance).toBe(115000);
      expect(res?.usedMoney).toBe(5000);
      expect(res?.remainingMoney).toBe(5000);
      expect(res?.status).toBe("ok");
    });
  });

  describe("calculateTradingDays (минимальная прибыль торгового дня)", () => {
    const rules: PropRules = {
      ...baseRules,
      minTradingDays: 3,
      minTradingDayMinPnl: 500,
    };

    it("ровно минимум считается торговым днём, на 0.01 ниже — нет", () => {
      const trades = [
        makeTrade({ id: "a", closedAt: "2026-05-01T12:00:00Z", pnlMoney: 500, result: "win" }), // == 500 -> counted
        makeTrade({ id: "b", closedAt: "2026-05-02T12:00:00Z", pnlMoney: 499.99, result: "loss" }), // < 500 -> not counted
        makeTrade({ id: "c", closedAt: "2026-05-03T12:00:00Z", pnlMoney: 700, result: "win" }), // counted
      ];
      const res = calculateTradingDays(trades, rules);
      // count = 2 (дни a и c), minTradingDays = 3 -> status "ok", remainingDaysToMax = null
      expect(res?.count).toBe(2);
      expect(res?.minTradingDays).toBe(3);
      expect(res?.status).toBe("ok");
      expect(res?.remainingDaysToMax).toBeNull();
    });

    it("minTradingDayMinPnl не задан — любой день со сделками считается торговым", () => {
      const rulesNoMinPnl: PropRules = { ...baseRules, minTradingDays: 2 };
      const trades = [
        makeTrade({ id: "a", closedAt: "2026-05-01T12:00:00Z", pnlMoney: -100, result: "loss" }),
        makeTrade({ id: "b", closedAt: "2026-05-02T12:00:00Z", pnlMoney: 0, result: "breakeven" }),
      ];
      const res = calculateTradingDays(trades, rulesNoMinPnl);
      // count = 2 >= minTradingDays 2 -> status "reached"
      expect(res?.count).toBe(2);
      expect(res?.status).toBe("reached");
    });

    it("нет ни minTradingDays, ни maxTradingDays — undefined", () => {
      const rulesNoLimits: PropRules = {
        ...baseRules,
        minTradingDays: undefined,
        maxTradingDays: undefined,
      };
      const res = calculateTradingDays([makeTrade({})], rulesNoLimits);
      expect(res).toBeUndefined();
    });
  });

  describe("calculateConsistency (доля самого прибыльного дня)", () => {
    const rules: PropRules = {
      ...baseRules,
      consistencyRule: { maxSingleDayShare: 40 },
    };

    it("доля ровно равна разрешённой — проходит (<=)", () => {
      const trades = [
        makeTrade({ id: "a", closedAt: "2026-05-01T12:00:00Z", pnlMoney: 4000, result: "win" }),
        makeTrade({ id: "b", closedAt: "2026-05-02T12:00:00Z", pnlMoney: 3000, result: "win" }),
        makeTrade({ id: "c", closedAt: "2026-05-03T12:00:00Z", pnlMoney: 3000, result: "win" }),
      ];
      const res = calculateConsistency(trades, rules);
      // totalPositive = 10000, max = 4000, share = 4000/10000*100 = 40 <= 40 -> passing
      expect(res?.maxSingleDaySharePct).toBeCloseTo(40, 6);
      expect(res?.allowedSharePct).toBe(40);
      expect(res?.isPassing).toBe(true);
      expect(res?.hasProfit).toBe(true);
    });

    it("доля выше разрешённой — не проходит", () => {
      const trades = [
        makeTrade({ id: "a", closedAt: "2026-05-01T12:00:00Z", pnlMoney: 4000.01, result: "win" }),
        makeTrade({ id: "b", closedAt: "2026-05-02T12:00:00Z", pnlMoney: 3000, result: "win" }),
        makeTrade({ id: "c", closedAt: "2026-05-03T12:00:00Z", pnlMoney: 2999.99, result: "win" }),
      ];
      const res = calculateConsistency(trades, rules);
      // total = 10000, max = 4000.01, share = 40.0001% > 40 -> not passing
      expect(res?.maxSingleDaySharePct).toBeGreaterThan(40);
      expect(res?.allowedSharePct).toBe(40);
      expect(res?.isPassing).toBe(false);
      expect(res?.hasProfit).toBe(true);
    });

    it("нет прибыли ни в один день — hasProfit false, проходит по умолчанию", () => {
      const trades = [
        makeTrade({ id: "a", closedAt: "2026-05-01T12:00:00Z", pnlMoney: -500, result: "loss" }),
        makeTrade({ id: "b", closedAt: "2026-05-02T12:00:00Z", pnlMoney: -300, result: "loss" }),
      ];
      const res = calculateConsistency(trades, rules);
      // totalPositive = 0 -> maxSingleDaySharePct = 0, allowed = 40, isPassing = true, hasProfit = false
      expect(res?.maxSingleDaySharePct).toBe(0);
      expect(res?.allowedSharePct).toBe(40);
      expect(res?.isPassing).toBe(true);
      expect(res?.hasProfit).toBe(false);
    });

    it("смешанные дни: убыточные дни исключаются из share (filter pnl > 0)", () => {
      const trades = [
        makeTrade({ id: "a", closedAt: "2026-05-01T12:00:00Z", pnlMoney: 6000, result: "win" }),
        makeTrade({ id: "b", closedAt: "2026-05-02T12:00:00Z", pnlMoney: -4000, result: "loss" }), // исключается
        makeTrade({ id: "c", closedAt: "2026-05-03T12:00:00Z", pnlMoney: 4000, result: "win" }),
      ];
      const res = calculateConsistency(trades, rules);
      // положительные дни: 6000 + 4000 = 10000, max = 6000, share = 60% > 40 -> не проходит
      expect(res?.maxSingleDaySharePct).toBeCloseTo(60, 6);
      expect(res?.allowedSharePct).toBe(40);
      expect(res?.isPassing).toBe(false);
      expect(res?.hasProfit).toBe(true);
    });

    it("нет consistencyRule — undefined", () => {
      const rulesNoConsistency: PropRules = { ...baseRules, consistencyRule: undefined };
      const res = calculateConsistency([makeTrade({ pnlMoney: 1000, result: "win" })], rulesNoConsistency);
      expect(res).toBeUndefined();
    });
  });
});
