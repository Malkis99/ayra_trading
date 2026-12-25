import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AppStorage } from "@/lib/storage";
import { LocalStorageJournalRepository, resetStampClockForTests } from "../repository";
import { CloudJournalRepository } from "./cloud-repository";
import { markInitialSyncDone } from "./sync-state";
import { trade } from "./testing/fake-remote";
import { openTestCloud, type TestCloud } from "./testing/postgres-remote";

/**
 * JOURNAL-02: a client that knows nothing of revisions on a database with migration 0034: a tab opened before JOURNAL-03.
 * Its stand-in is today's app told that the server has no revisions — then it sends exactly what the old one sent.
 */
const OFF = "00000000-0000-4000-8000-00000000d201", ON = "00000000-0000-4000-8000-00000000d202";
let cloud: TestCloud;
let app: CloudJournalRepository;
const sync = async () => {
  await app.syncNow();
  await app.whenIdle();
};
async function open(user: string) {
  AppStorage.setUserId(user);
  markInitialSyncDone(user);
  const remote = await cloud.device(user);
  remote.hasRevisions = async () => false;
  app = new CloudJournalRepository(new LocalStorageJournalRepository(), remote, undefined, "tab_old");
  app.saveTrade(trade("t1", { notes: "v0" }));
  await sync();
  expect(app.getCloudStatus()).toMatchObject({ state: "synced", pending: 0 });
}

beforeAll(async () => {
  cloud = await openTestCloud([OFF, ON], { revisions: true });
}, 60_000);
afterAll(() => cloud?.close());
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  localStorage.clear();
  resetStampClockForTests();
});
afterEach(() => {
  app.dispose();
  vi.useRealTimers();
  AppStorage.setUserId(null);
});

describe("JOURNAL-02: a client without revisions on a database that has them", () => {
  it("switch off: edits, plans and deletions are sent as before", async () => {
    await open(OFF);
    app.saveTrade({ ...app.getTrade("t1")!, notes: "edited" });
    app.saveTradingPlan({ date: "2026-12-01", bias: [], levels: [], events: [], checklist: [], note: "plan", createdAt: "2026-12-01T08:00:00.000Z", updatedAt: "2026-12-01T08:00:00.000Z" });
    await sync();
    expect(app.getCloudStatus()).toMatchObject({ state: "synced", pending: 0, conflicts: 0 });
    expect(JSON.parse(await cloud.dump("journal_trades"))).toMatchObject({ revision: 2, expected_revision: null, data: { notes: "edited" } });
    app.deleteTrade("t1");
    await sync();
    expect(JSON.parse(await cloud.dump("journal_trades"))).toMatchObject({ revision: 3, data: { deletedAt: expect.any(String) } });
    expect(JSON.parse(await cloud.dump("journal_day_plans"))).toMatchObject({ revision: 1, data: { note: "plan" } });
  });

  it("switch on: a change of an existing record is refused with an error; it stays on the device and in the queue, the cloud keeps its version", async () => {
    await open(ON);
    await cloud.requireRevisions(ON, true);
    app.saveTrade({ ...app.getTrade("t1")!, notes: "edit in an old tab" });
    await sync();
    await sync();
    expect(app.getCloudStatus()).toMatchObject({ state: "error", lastError: "journal_revision_required", pending: 1, conflicts: 0 });
    expect(app.getTrade("t1")?.notes).toBe("edit in an old tab");
    expect(await cloud.dump("journal_trades")).not.toContain("edit in an old tab");

    // the owner turns the switch off again (rollback): the waiting edit goes
    await cloud.requireRevisions(ON, false);
    await sync();
    expect(app.getCloudStatus()).toMatchObject({ state: "synced", pending: 0 });
    expect(await cloud.dump("journal_trades")).toContain("edit in an old tab");
  });
});
