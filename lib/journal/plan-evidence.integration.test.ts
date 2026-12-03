import { afterEach, it, expect, vi } from "vitest";
import { LocalStorageJournalRepository } from "./repository";
import { planPeriodFacts } from "./plan-facts";
import { AppStorage } from "@/lib/storage";
import type { JournalSnapshot, Trade, TradingPlan } from "./types";
const A = "00000000-0000-4000-8000-00000000000a",
  B = "00000000-0000-4000-8000-00000000000b";
const plan: TradingPlan = {
  date: "2026-12-01",
  bias: [],
  levels: [],
  events: [],
  checklist: [{ key: "events_checked", done: false }],
  createdAt: "2026-12-01T08:00:00Z",
  updatedAt: "2026-12-01T08:00:00Z",
};
const trade: Trade = {
  id: "t",
  accountId: "broker-usd",
  instrument: "EURUSD",
  direction: "long",
  status: "open",
  result: "win",
  openedAt: "2026-12-01T10:00:00Z",
  source: "import",
  verification: "imported",
  emotions: [],
  mistakes: [],
  createdAt: "2026-12-01T10:00:00Z",
  updatedAt: "2026-12-01T10:00:00Z",
  schemaVersion: 6,
};
afterEach(() => {
  vi.useRealTimers();
  AppStorage.setUserId(null);
  localStorage.clear();
});
const project = (snapshot: JournalSnapshot) =>
  planPeriodFacts(snapshot.plans, snapshot.trades, {
    owner: AppStorage.getActiveSpaceId(),
    accounts: "all",
    from: plan.date,
    to: plan.date,
    timezone: "UTC",
    asOf: "2026-12-02T12:00:00Z",
  });
it("Guest → A → B → Guest rereads each owner, retains legacy/unknown fields, and performs no writes or rewards", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
  for (const [userId, symbol] of [
    [null, "GUEST"],
    [A, "OWNER_A"],
    [B, "OWNER_B"],
  ] as const) {
    AppStorage.setUserId(userId);
    // Legacy plan predates firstSavedAt. Unknown extension fields survive projection.
    AppStorage.setItem(
      "ayra_journal_v1",
      JSON.stringify({
        schemaVersion: 6,
        accounts: [],
        trades: [{ ...trade, instrument: symbol }],
        plans: [{ ...plan, futureMetadata: { keep: true } }],
        weekPlans: [],
        strategies: [],
        notes: [],
        noTrades: [],
      })
    );
    AppStorage.setItem(
      "ayra_demo_v1",
      JSON.stringify({
        xp: 7,
        coins: 3,
        achievements: { firstPlan: true },
        chronicle: [{ type: "kept" }],
      })
    );
  }
  const writes = vi.spyOn(Storage.prototype, "setItem");
  for (const [userId, symbol] of [
    [null, "GUEST"],
    [A, "OWNER_A"],
    [B, "OWNER_B"],
    [null, "GUEST"],
  ] as const) {
    AppStorage.setUserId(userId);
    writes.mockClear();
    const repo = new LocalStorageJournalRepository(),
      snapshot = repo.getAllRecords(),
      before = JSON.stringify(snapshot);
    const f = project(snapshot);
    expect(snapshot.trades.map((t) => t.instrument)).toEqual([symbol]);
    expect(f.daily[0].facts.trades.scope.owner).toBe(userId ? `account:${userId}` : "guest");
    expect(f.daily[0].facts.firstSavedAt.evidence).toBe("unknown");
    expect(f.daily[0].facts.selfAssessment.evidence).toBe("unknown");
    expect(JSON.stringify(snapshot)).toBe(before);
    expect(writes).not.toHaveBeenCalled();
    expect(JSON.parse(AppStorage.getItem("ayra_demo_v1")!).xp).toBe(7);
    expect(JSON.parse(AppStorage.getItem("ayra_demo_v1")!).coins).toBe(3);
  }
});
it("reload and edits use saved revisions without promoting current limits into historical compliance", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
  AppStorage.setUserId(A);
  const repo = new LocalStorageJournalRepository();
  repo.saveTradingPlan({ ...plan, limits: { maxTrades: 0 } });
  repo.saveTrade(trade);
  const before = project(repo.getAllRecords()).daily[0].facts;
  const reloaded = new LocalStorageJournalRepository();
  const saved = reloaded.getTradingPlan(plan.date)!;
  reloaded.saveTradingPlan({
    ...saved,
    limits: { maxTrades: 3 },
    review: { rating: 1, followedPlan: "yes", emotions: [], completedAt: "2026-12-01T12:00:00Z" },
  });
  const after = project(new LocalStorageJournalRepository().getAllRecords()).daily[0].facts;
  expect(before.latestCountComparison.value).toBe("exceeded");
  expect(after.latestCountComparison.value).toBe("within");
  expect(after.maxTrades.sourceVersions).not.toEqual(before.maxTrades.sourceVersions);
  expect(after.historicalLimitCompliance.evidence).toBe("unknown");
  expect(after.reviewCompleted.value).toBe(true);
  expect(after.selfAssessment.value).toBeNull();
});
