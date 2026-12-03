import React from "react";
import { afterEach, it, expect, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { JournalProvider, useJournal } from "./context";
import { LocalStorageJournalRepository } from "./repository";
import { profileJournalEvidence } from "./profile-evidence";
import { AppStorage, buildKey } from "@/lib/storage";
import { spaceTabChannel } from "@/lib/auth/space-channel";
const auth = vi.hoisted(() => ({ authGeneration: 0 }));
vi.mock("@/lib/auth/auth-context", () => ({ useOptionalAuth: () => auth }));
afterEach(() => { cleanup(); AppStorage.setUserId(null); localStorage.clear(); vi.restoreAllMocks(); });
const A = "00000000-0000-4000-8000-00000000000a", B = "00000000-0000-4000-8000-00000000000b";
function Probe() {
  const j = useJournal(), owner = AppStorage.getActiveSpaceId();
  const data = profileJournalEvidence(j.evidenceSnapshot, { owner, generation: auth.authGeneration, ownerReady: true, profileReady: true,
    ready: j.ready, cloudFlagKnown: j.cloudFlagKnown, cloudActive: j.cloudActive, cloudSettled: j.cloudSettled, online: j.online, cloudStatus: j.cloudStatus },
  "30d", "America/New_York", "2026-12-03T12:00:00Z");
  return <output data-testid="profile-probe">{JSON.stringify({ owner: data.evidence.context?.owner, result: data.statistics?.r.result })}</output>;
}
it("Profile follows actual repository reads Guest → A → B → Guest and another device, without writing game or records", async () => {
  for (const [user, r] of [[null, 0], [A, 1], [B, 2]] as const) {
    AppStorage.setUserId(user);
    const at = "2026-12-01T08:00:00Z";
    AppStorage.setItem("ayra_journal_v1", JSON.stringify({ schemaVersion: 6, accounts: [], strategies: [], notes: [], noTrades: [], weekPlans: [], plans: [],
      trades: [{ id: "same-id", accountId: "same-broker-id", instrument: "EURUSD", direction: "long", status: "closed", result: "win", rMultiple: r,
        openedAt: at, closedAt: at, createdAt: at, updatedAt: at, source: "import", verification: "imported", mistakes: [], emotions: [], schemaVersion: 6 }] }));
    AppStorage.setItem("ayra_demo_v1", JSON.stringify({ xp: 7, coins: 3, achievements: { firstPlan: true }, chronicle: ["keep"] }));
  }
  AppStorage.setUserId(null); auth.authGeneration = 0;
  const repo = new LocalStorageJournalRepository();
  const view = render(<JournalProvider repository={repo}><Probe /></JournalProvider>);
  for (const [user, result] of [[null, 0], [A, 1], [B, 2], [null, 0], [A, 1]] as const) {
    const previous = AppStorage.getActiveSpaceId();
    await act(async () => { AppStorage.setUserId(user); auth.authGeneration++; spaceTabChannel.notifyLocal(previous, AppStorage.getActiveSpaceId()); });
    view.rerender(<JournalProvider repository={repo}><Probe /></JournalProvider>);
    await waitFor(() => expect(JSON.parse(screen.getByTestId("profile-probe").textContent!)).toEqual({ owner: user ? `account:${user}` : "guest", result }));
    const before = [AppStorage.getItem("ayra_journal_v1"), AppStorage.getItem("ayra_demo_v1")];
    const writes = vi.spyOn(Storage.prototype, "setItem");
    act(() => window.dispatchEvent(new StorageEvent("storage", { key: buildKey(AppStorage.resolveSpace(), "ayra_journal_v1") })));
    view.rerender(<JournalProvider repository={repo}><Probe /></JournalProvider>);
    expect([AppStorage.getItem("ayra_journal_v1"), AppStorage.getItem("ayra_demo_v1")]).toEqual(before);
    expect(writes).not.toHaveBeenCalled(); writes.mockRestore();
  }
  const raw = JSON.parse(AppStorage.getItem("ayra_journal_v1")!); raw.trades[0].rMultiple = 3;
  AppStorage.setItem("ayra_journal_v1", JSON.stringify(raw));
  act(() => window.dispatchEvent(new StorageEvent("storage", { key: null })));
  await waitFor(() => expect(JSON.parse(screen.getByTestId("profile-probe").textContent!).result).toBe(3));
});
