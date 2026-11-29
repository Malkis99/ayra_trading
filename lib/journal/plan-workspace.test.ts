import { afterEach, describe, expect, it, vi } from "vitest";
import { PlanSaveQueue, planDayFacts, planLimitText, shiftPlanDay, type PlanSaveState } from "./plan-workspace";
import type { Trade, TradingPlan, WeekPlan } from "./types";
import { LocalStorageJournalRepository } from "./repository";
import { AppStorage } from "@/lib/storage";

const plan: TradingPlan = { date: "2026-11-28", bias: [], levels: [], events: [], checklist: [], createdAt: "2026-11-01T10:00:00Z", updatedAt: "2026-11-01T10:00:00Z" };
const trade: Trade = { id: "t", instrument: "EURUSD", accountId: "a", status: "closed", direction: "long", result: "win", openedAt: "2026-11-29T02:00:00Z", emotions: [], mistakes: [], source: "manual", verification: "unverified", createdAt: "2026-11-29T02:00:00Z", updatedAt: "2026-11-29T02:00:00Z", schemaVersion: 6 };
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); AppStorage.setUserId(null); localStorage.clear(); });

describe("daily plan evidence", () => {
  it.each([["2026-03-08", 1, "2026-03-09"], ["2026-11-01", 1, "2026-11-02"], ["2026-12-31", 1, "2027-01-01"], ["2024-03-01", -1, "2024-02-29"]])("moves calendar date %s by %s without UTC-offset assumptions", (date, days, expected) => expect(shiftPlanDay(String(date), Number(days))).toBe(expected));
  it("uses the profile day, does not mutate trades or infer preparation from draft creation", () => {
    const rows = [trade, { ...trade, id: "deleted", deletedAt: "2026-11-29T03:00:00Z" }, { ...trade, id: "bad", openedAt: "bad" }];
    const before = JSON.stringify(rows);
    expect(planDayFacts(plan, rows, "America/New_York")).toMatchObject({ tradesCount: 1, firstSavedBeforeFirstTrade: null });
    expect(planDayFacts(plan, rows, "Asia/Tbilisi").tradesCount).toBe(0);
    expect(JSON.stringify(rows)).toBe(before);
  });
  it("only a confirmed firstSavedAt supports a timing statement, not plan quality", () => {
    expect(planDayFacts({ ...plan, firstSavedAt: "2026-11-28T10:00:00Z" }, [trade], "America/New_York").firstSavedBeforeFirstTrade).toBe(true);
    expect(planDayFacts({ ...plan, firstSavedAt: "2026-11-29T03:00:00Z" }, [trade], "America/New_York").firstSavedBeforeFirstTrade).toBe(false);
    expect(planDayFacts({ ...plan, firstSavedAt: "bad" }, [trade], "America/New_York").firstSavedBeforeFirstTrade).toBeNull();
    expect(planDayFacts(plan, [], "UTC").firstSavedBeforeFirstTrade).toBeNull();
  });
  it("treats zero as an explicit cap and never invents missing risk values", () => {
    expect(planLimitText({ type: "percent", value: 0 })).toBe("0 %");
    expect(planLimitText({ type: "r", value: 2 })).toBe("2 R");
    expect(planLimitText()).toBe("—"); expect(planLimitText({ type: "r", value: -1 })).toBe("—");
    const facts = planDayFacts({ ...plan, limits: { maxTrades: 0 } }, [trade], "America/New_York");
    expect(facts).toMatchObject({ maxTrades: 0, isMaxTradesExceeded: true });
    expect(planDayFacts({ ...plan, limits: { maxTrades: 1.5 } }, [trade], "America/New_York").maxTrades).toBeNull();
  });
});

describe("confirmed plan queue", () => {
  it("debounces fast edits once, and flush cancels the timer before navigation", () => {
    vi.useFakeTimers(); const write = vi.fn(); const states: PlanSaveState[] = [];
    const queue = new PlanSaveQueue<number>(write, () => "A", "A", state => states.push(state));
    expect(queue.hasPending()).toBe(false);
    queue.enqueue(1); queue.enqueue(2); expect(write).not.toHaveBeenCalled();
    expect(queue.hasPending()).toBe(true);
    vi.advanceTimersByTime(499); expect(write).not.toHaveBeenCalled();
    expect(queue.flush()).toBe(true); vi.advanceTimersByTime(1000);
    expect(write).toHaveBeenCalledTimes(1); expect(write).toHaveBeenCalledWith(2); expect(states.at(-1)).toBe("saved");
    expect(queue.hasPending()).toBe(false);
  });
  it("keeps a failed draft, does not retry itself, never claims Saved, permits explicit retry", () => {
    vi.useFakeTimers(); let fail = true; const write = vi.fn(() => { if (fail) throw new Error("No storage"); });
    const states: PlanSaveState[] = []; const queue = new PlanSaveQueue(write, () => "A", "A", state => states.push(state));
    queue.enqueue(plan); vi.advanceTimersByTime(500); vi.advanceTimersByTime(100000);
    expect(write).toHaveBeenCalledTimes(1); expect(states).toEqual(["saving", "error"]);
    expect(queue.hasPending()).toBe(true);
    fail = false; expect(queue.flush()).toBe(true); expect(write).toHaveBeenCalledTimes(2); expect(states.at(-1)).toBe("saved");
    expect(queue.hasPending()).toBe(false);
  });
  it("a delayed A write cannot land in B or Guest", () => {
    vi.useFakeTimers(); let scope = "A"; const write = vi.fn(); const states: PlanSaveState[] = [];
    const queue = new PlanSaveQueue(write, () => scope, "A", state => states.push(state));
    queue.enqueue(plan); scope = "B"; vi.advanceTimersByTime(500); scope = "guest"; queue.flush();
    expect(write).not.toHaveBeenCalled(); expect(states).not.toContain("saved");
  });
});

describe("strict day and week plan persistence", () => {
  it("keeps pre-Builder and Builder-era plan limits/checklists isolated across A → B → Guest → A", () => {
    const repo = new LocalStorageJournalRepository();
    const A = "00000000-0000-4000-8000-00000000000a", B = "00000000-0000-4000-8000-00000000000b";
    const old = { ...plan, limits: { maxRiskPerTrade: { type: "percent" as const, value: .5 }, maxDailyLoss: { type: "r" as const, value: 2 }, maxTrades: 3 }, checklist: [{ key: "events_checked", done: true }], futureMetadata: { keep: true } };
    AppStorage.setUserId(A); const savedA = repo.saveTradingPlan(old);
    AppStorage.setUserId(B); expect(repo.getTradingPlan(plan.date)).toBeNull();
    repo.saveTradingPlan({ ...plan, limits: { maxTrades: 5 }, checklist: [] });
    AppStorage.setUserId(null); expect(repo.getTradingPlan(plan.date)).toBeNull();
    repo.saveTradingPlan({ ...plan, limits: { maxTrades: 0 }, checklist: [{ text: "Guest only", done: false }] });
    AppStorage.setUserId(A); expect(repo.getTradingPlan(plan.date)).toEqual(savedA);
    const edited = repo.saveTradingPlan({ ...savedA, limits: { ...savedA.limits, maxTrades: 4 } });
    expect(edited.checklist).toEqual(old.checklist); expect(edited.firstSavedAt).toBe(savedA.firstSavedAt);
    expect(JSON.parse(localStorage.getItem(`ayra:${A}:ayra_journal_v1`)!).plans[0].futureMetadata).toEqual({ keep: true });
    AppStorage.setUserId(B); expect(repo.getTradingPlan(plan.date)?.limits?.maxTrades).toBe(5);
    AppStorage.setUserId(null); expect(repo.getTradingPlan(plan.date)?.limits?.maxTrades).toBe(0);
  });
  const key = "ayra_journal_v1";
  const seed = () => localStorage.setItem(key, JSON.stringify({ schemaVersion: 6, accounts: [], trades: [], strategies: [], plans: [plan], weekPlans: [], notes: [], noTrades: [] }));
  it.each(["day", "week"])("%s write failure leaves storage intact and throws before acknowledgement", kind => {
    seed(); const before = localStorage.getItem(key); const repo = new LocalStorageJournalRepository();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("Denied"); });
    const week: WeekPlan = { weekStartDate: "2026-11-23", goals: ["goal"], createdAt: plan.createdAt, updatedAt: plan.updatedAt };
    expect(() => kind === "day" ? repo.saveTradingPlan({ ...plan, note: "new" }) : repo.saveWeekPlan(week)).toThrow();
    expect(localStorage.getItem(key)).toBe(before);
  });
  it("does not replace unreadable history; preserves first save and unknown fields on a valid save", () => {
    const repo = new LocalStorageJournalRepository(); localStorage.setItem(key, "{broken");
    expect(() => repo.saveTradingPlan(plan)).toThrow(); expect(localStorage.getItem(key)).toBe("{broken");
    localStorage.clear(); const saved = repo.saveTradingPlan({ ...plan, futureMetadata: { keep: true } } as TradingPlan);
    const next = repo.saveTradingPlan({ ...saved, note: "edited" });
    expect(next.firstSavedAt).toBe(saved.firstSavedAt);
    expect(JSON.parse(localStorage.getItem(key)!).plans[0].futureMetadata).toEqual({ keep: true });
  });
});
