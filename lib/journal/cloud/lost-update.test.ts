import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AppStorage } from "@/lib/storage";
import type { TradingPlan } from "../types";
import { LocalStorageJournalRepository, resetStampClockForTests } from "../repository";
import { CloudJournalRepository } from "./cloud-repository";
import type { JournalCloudTable } from "./records";
import { markInitialSyncDone } from "./sync-state";
import { trade } from "./testing/fake-remote";
import { openTestCloud, type PostgresJournalRemote, type TestCloud } from "./testing/postgres-remote";

/**
 * JOURNAL-01 (docs/automatic-cross-device-sync-architecture.md, section 6): the current journal sync loses a change that
 * the cloud has already acknowledged. Two complete devices (repository + sync engine + own storage) and the real tables,
 * RLS and trigger of migration 0004.
 *
 *   both devices hold v0 → A and B change the same record → B reads the cloud (still v0) → A sends v1, acknowledged →
 *   B sends v2, made from v0 → the server only compares the clients' times and takes it → A, with nothing left to send,
 *   takes v2 as an ordinary change from the cloud. v1 is nowhere, no conflict on any device.
 *
 * The tests of the first block describe a KNOWN DEFECT: they pass because the loss happens every time. JOURNAL-02
 * (the write carries the version it was made from) must turn them round: B gets a conflict and both versions stay.
 */
let cloud: TestCloud;
let users = 0;
const userId = (n: number) => `00000000-0000-4000-8000-00000000d1${String(n).padStart(2, "0")}`;
const USERS = Array.from({ length: 20 }, (_, i) => userId(i));

/* one browser storage per device; `on` swaps them */
const storages = new Map<string, Record<string, string>>();
let current = "A";
const keep = () => {
  storages.set(current, Object.fromEntries(Array.from({ length: localStorage.length }, (_, i) => [localStorage.key(i)!, localStorage.getItem(localStorage.key(i)!)!])));
};
function on(device: "A" | "B") {
  keep();
  localStorage.clear();
  for (const [k, v] of Object.entries(storages.get(device) ?? {})) localStorage.setItem(k, v);
  current = device;
}

let user: string;
let remoteB: PostgresJournalRemote;
let A: CloudJournalRepository;
let B: CloudJournalRepository;
const sync = async (repo: CloudJournalRepository) => {
  await repo.syncNow();
  await repo.whenIdle();
};
/** Where a text still exists: the whole storage of each device (journal, queue, conflicts, …) and the whole table. */
async function copies(text: string, table: JournalCloudTable) {
  keep();
  const holds = (d: string) => JSON.stringify(storages.get(d)).includes(text);
  return { A: holds("A"), B: holds("B"), cloud: (await cloud.dump(table)).includes(text) };
}

const DAY = "2026-12-01";
const plan = (note: string): TradingPlan => ({ date: DAY, bias: [], levels: [], events: [], checklist: [], note, createdAt: "2026-12-01T08:00:00.000Z", updatedAt: "2026-12-01T08:00:00.000Z" });
const editTrade = (repo: CloudJournalRepository, notes: string) => void repo.saveTrade({ ...repo.getTrade("t1")!, notes });

beforeAll(async () => {
  cloud = await openTestCloud(USERS);
  console.info(`JOURNAL-01 on ${cloud.engine}`);
}, 60_000);
afterAll(() => cloud?.close());

beforeEach(async () => {
  // the engine's own timers (debounce, heartbeat) never fire: every exchange here is started by the test
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  localStorage.clear();
  storages.clear();
  current = "A";
  resetStampClockForTests();
  user = USERS[users++];
  AppStorage.setUserId(user);
  remoteB = await cloud.device(user);
  A = new CloudJournalRepository(new LocalStorageJournalRepository(), await cloud.device(user), undefined, "tab_A");
  B = new CloudJournalRepository(new LocalStorageJournalRepository(), remoteB, undefined, "tab_B");
  for (const d of ["A", "B"] as const) {
    on(d);
    markInitialSyncDone(user);
  }
  on("A");
});
afterEach(() => {
  A.dispose();
  B.dispose();
  vi.useRealTimers();
  AppStorage.setUserId(null);
});

/** Both devices hold v0. */
async function shared(create: (repo: CloudJournalRepository) => void) {
  create(A);
  await sync(A);
  on("B");
  await sync(B);
  on("A");
}
/** B reads the cloud and stops right before sending; A exchanges completely; B sends. Ends on device A after its next exchange. */
async function interleave() {
  on("B");
  let arrived!: () => void, open!: () => void;
  const parked = new Promise<void>((r) => (arrived = r));
  const gate = new Promise<void>((r) => (open = r));
  remoteB.beforeUpsert = () => { arrived(); return gate; };
  const exchangeOfB = sync(B);
  await parked;

  on("A");
  await sync(A);
  // the cloud acknowledged A's change: nothing waits, no error, no conflict
  expect(A.getCloudStatus()).toMatchObject({ state: "synced", pending: 0, conflicts: 0 });

  on("B");
  remoteB.beforeUpsert = undefined;
  open();
  await exchangeOfB;
}

const quiet = { state: "synced", pending: 0, conflicts: 0, blocked: [] };

describe("JOURNAL-01 known defect: a change acknowledged by the cloud is lost without a conflict", () => {
  it("two edits of one trade: A's acknowledged edit is overwritten and exists nowhere", async () => {
    await shared((r) => r.saveTrade(trade("t1", { notes: "v0" })));
    editTrade(A, "edit made on A");
    on("B");
    editTrade(B, "edit made on B");
    await interleave();

    expect(B.getCloudStatus()).toMatchObject(quiet);
    expect(await copies("edit made on A", "journal_trades")).toEqual({ A: true, B: false, cloud: false }); // only A still has it …
    on("A");
    await sync(A);
    expect(await copies("edit made on A", "journal_trades")).toEqual({ A: false, B: false, cloud: false }); // … until its next exchange
    expect(A.getTrade("t1")?.notes).toBe("edit made on B");
    expect(A.getCloudStatus()).toMatchObject(quiet);
    expect(A.listConflicts()).toEqual([]);
  });

  it("an edit on A, a deletion on B: the trade disappears together with A's acknowledged edit", async () => {
    await shared((r) => r.saveTrade(trade("t1", { notes: "v0" })));
    editTrade(A, "edit made on A");
    on("B");
    B.deleteTrade("t1");
    await interleave();
    on("A");
    await sync(A);

    expect(A.getTrade("t1")).toBeNull();
    expect(await copies("edit made on A", "journal_trades")).toEqual({ A: false, B: false, cloud: false });
    expect(A.listConflicts()).toEqual([]);
  });

  it("a deletion on A, an edit on B: the acknowledged deletion is undone, the trade is back on A", async () => {
    await shared((r) => r.saveTrade(trade("t1", { notes: "v0" })));
    A.deleteTrade("t1");
    on("B");
    editTrade(B, "edit made on B");
    await interleave();
    expect(B.getCloudStatus()).toMatchObject(quiet);
    on("A");
    expect(A.getTrade("t1")).toBeNull();
    await sync(A);

    expect(A.getTrade("t1")?.notes).toBe("edit made on B");
    expect(A.listConflicts()).toEqual([]);
  });

  it("the plan of a day: one record for the whole day, A's acknowledged plan is lost", async () => {
    await shared((r) => r.saveTradingPlan(plan("v0")));
    A.saveTradingPlan({ ...A.getTradingPlan(DAY)!, note: "plan made on A" });
    on("B");
    B.saveTradingPlan({ ...B.getTradingPlan(DAY)!, note: "plan made on B" });
    await interleave();
    expect(B.getCloudStatus()).toMatchObject(quiet);
    on("A");
    await sync(A);

    expect(A.getTradingPlan(DAY)?.note).toBe("plan made on B");
    expect(await copies("plan made on A", "journal_day_plans")).toEqual({ A: false, B: false, cloud: false });
    expect(A.listConflicts()).toEqual([]);
  });
});

describe("JOURNAL-01 controls: the same devices and database keep both versions when the order or the clocks differ", () => {
  it("B reads the cloud after A's acknowledgement: a conflict, both versions kept", async () => {
    await shared((r) => r.saveTrade(trade("t1", { notes: "v0" })));
    editTrade(A, "edit made on A");
    on("B");
    editTrade(B, "edit made on B");
    on("A");
    await sync(A);
    on("B");
    await sync(B);

    expect(B.listConflicts()).toMatchObject([{ id: "t1", cloud: { notes: "edit made on A" } }]);
    expect(B.getTrade("t1")?.notes).toBe("edit made on B");
    expect(await copies("edit made on A", "journal_trades")).toEqual({ A: true, B: true, cloud: true });
  });

  it("the same order as the defect, but A's edit carries the later time: the server refuses B, a conflict", async () => {
    await shared((r) => r.saveTrade(trade("t1", { notes: "v0" })));
    on("B");
    editTrade(B, "edit made on B");
    on("A");
    editTrade(A, "edit made on A"); // the only difference: made after B's
    await interleave();

    expect(B.listConflicts()).toMatchObject([{ id: "t1", cloud: { notes: "edit made on A" } }]);
    expect(B.getTrade("t1")?.notes).toBe("edit made on B");
    expect(await copies("edit made on A", "journal_trades")).toEqual({ A: true, B: true, cloud: true });
  });

  it("the row rules of 0004 are on: another account does not see the trade", async () => {
    await shared((r) => r.saveTrade(trade("t1", { notes: "v0" })));
    const stranger = await cloud.device(USERS[USERS.length - 1]);
    expect(await stranger.fetchByIds("journal_trades", ["t1"])).toEqual([]);
    expect((await remoteB.fetchByIds("journal_trades", ["t1"])).map((r) => r.data.notes)).toEqual(["v0"]);
  });
});
