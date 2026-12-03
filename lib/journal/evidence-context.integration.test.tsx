import React from "react";
import { afterEach, it, expect, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { JournalProvider, useJournal } from "./context";
import { LocalStorageJournalRepository } from "./repository";
import { journalEvidence } from "./evidence-context";
import { defaultReportFilters } from "./reports";
import { AppStorage, buildKey } from "@/lib/storage";
import { spaceTabChannel } from "@/lib/auth/space-channel";
const auth = vi.hoisted(() => ({ authGeneration: 0 }));
vi.mock("@/lib/auth/auth-context", () => ({ useOptionalAuth: () => auth }));
afterEach(() => { cleanup(); AppStorage.setUserId(null); localStorage.clear(); vi.restoreAllMocks(); });
const A = "00000000-0000-4000-8000-00000000000a", B = "00000000-0000-4000-8000-00000000000b";
function Probe() {
  const j = useJournal(), owner = AppStorage.getActiveSpaceId();
  const data = journalEvidence(j.evidenceSnapshot, { owner, generation: auth.authGeneration, ownerReady: true, profileReady: true,
    ready: j.ready, cloudFlagKnown: j.cloudFlagKnown, cloudActive: j.cloudActive, cloudSettled: j.cloudSettled, online: j.online, cloudStatus: j.cloudStatus },
  { ...defaultReportFilters(), period: "all" }, "America/New_York", "2026-12-03T12:00:00Z");
  return <output data-testid="evidence-probe">{JSON.stringify({ scope: j.evidenceSourceScope, status: data.status, source: data.daily[0]?.facts.maxTrades.sourceVersions, count: data.daily[0]?.facts.trades.value, score: data.daily[0]?.facts.processScore.value })}</output>;
}
it("provider tags each actual repository read: Guest → A → B → Guest, new same-owner generation and storage events", async () => {
  auth.authGeneration = 0;
  for (const [user, cap] of [[null, 0], [A, 1], [B, 2]] as const) {
    AppStorage.setUserId(user);
    AppStorage.setItem("ayra_journal_v1", JSON.stringify({ schemaVersion: 6, accounts: [], trades: [], strategies: [], notes: [], noTrades: [], weekPlans: [], plans: [{ date: "2026-12-01", bias: [], levels: [], events: [], checklist: [], limits: { maxTrades: cap }, planRevision: `owner-${cap}`, createdAt: "2026-12-01T08:00:00Z", updatedAt: "2026-12-01T08:00:00Z" }] }));
    AppStorage.setItem("ayra_demo_v1", JSON.stringify({ xp: 7, coins: 3, achievements: { firstPlan: true }, chronicle: ["keep"] }));
  }
  AppStorage.setUserId(null);
  const repo = new LocalStorageJournalRepository();
  const view = render(<JournalProvider repository={repo}><Probe /></JournalProvider>);
  for (const [user, cap] of [[null, 0], [A, 1], [B, 2], [null, 0], [A, 1]] as const) {
    const previous = AppStorage.getActiveSpaceId();
    await act(async () => { AppStorage.setUserId(user); auth.authGeneration++; spaceTabChannel.notifyLocal(previous, AppStorage.getActiveSpaceId()); });
    view.rerender(<JournalProvider repository={repo}><Probe /></JournalProvider>);
    const owner = user ? `account:${user}` : "guest";
    await waitFor(() => {
      const data = JSON.parse(screen.getByTestId("evidence-probe").textContent!);
      expect(data.scope).toEqual({ owner, generation: auth.authGeneration });
      expect(data.status).toBe("local"); expect(data.source["plan:2026-12-01"]).toContain(`owner-${cap}`); expect(data.count).toBe(0);
    });
    const journalBefore = AppStorage.getItem("ayra_journal_v1"), gameBefore = AppStorage.getItem("ayra_demo_v1");
    const writes = vi.spyOn(Storage.prototype, "setItem");
    act(() => window.dispatchEvent(new StorageEvent("storage", { key: buildKey(AppStorage.resolveSpace(), "ayra_journal_v1") })));
    view.rerender(<JournalProvider repository={repo}><Probe /></JournalProvider>);
    expect(AppStorage.getItem("ayra_journal_v1")).toBe(journalBefore);
    expect(AppStorage.getItem("ayra_demo_v1")).toBe(gameBefore);
    expect(writes).not.toHaveBeenCalled(); writes.mockRestore();
  }
  // A second device changes the stored revision. A relevant storage notification causes a fresh read.
  const raw = JSON.parse(AppStorage.getItem("ayra_journal_v1")!); raw.plans[0].planRevision = "other-device";
  AppStorage.setItem("ayra_journal_v1", JSON.stringify(raw));
  act(() => window.dispatchEvent(new StorageEvent("storage", { key: null })));
  await waitFor(() => expect(screen.getByTestId("evidence-probe").textContent).toContain("other-device"));
});
