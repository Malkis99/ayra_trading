import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AppStorage } from "@/lib/storage";
import { LocalStorageJournalRepository, resetStampClockForTests } from "../repository";
import { CloudJournalRepository } from "./cloud-repository";
import { JOURNAL_CLOUD_FLAG_TTL_MS } from "./config";
import { SyncOutbox } from "./outbox";
import { readBase, readConflicts, readRevisions, updateRevisions, writeConflicts } from "./sync-merge";
import { RECORD_REFUSED } from "./sync-engine";
import { markInitialSyncDone } from "./sync-state";
import { trade } from "./testing/fake-remote";
import { openTestCloud, type PostgresJournalRemote, type TestCloud } from "./testing/postgres-remote";

/**
 * JOURNAL-03: what the device does with the server's revisions (0034, real tables and triggers). «Another device» writes
 * through its own signed-in connection, like the app does.
 */
let cloud: TestCloud;
let n = 0;
const USERS = Array.from({ length: 40 }, (_, i) => `00000000-0000-4000-8000-00000000d3${String(i).padStart(2, "0")}`);
let user: string;
let remote: PostgresJournalRemote, other: PostgresJournalRemote;
let app: CloudJournalRepository;
let clock = 0; // moves the app's clock

const sync = async () => {
  await app.syncNow();
  await app.whenIdle();
};
const KEY = "journal_trades:t1";
const row = async (id = "t1") => (await other.fetchByIds("journal_trades", [id], true))[0];
const edit = (notes: string, id = "t1") => void app.saveTrade({ ...app.getTrade(id)!, notes });
/**
 * Changes of two devices never fall into one millisecond here: such changes are not told apart (a known limit,
 * docs/journal-02-revisions-proposal.md section 9), and on a fast machine a test would fail by chance.
 */
const past = (ms: number) => { while (Date.now() <= ms); };
/** The other device: a change made from the version that is in the cloud now, later than the one made here. */
async function otherDevice(notes: string, id = "t1") {
  const now = await row(id);
  const at = Math.max(Date.now(), Date.parse(String(now.data.updatedAt)) + 1, Date.parse(app.getTrade(id)?.updatedAt ?? "1970-01-01") + 1);
  const updatedAt = new Date(at).toISOString();
  expect((await other.upsert("journal_trades", [{ id, data: { ...now.data, notes, updatedAt }, device_id: "dev_other", expected_revision: now.revision }])).written).toEqual([id]);
  past(at);
}
const quiet = { state: "synced", pending: 0, conflicts: 0 };

beforeAll(async () => {
  cloud = await openTestCloud(USERS, { revisions: true });
}, 60_000);
afterAll(() => cloud?.close());
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
  localStorage.clear();
  resetStampClockForTests();
  clock = 0;
  user = USERS[n++];
  AppStorage.setUserId(user);
  markInitialSyncDone(user);
  remote = await cloud.device(user);
  other = await cloud.device(user);
  app = new CloudJournalRepository(new LocalStorageJournalRepository(), remote, () => new Date(Date.now() + clock), "tab_1");
});
afterEach(() => {
  app.dispose();
  vi.useRealTimers();
  AppStorage.setUserId(null);
});
/** One trade, in the cloud and here. */
async function synced() {
  app.saveTrade(trade("t1", { notes: "v0" }));
  await sync();
  expect(app.getCloudStatus()).toMatchObject(quiet);
}

describe("JOURNAL-03 revisions on the device", () => {
  it("every change is sent with the revision it was made from; the answer's revision is remembered", async () => {
    const sent: (number | undefined)[] = [];
    const upsert = remote.upsert.bind(remote);
    remote.upsert = async (t, rows) => { sent.push(...rows.map((r) => r.expected_revision)); return upsert(t, rows); };
    await synced();
    edit("v1");
    await sync();
    app.deleteTrade("t1");
    await sync();
    expect(sent).toEqual([0, 1, 2]);
    expect(readRevisions(user)[KEY]).toBe(3);
    await otherDevice("back again");
    await sync();
    expect(readRevisions(user)[KEY]).toBe(4);
  });

  it("the answer to a send was lost: the retry recognises its own write, no conflict, nothing sent twice", async () => {
    await synced();
    const upsert = remote.upsert.bind(remote);
    remote.upsert = async (t, rows) => { await upsert(t, rows); throw new Error("Failed to fetch"); };
    edit("v1");
    await sync();
    expect(app.getCloudStatus()).toMatchObject({ state: "offline", pending: 1 });
    remote.upsert = upsert;
    await sync();
    expect(app.getCloudStatus()).toMatchObject(quiet);
    expect(await row()).toMatchObject({ revision: 2, data: { notes: "v1" } });
    expect(readRevisions(user)[KEY]).toBe(2);
  });

  it("this device's clock is behind: the change gets a time after the cloud's and goes, from the same revision", async () => {
    await synced();
    const data = { ...(await row()).data, updatedAt: "2026-01-01T00:00:00.000Z", notes: "slow clock" };
    new LocalStorageJournalRepository().replaceAllRecords({ ...app.getAllRecords(), trades: [data as never] });
    new SyncOutbox(user).enqueue([{ table: "journal_trades", id: "t1", version: "x" }], 0, 0);
    await sync();
    await sync();
    expect(await row()).toMatchObject({ revision: 2, data: { notes: "slow clock" } });
    expect(app.getCloudStatus()).toMatchObject(quiet);
  });

  describe("data synced before this version of the app: the revision is unknown", () => {
    const forget = () => localStorage.removeItem(`ayra:${user}:ayra_sync_revisions`);

    it("the cloud still holds the version this device started from: one refusal, its revision is learned, the change goes", async () => {
      await synced();
      forget();
      edit("queued before the update");
      const upserts = vi.spyOn(remote, "upsert");
      remote.fetchSince = async () => []; // an unchanged record does not come with a pull
      await sync();
      await sync();
      expect(upserts.mock.calls.map(([, rows]) => rows[0].expected_revision)).toEqual([0, 1]);
      expect(await row()).toMatchObject({ revision: 2, data: { notes: "queued before the update" } });
      expect(app.getCloudStatus()).toMatchObject(quiet);
    });

    it("the cloud moved on, and the pull did not see it: a conflict, never a guess", async () => {
      await synced();
      forget();
      edit("mine");
      await otherDevice("theirs");
      remote.fetchSince = async () => [];
      await sync();
      expect(await row()).toMatchObject({ revision: 2, data: { notes: "theirs" } });
      expect(readConflicts(user)[KEY]).toMatchObject({ cloud: { notes: "theirs" }, revision: 2 });
      expect(app.getTrade("t1")?.notes).toBe("mine");
    });

    it("a conflict found before the update has no revision: «keep this device» still cannot overwrite a newer cloud version", async () => {
      await synced();
      await otherDevice("theirs 1");
      edit("mine");
      await sync();
      const conflicts = readConflicts(user);
      delete conflicts[KEY].revision;
      writeConflicts(user, conflicts);
      forget();
      remote.fetchSince = async () => []; // the pull has not brought it yet
      await otherDevice("theirs 2");
      app.resolveConflict("journal_trades", "t1", "device");
      await app.whenIdle();
      expect(readConflicts(user)[KEY]).toMatchObject({ cloud: { notes: "theirs 2" }, revision: 3 });
      expect((await row()).data.notes).toBe("theirs 2");
    });
  });

  it("the cloud changes again while the dialog is open: the choice does not overwrite the unseen version", async () => {
    await synced();
    await otherDevice("theirs 1");
    edit("mine");
    await sync();
    expect(app.listConflicts()).toMatchObject([{ cloud: { notes: "theirs 1" }, revision: 2 }]);
    remote.fetchSince = async () => [];
    await otherDevice("theirs 2");
    app.resolveConflict("journal_trades", "t1", "device");
    await app.whenIdle();
    expect(app.listConflicts()).toMatchObject([{ cloud: { notes: "theirs 2" }, revision: 3 }]);
    expect((await row()).data.notes).toBe("theirs 2");
    const upserts = vi.spyOn(remote, "upsert");
    app.resolveConflict("journal_trades", "t1", "device");
    await app.whenIdle();
    expect(upserts.mock.calls.map(([, rows]) => rows[0].expected_revision)).toEqual([3]); // the version that was shown
    expect(await row()).toMatchObject({ revision: 4, data: { notes: "mine" } });
    await sync();
    expect(app.getCloudStatus()).toMatchObject(quiet);
  });

  it("a newer cloud version that arrives for an open conflict reaches the screen", async () => {
    await synced();
    await otherDevice("theirs 1");
    edit("mine");
    await sync();
    await otherDevice("theirs 2");
    const seen: unknown[] = [];
    const unsubscribe = app.subscribeStatus(() => seen.push(app.listConflicts()[0]?.cloud.notes));
    await sync();
    unsubscribe();
    expect(seen).toContain("theirs 2");
  });

  it("the record was only sent again (same version, next revision): no conflict, the change goes on top", async () => {
    await synced();
    const same = await row();
    remote.fetchSince = async () => [];
    await other.upsert("journal_trades", [{ id: "t1", data: same.data, device_id: "dev_other", expected_revision: 1 }]);
    edit("v1");
    await sync();
    await sync();
    expect(await row()).toMatchObject({ revision: 3, data: { notes: "v1" } });
    expect(app.listConflicts()).toEqual([]);
  });

  it("two devices saved one trade in the same millisecond: the device without a waiting change takes the cloud's contents", async () => {
    await synced();
    const same = await row();
    await other.upsert("journal_trades", [{ id: "t1", data: { ...same.data, notes: "same millisecond" }, device_id: "dev_other", expected_revision: 1 }]);
    await sync();
    expect(app.getTrade("t1")?.notes).toBe("same millisecond");
    expect(readRevisions(user)[KEY]).toBe(2);
  });

  it("journal settings: the newer one wins without a dialog, over the revision just seen (J3)", async () => {
    app.setPreferences({ ...app.getPreferences(), defaultUnit: "money" });
    await sync();
    const settings = async () => (await other.fetchByIds("journal_settings", ["journal"], true))[0];
    const first = await settings();
    expect(first.revision).toBe(1);
    const upsert = remote.upsert.bind(remote);
    // another device saves the settings after this one read them, a moment earlier by the clock
    remote.upsert = async (t, rows) => {
      remote.upsert = upsert;
      await other.upsert("journal_settings", [{ id: "journal", data: { ...first.data, updatedAt: new Date(Date.parse(String(first.data.updatedAt)) + 1).toISOString(), preferences: {} }, device_id: "dev_other", expected_revision: 1 }]);
      return upsert(t, rows);
    };
    await new Promise((r) => setImmediate(r));
    app.setPreferences({ ...app.getPreferences(), defaultUnit: "R" });
    await sync();
    await sync();
    expect(app.listConflicts()).toEqual([]);
    expect(app.getCloudStatus()).toMatchObject(quiet);
    expect(await settings()).toMatchObject({ revision: 3, data: { updatedAt: app.getAllRecords().settingsUpdatedAt } });
  });

  it("a record written by a newer app version is not overwritten; it is not asked for without end", async () => {
    await synced();
    const now = await row();
    await other.upsert("journal_trades", [{ id: "t1", data: { ...now.data, schemaVersion: 99, notes: "new format", updatedAt: new Date(Date.now() + 1000).toISOString() }, device_id: "dev_new", expected_revision: 1 }]);
    edit("old app");
    const upserts = vi.spyOn(remote, "upsert");
    await sync();
    expect((await row()).data).toMatchObject({ schemaVersion: 99, notes: "new format" });
    expect(app.getTrade("t1")?.notes).toBe("old app");
    expect(app.getCloudStatus()).toMatchObject({ state: "error", lastError: RECORD_REFUSED, pending: 1 });
    expect(upserts).toHaveBeenCalledTimes(1);
    expect(new SyncOutbox(user).nextDueAt()! - Date.now()).toBeGreaterThan(500); // a pause, not a loop
  });

  it("the row was removed from the cloud by hand: the change is sent as a new record", async () => {
    await synced();
    edit("v1");
    await cloud.sql("DELETE FROM public.journal_trades WHERE user_id = $1", [user]);
    await sync();
    await sync();
    expect(await row()).toMatchObject({ revision: 1, data: { notes: "v1" } });
    expect(readBase(user)[KEY]).toBeTruthy();
    expect(app.getCloudStatus()).toMatchObject(quiet);
  });

  describe("the first sync of a device that already has a journal", () => {
    const put = async (id: string, notes: string) => {
      const at = Date.now();
      await other.upsert("journal_trades", [{ id, data: { ...trade(id, { notes }), updatedAt: new Date(at).toISOString() } as never, device_id: "dev_other", expected_revision: 0 }]);
      past(at);
    };
    beforeEach(() => localStorage.removeItem(`ayra:${user}:ayra_sync_state`));

    it("remembers the revision of everything: downloaded, uploaded, different", async () => {
      await put("cloud_only", "c");
      await put("both", "theirs");
      app.saveTrade(trade("both", { notes: "mine" }));
      app.saveTrade(trade("here_only", { notes: "h" }));
      const fetchSince = remote.fetchSince.bind(remote);
      remote.fetchSince = async (t, s, r) => (s === null ? fetchSince(t, s, r) : []); // later pulls do not bring unchanged records
      await app.runInitialSync();
      await app.whenIdle();
      expect(readRevisions(user)).toMatchObject({ "journal_trades:cloud_only": 1, "journal_trades:here_only": 1 });
      expect(readConflicts(user)).toMatchObject({ "journal_trades:both": { cloud: { notes: "theirs" }, revision: 1 } });
    });

    it("a record appears in the cloud between the comparison and the upload: a conflict, not an overwrite", async () => {
      app.saveTrade(trade("t1", { notes: "mine" }));
      const upsert = remote.upsert.bind(remote);
      remote.upsert = async (t, rows) => {
        remote.upsert = upsert;
        await other.upsert("journal_trades", [{ id: "t1", data: { ...rows[0].data, notes: "theirs", updatedAt: "2026-10-17T09:00:00.000Z" }, device_id: "dev_other", expected_revision: 0 }]);
        return upsert(t, rows);
      };
      await app.runInitialSync();
      await app.whenIdle();
      await sync();
      expect(await row()).toMatchObject({ revision: 1, data: { notes: "theirs" } });
      expect(app.listConflicts()).toMatchObject([{ id: "t1", cloud: { notes: "theirs" } }]);
      expect(app.getTrade("t1")?.notes).toBe("mine");
    });
  });

  it("the switch for old clients on: this app works as usual", async () => {
    await synced();
    await cloud.requireRevisions(user, true);
    edit("v1");
    app.saveTrade(trade("t2"));
    await sync();
    expect(app.getCloudStatus()).toMatchObject(quiet);
    expect((await row()).data.notes).toBe("v1");
  });

  it("many records at once, one of them changed elsewhere: only that one waits for a choice", async () => {
    for (let i = 0; i < 120; i++) app.saveTrade(trade(`m${i}`, { notes: "v0" }));
    app.saveTrade(trade("t1", { notes: "v0" }));
    await sync();
    for (let i = 0; i < 120; i++) edit("v1", `m${i}`);
    edit("mine");
    remote.fetchSince = async () => [];
    await otherDevice("theirs");
    await sync();
    expect(app.listConflicts().map((c) => c.id)).toEqual(["t1"]);
    expect(app.getCloudStatus()).toMatchObject({ pending: 0, conflicts: 1 });
    expect((await other.fetchSince("journal_trades", null, true)).filter((r) => r.data.notes === "v1" && r.revision === 2)).toHaveLength(120);
  }, 30_000);
});

describe("JOURNAL-03 the server gets revisions, or loses them, while the app is open", () => {
  it("before 0034 as before; after it the change goes with a revision; after a rollback and a new application nothing is overwritten", async () => {
    const own = await openTestCloud([user]);
    try {
      app.dispose();
      remote = await own.device(user);
      other = await own.device(user);
      app = new CloudJournalRepository(new LocalStorageJournalRepository(), remote, () => new Date(Date.now() + clock), "tab_2");
      const upserts = vi.spyOn(remote, "upsert");
      const last = () => upserts.mock.calls.at(-1)![1][0].expected_revision;
      app.saveTrade(trade("t1", { notes: "v0" }));
      await sync();
      expect(last()).toBeUndefined();
      expect(readRevisions(user)).toEqual({});

      await own.migrate(true);
      edit("asked before the migration"); // the answer «no revisions» is still remembered
      await sync();
      expect(last()).toBeUndefined();
      expect(app.getCloudStatus()).toMatchObject(quiet);
      clock += JOURNAL_CLOUD_FLAG_TTL_MS + 1;
      edit("asked after it");
      await sync();
      expect(last()).toBeGreaterThan(1.7e12); // learned from the row
      const beforeRollback = readRevisions(user)[KEY];

      await own.migrate(false);
      edit("during the rollback");
      await sync(); // refused once: the columns are gone
      expect(app.getCloudStatus()).toMatchObject({ state: "error", pending: 1 });
      await sync();
      expect(last()).toBeUndefined();
      expect(app.getCloudStatus()).toMatchObject(quiet);

      // applied again; another device changes the record; this one still remembers the old revision
      await own.migrate(true);
      await otherDevice("theirs");
      clock += JOURNAL_CLOUD_FLAG_TTL_MS + 1;
      expect(readRevisions(user)[KEY]).toBe(beforeRollback);
      edit("mine");
      remote.fetchSince = async () => [];
      await sync();
      expect(app.listConflicts()).toMatchObject([{ cloud: { notes: "theirs" } }]);
    } finally {
      await own.close();
    }
  }, 60_000);

  it("the switch is turned on while the app still believes there are no revisions: one refusal, then it goes", async () => {
    await synced();
    remote.hasRevisions = async () => false;
    app.dispose();
    app = new CloudJournalRepository(new LocalStorageJournalRepository(), remote, undefined, "tab_3");
    await sync();
    await cloud.requireRevisions(user, true);
    delete (remote as { hasRevisions?: unknown }).hasRevisions; // the real answer from now on
    edit("v1");
    await sync();
    expect(app.getCloudStatus()).toMatchObject({ state: "error", pending: 1 });
    await sync();
    expect(app.getCloudStatus()).toMatchObject(quiet);
    expect((await row()).data.notes).toBe("v1");
  });

  it("the server cannot say whether it has revisions: nothing is sent blindly", async () => {
    await synced();
    app.dispose();
    app = new CloudJournalRepository(new LocalStorageJournalRepository(), remote, undefined, "tab_4");
    remote.hasRevisions = async () => { throw new Error("Failed to fetch"); };
    const upserts = vi.spyOn(remote, "upsert");
    edit("v1");
    await sync();
    expect(upserts).not.toHaveBeenCalled();
    expect(app.getCloudStatus()).toMatchObject({ state: "offline", pending: 1 });
    updateRevisions(user, {});
  });
});
