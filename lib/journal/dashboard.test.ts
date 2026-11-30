import { describe, expect, it } from "vitest";
import { completeResult, dashboardResult, dashboardTrades, executionEvidence } from "./dashboard";
import type { Account, Trade } from "./types";
const account: Account = { id: "usd", name: "Main", type: "personal", currency: "USD", platform: "manual", startBalance: 10000, createdAt: "2026-01-01T00:00:00Z" };
const trade: Trade = { id: "one", accountId: "usd", instrument: "EURUSD", direction: "long", status: "closed", result: "win", rMultiple: 2, pnlMoney: 200, openedAt: "2026-11-28T10:00:00Z", closedAt: "2026-11-29T02:00:00Z", createdAt: "2026-11-28T10:00:00Z", updatedAt: "2026-11-29T02:00:00Z", verification: "unverified", source: "manual", schemaVersion: 6, emotions: [], mistakes: [] };
const filter = { account: "all", period: "30d", verified: false, instrument: "" };
describe("dashboard projection does not invent evidence or change records", () => {
  it("filters closed, live, finite, non-future trades and all four controls consistently", () => {
    const rows = [trade, { ...trade, id: "future", closedAt: "2026-12-01T00:00:00Z" }, { ...trade, id: "open", status: "open" as const }, { ...trade, id: "deleted", deletedAt: "2026-11-29T03:00:00Z" }, { ...trade, id: "invalid", closedAt: "bad" }];
    const before = JSON.stringify(rows);
    expect(dashboardTrades(rows, filter, new Date("2026-11-30"), "UTC")).toEqual([trade]);
    expect(dashboardTrades(rows, { ...filter, account: "eur" }, new Date("2026-11-30"), "UTC")).toEqual([]);
    expect(dashboardTrades(rows, { ...filter, verified: true }, new Date("2026-11-30"), "UTC")).toEqual([]);
    expect(dashboardTrades(rows, { ...filter, instrument: "gold" }, new Date("2026-11-30"), "UTC")).toEqual([]);
    expect(JSON.stringify(rows)).toBe(before);
  });
  it("uses profile timezone for current month and inclusive rolling boundary", () => {
    const row = { ...trade, closedAt: "2026-11-01T01:00:00Z" };
    expect(dashboardTrades([row], { ...filter, period: "currentMonth" }, new Date("2026-11-02"), "America/New_York")).toEqual([]);
    const now = new Date(Date.parse(trade.closedAt!) + 7 * 86400000);
    expect(dashboardTrades([trade], { ...filter, period: "7d" }, now, "UTC")).toHaveLength(1);
    expect(dashboardTrades([trade], { ...filter, period: "7d" }, new Date(+now + 1), "UTC")).toHaveLength(0);
  });
  it("preserves explicit zero and suppresses incomplete totals, mixed/unknown currency and unsupported percent", () => {
    expect(dashboardResult([{ ...trade, pnlMoney: 0 }], [account], "money")).toBe(0);
    expect(dashboardResult([], [account], "R")).toBeNull();
    expect(dashboardResult([{ ...trade, rMultiple: undefined }], [account], "R")).toBeNull();
    expect(dashboardResult([trade, { ...trade, id: "missing", pnlMoney: undefined }], [account], "money")).toBeNull();
    expect(completeResult([trade], [], "money")).toBe(false);
    expect(dashboardResult([trade, { ...trade, id: "eur", accountId: "eur" }], [account, { ...account, id: "eur", currency: "EUR" }], "money")).toBeNull();
    expect(dashboardResult([trade], [account], "percent")).toBe(2);
    expect(dashboardResult([trade], [{ ...account, startBalance: undefined }], "percent")).toBeNull();
    expect(dashboardResult([trade], [account], "R")).toBe(2);
  });
  it("separates explicit checklist checks from stored Process Score, ignores NA/missing and does not infer risk compliance", () => {
    const rows: Trade[] = [{ ...trade, processScore: 100, ruleChecks: { a: "failed", b: "na" } }, { ...trade, id: "two", processScore: 0, ruleChecks: { a: "passed" } }];
    const before = JSON.stringify(rows);
    expect(executionEvidence(rows)).toEqual({ avgScore: 50, rated: 2, assessed: 2, passed: 1, compliancePercent: 50 });
    expect(executionEvidence([{ ...trade, executionRating: 5 }])).toMatchObject({ avgScore: null, assessed: 0, compliancePercent: null });
    expect(JSON.stringify(rows)).toBe(before);
  });
});
