import { afterEach, expect, it, vi } from "vitest";
import { LocalStorageJournalRepository } from "./repository";
import { AppStorage } from "@/lib/storage";
import type { Trade } from "./types";
afterEach(() => { vi.restoreAllMocks(); localStorage.clear(); });
const trade: Trade = { id: "safe", accountId: "a", instrument: "EURUSD", status: "open", direction: "long", openedAt: "2026-11-20T10:00:12.345Z", result: "breakeven", emotions: [], mistakes: [], source: "manual", verification: "unverified", createdAt: "2026-11-20T10:00:00Z", updatedAt: "2026-11-20T10:00:00Z", schemaVersion: 6 };
it("confirms the actual local write and preserves an unknown closing timestamp", () => {
  const repo = new LocalStorageJournalRepository(); repo.saveTrade(trade);
  expect(repo.getTrade(trade.id)?.closedAt).toBeUndefined(); expect(repo.getTrade(trade.id)?.openedAt).toBe(trade.openedAt);
});
it("does not acknowledge a write swallowed by the storage abstraction", () => {
  const repo = new LocalStorageJournalRepository(); repo.saveTrade(trade);
  const before = localStorage.getItem("ayra_journal_v1");
  vi.spyOn(AppStorage, "setItem").mockImplementation(() => {});
  expect(() => repo.saveTrade({ ...trade, notes: "must remain in the editor" })).toThrow("Trade write was not confirmed");
  expect(localStorage.getItem("ayra_journal_v1")).toBe(before);
});
it("never replaces unreadable historical data with an empty journal", () => {
  localStorage.setItem("ayra_journal_v1", "{broken-history");
  expect(() => new LocalStorageJournalRepository().saveTrade(trade)).toThrow();
  expect(localStorage.getItem("ayra_journal_v1")).toBe("{broken-history");
});
