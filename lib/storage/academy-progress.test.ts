import "fake-indexeddb/auto";
import { IDBFactory, IDBObjectStore as FakeObjectStore } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppStorage } from "./index";
import { deleteAccountDeviceData, deletedAccountsWithDeviceCopy, deletionsOnDevice, eraseAfterServerDeletion, eraseUnconfirmedCopy } from "./account-erase";
import { classifyDeletionResponse, confirmServerDeletion, confirmationKept, confirmedDeletions, unknownDeletions } from "./account-deletion";
import { deleteGuestData, exportGuestData } from "./profile-transfer";
import {
  ACADEMY_BACKUPS, ACADEMY_EXPORT_UNAVAILABLE, ACADEMY_RECORD, loadAcademyProgress, MAX_BACKUPS, resetAcademyProgressForTests, subscribeAcademyProgress, updateAcademyProgress,
} from "./academy-progress";
import { eraseFenced, fenceDeletedSpaces, fenceHolds, markFenceDeleted, readFenced, setFenceDepsForTests, writeFenced } from "./space-fence";
import { FOCUS_DATABASE, openFocusDatabase } from "./market-focus-db";
import { fakeLocks, type FakeLocks } from "./fake-locks.test-helper";
import { planDrafts } from "./plan-drafts";
import { ayraTradesFrom } from "@/lib/journal/import/parsers/ayra";
import { PRACTICE_SETS } from "@/content/academy/practice";
import { draftOf, finishAttempt, markStudied, MAX_TOPICS, putDraft, type AcademyProgress, type PracticeDraft } from "@/lib/academy/progress";
import type { Answer, Verdict } from "@/lib/academy/practice";
import { spaceTabChannel } from "@/lib/auth/space-channel";

// AC-4a: Academy progress per storage space on this device, in the space fence (integration with AppStorage and the erases).

const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
const SA = `account:${A}`;
const SB = `account:${B}`;
const T = "2026-12-05T10:00:00.000Z";
const RISK = PRACTICE_SETS.find((s) => s.topic === "topic_risk_mgmt")!;
const IDS = RISK.tasks.map((t) => t.id);
let locks: FakeLocks;
let idb: IDBFactory;

const mark = (topic = "topic_risk_mgmt") => (p: AcademyProgress) => markStudied(p, topic, "1.2", T);
const epochOf = async (space: string) => (await loadAcademyProgress(space)).epoch;
const update = async (space: string, change: (p: AcademyProgress) => AcademyProgress) => updateAcademyProgress(space, await epochOf(space), change);
const studied = async (space: string) => Object.keys((await loadAcademyProgress(space)).reading.progress.topics).sort();
const rawOf = async (space: string, name = ACADEMY_RECORD) => (await readFenced(space, [name])).records[name];
/** Puts text straight into the store, as an older or newer app, another tab or a damaged disk could leave it. */
const putRaw = async (space: string, raw: string) =>
  writeFenced(space, [ACADEMY_RECORD], (await readFenced(space, [])).epoch, () => ({ puts: { [ACADEMY_RECORD]: raw }, value: null }));
const accountKeys = (id: string) => Object.keys(localStorage).filter((k) => k.startsWith(`ayra:${id}:`));
const unsaved = (over: { index?: number; answers?: Record<string, Answer>; verdicts?: Record<string, Verdict> } = {}): Omit<PracticeDraft, "rev"> =>
  draftOf({ id: "attempt-0002", round: "all", ids: IDS, index: 1, answers: { [IDS[0]]: { kind: "numeric", text: "0,34" } }, verdicts: { [IDS[0]]: { correct: true } }, ...over }, RISK.version, T)!;

beforeEach(() => {
  localStorage.clear();
  AppStorage.setUserId(null);
  locks = fakeLocks();
  idb = new IDBFactory();
  setFenceDepsForTests({ idb, locks, lockTimeoutMs: 300 });
  resetAcademyProgressForTests();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setFenceDepsForTests(null);
});

describe("one record per space", () => {
  it("guest, account A and account B each keep their own progress", async () => {
    expect((await update("guest", mark("topic_biases"))).ok).toBe(true);
    AppStorage.setUserId(A);
    expect((await update(SA, mark("topic_risk_mgmt"))).ok).toBe(true);
    AppStorage.setUserId(B);
    expect((await update(SB, mark("topic_drawdown"))).ok).toBe(true);
    expect(await studied("guest")).toEqual(["topic_biases"]);
    expect(await studied(SA)).toEqual(["topic_risk_mgmt"]);
    expect(await studied(SB)).toEqual(["topic_drawdown"]);
  });

  it("a write bound to a space that is no longer active is refused and changes nothing (A → B → A cannot be mixed up)", async () => {
    AppStorage.setUserId(B);
    expect(await updateAcademyProgress(SA, 0, mark())).toEqual({ ok: false, reason: "space" });
    expect(await updateAcademyProgress("guest", 0, mark())).toEqual({ ok: false, reason: "space" });
    expect(await rawOf(SA)).toBeNull();
    expect(await rawOf("guest")).toBeNull();
  });

  it("an account deleted on the server is never written again on this device", async () => {
    AppStorage.setUserId(A);
    AppStorage.markAccountDeleted(A);
    expect(await update(SA, mark())).toEqual({ ok: false, reason: "deleted" });
    expect(await rawOf(SA)).toBeNull();
  });
});

describe("erasing on this device (account erase, guest delete, export)", () => {
  it("erasing an account's copy takes its progress, raises its epoch and leaves the other account alone", async () => {
    AppStorage.setUserId(A);
    await update(SA, mark());
    AppStorage.setUserId(B);
    await update(SB, mark());
    await deleteAccountDeviceData(A);
    expect(await rawOf(SA)).toBeNull();
    expect(await readFenced(SA, [])).toMatchObject({ epoch: 1, erase: "done" });
    expect(await studied(SB)).toEqual(["topic_risk_mgmt"]);
  });

  it("a write begun before the erase and paused between its check and its commit: the erase waits, then nothing of A is left", async () => {
    AppStorage.setUserId(A);
    localStorage.setItem(`ayra:${A}:ayra_lang_note`, "x"); // some key of A, as the erase finds it
    const epoch = await epochOf(SA);
    const pause = locks.pauseNext(`ayra:space-fence:${SA}`, "shared");
    const write = updateAcademyProgress(SA, epoch, mark()); // checks passed (A active), now held inside the lock
    await pause.granted;
    // one process plays both tabs, so the active space is switched to what each tab has when it runs: the erasing tab has
    // signed out of A (B), the writing tab still has A
    AppStorage.setUserId(B);
    const erasing = locks.pauseNext(`ayra:space-fence:${SA}`, "exclusive");
    const erase = deleteAccountDeviceData(A);
    await new Promise((r) => setTimeout(r, 20));
    expect(accountKeys(A)).toEqual([`ayra:${A}:ayra_lang_note`]); // the erase has not started its exclusive phase
    AppStorage.setUserId(A);
    pause.resume();
    expect((await write).ok).toBe(true); // finished before the exclusive phase, as allowed
    await erasing.granted;
    AppStorage.setUserId(B);
    erasing.resume();
    await erase;
    expect(await rawOf(SA)).toBeNull(); // and then erased with everything else
    expect(accountKeys(A)).toEqual([]);
  });

  it("an older tab that still shows A writes after the erase: refused, A's progress does not come back", async () => {
    AppStorage.setUserId(A);
    const epoch = await epochOf(SA);
    await updateAcademyProgress(SA, epoch, mark("topic_biases"));
    AppStorage.setUserId(B);
    await deleteAccountDeviceData(A);
    AppStorage.setUserId(A); // the older tab still has A active, with the epoch it loaded before the erase
    expect(await updateAcademyProgress(SA, epoch, mark("topic_drawdown"))).toEqual({ ok: false, reason: "erased" });
    expect(await rawOf(SA)).toBeNull();
    expect(accountKeys(A).filter((k) => !k.endsWith("ayra_storage_schema_version"))).toEqual([]);
  });

  it("the guest export carries the guest's progress; deleting the guest profile erases it and refuses older guest writes", async () => {
    const epoch = await epochOf("guest");
    await updateAcademyProgress("guest", epoch, mark());
    const exported = await exportGuestData();
    expect(JSON.stringify(exported.academyProgress)).toContain("topic_risk_mgmt");
    AppStorage.setUserId(A);
    await deleteGuestData();
    expect(await rawOf("guest")).toBeNull();
    AppStorage.setUserId(null);
    expect(await updateAcademyProgress("guest", epoch, mark("topic_biases"))).toEqual({ ok: false, reason: "erased" });
    expect((await exportGuestData()).academyProgress).toBeNull();
  });

  it("an erase that cannot get the lock in time fails visibly and erases nothing; repeating it later works", async () => {
    AppStorage.setUserId(A);
    await update(SA, mark());
    localStorage.setItem(`ayra:${A}:ayra_lang_note`, "x");
    const pause = locks.pauseNext(`ayra:space-fence:${SA}`, "shared");
    const slow = update(SA, mark("topic_biases"));
    await pause.granted;
    AppStorage.setUserId(B);
    await expect(deleteAccountDeviceData(A)).rejects.toThrow();
    expect(accountKeys(A)).toEqual([`ayra:${A}:ayra_lang_note`]); // nothing erased, nothing reported erased
    expect(await rawOf(SA)).not.toBeNull();
    pause.resume();
    await slow;
    await deleteAccountDeviceData(A);
    expect(await rawOf(SA)).toBeNull();
    expect(accountKeys(A)).toEqual([]);
  });
});

/** An erase of the space stopped after its commit point (the erasing tab was closed). */
const stopErase = (space: string) => expect(eraseFenced(space, async () => {
  throw new Error("tab closed");
})).rejects.toThrow("tab closed");

describe("an erase refused inside the lock changes nothing (the space became active while it waited)", () => {
  it("account: a write of A holds the lock, the erase of A waits, this tab signs into A, the lock is released → refused, nothing changed", async () => {
    AppStorage.setUserId(A);
    await update(SA, mark("topic_biases"));
    localStorage.setItem(`ayra:${A}:ayra_lang_note`, "x");
    const pause = locks.pauseNext(`ayra:space-fence:${SA}`, "shared");
    const write = update(SA, mark("topic_drawdown")); // another tab of A, held inside the shared lock
    await pause.granted;
    AppStorage.setUserId(B); // signed out of A: the erase of A may start
    const erase = deleteAccountDeviceData(A).then(() => "erased", (e) => String(e));
    await new Promise((r) => setTimeout(r, 20));
    AppStorage.setUserId(A); // while it waits for the lock, this tab signs into A again
    pause.resume();
    expect((await write).ok).toBe(true);
    expect(await erase).toContain("requires signing out");
    // no destructive commit: progress, epoch, erase state and every other key of A are as they were
    expect(await readFenced(SA, [])).toMatchObject({ epoch: 0, erase: "done" });
    expect(await studied(SA)).toEqual(["topic_biases", "topic_drawdown"]);
    expect(accountKeys(A)).toContain(`ayra:${A}:ayra_lang_note`);
    // no write or erase left holding anything: only this tab's presence in A, its active space (D7)
    expect(locks.held()).toEqual([{ name: `ayra:space-fence:${SA}`, mode: "shared" }]);
    // A goes on saving normally
    expect((await update(SA, mark("topic_risk_mgmt"))).ok).toBe(true);
  });

  it("guest: a guest write holds the lock, deleting the guest waits, this tab switches to the guest, the lock is released → refused, nothing changed", async () => {
    await update("guest", mark("topic_biases"));
    AppStorage.setItem("ayra_lang_note", "x", null);
    const pause = locks.pauseNext("ayra:space-fence:guest", "shared");
    const write = update("guest", mark("topic_drawdown"));
    await pause.granted;
    AppStorage.setUserId(A); // an account is active: deleting the guest may start
    const erase = deleteGuestData().then(() => "erased", (e) => String(e));
    await new Promise((r) => setTimeout(r, 20));
    AppStorage.setUserId(null); // while it waits, this tab switches to the guest
    pause.resume();
    expect((await write).ok).toBe(true);
    expect(await erase).toContain("requires an account");
    expect(await readFenced("guest", [])).toMatchObject({ epoch: 0, erase: "done" });
    expect(await studied("guest")).toEqual(["topic_biases", "topic_drawdown"]);
    expect(AppStorage.getItem("ayra_lang_note", null)).toBe("x");
    expect((await update("guest", mark("topic_risk_mgmt"))).ok).toBe(true);
  });
});

describe("an erase that did not finish (owner decision: no Academy write until it is repeated)", () => {
  it("started → tab closed → new write refused (not «saved») → repeated guest delete → done → writes again", async () => {
    await update("guest", mark("topic_biases"));
    await stopErase("guest");
    const snapshot = await loadAcademyProgress("guest");
    expect(snapshot).toMatchObject({ support: "erasing", epoch: 1 });
    expect(snapshot.reading.progress.topics).toEqual({});
    expect(await update("guest", mark("topic_drawdown"))).toEqual({ ok: false, reason: "unfinished" });
    expect(await rawOf("guest")).toBeNull();
    expect(locks.held()).toEqual([]);
    AppStorage.setUserId(A);
    await deleteGuestData(); // the repeat takes the free lock: no deadlock
    AppStorage.setUserId(null);
    expect(await readFenced("guest", [])).toMatchObject({ epoch: 2, erase: "done" });
    expect((await loadAcademyProgress("guest")).support).toBe("ok");
    expect((await update("guest", mark("topic_drawdown"))).ok).toBe(true);
  });

  it("account: an unfinished erase of A refuses A's writes until deleteAccountDeviceData is repeated", async () => {
    AppStorage.setUserId(A);
    await update(SA, mark());
    AppStorage.setUserId(B);
    await stopErase(SA);
    AppStorage.setUserId(A);
    expect(await update(SA, mark("topic_biases"))).toEqual({ ok: false, reason: "unfinished" });
    AppStorage.setUserId(B);
    await deleteAccountDeviceData(A);
    AppStorage.setUserId(A);
    expect((await update(SA, mark("topic_biases"))).ok).toBe(true);
  });
});

describe("finding an account's copy left after an erase that failed (deleted on the server)", () => {
  /** A deleted on the server, with no localStorage key left: only the browser databases can tell a copy is still here. */
  const deletedWithOnly = async (seed: () => Promise<unknown>) => {
    AppStorage.setUserId(A);
    await seed();
    AppStorage.setUserId(B);
    AppStorage.markAccountDeleted(A);
    for (const k of accountKeys(A)) localStorage.removeItem(k);
  };

  it("only Academy progress left: found; after the erase finished: not found", async () => {
    await deletedWithOnly(() => update(SA, mark()));
    expect(await deletedAccountsWithDeviceCopy()).toEqual([A]);
    await deleteAccountDeviceData(A);
    expect(await deletedAccountsWithDeviceCopy()).toEqual([]);
  });

  it("only Academy backups left: found", async () => {
    await deletedWithOnly(() => writeFenced(SA, [ACADEMY_BACKUPS], 0, () => ({ puts: { [ACADEMY_BACKUPS]: JSON.stringify([{ at: T, raw: "{" }]) }, value: null })));
    expect(await deletedAccountsWithDeviceCopy()).toEqual([A]);
  });

  it("an erase stopped after its commit point (nothing stored, state «started»): found until repeated", async () => {
    await deletedWithOnly(async () => undefined);
    await stopErase(SA);
    expect(await rawOf(SA)).toBeNull();
    expect(await deletedAccountsWithDeviceCopy()).toEqual([A]);
    await deleteAccountDeviceData(A);
    expect(await deletedAccountsWithDeviceCopy()).toEqual([]);
  });

  it("a fence database of a newer version this code cannot open: found, and the erase is not reported done", async () => {
    await deletedWithOnly(async () => undefined);
    await new Promise<void>((resolve, reject) => {
      const req = idb.open("ayra_space_fence", 2); // left by a newer app version
      req.onupgradeneeded = () => {
        req.result.createObjectStore("spaces");
        req.result.createObjectStore("records");
      };
      req.onsuccess = () => {
        req.result.close();
        resolve();
      };
      req.onerror = () => reject(req.error);
    });
    expect(await deletedAccountsWithDeviceCopy()).toEqual([A]);
    expect(await eraseAfterServerDeletion(A)).toBe(false);
    expect(await deletedAccountsWithDeviceCopy()).toEqual([A]); // still offered, never remembered as erased
  });
});

describe("the topic limit", () => {
  it("200 topics stored: a new topic is refused (full, not «saved»), the record is unchanged; existing topics still save", async () => {
    let p: AcademyProgress = { version: 1, topics: {} };
    for (let i = 0; i < MAX_TOPICS; i++) p = markStudied(p, `topic_t${i}`, "1.0", T);
    expect((await update("guest", () => p)).ok).toBe(true);
    const before = await rawOf("guest");
    expect(await update("guest", mark("topic_new"))).toEqual({ ok: false, reason: "full" });
    expect(await rawOf("guest")).toBe(before);
    expect((await loadAcademyProgress("guest")).reading).toMatchObject({ status: "ok", dropped: 0 });
    expect((await update("guest", (q) => markStudied(q, "topic_t5", "1.1", T))).ok).toBe(true);
    expect(Object.keys((await loadAcademyProgress("guest")).reading.progress.topics)).toHaveLength(MAX_TOPICS);
  });
});

describe("no false progress when something fails", () => {
  it("a storage failure inside the write (quota) is refused and the stored record stays as it was", async () => {
    await update("guest", mark("topic_biases"));
    const before = await rawOf("guest");
    const put = vi.spyOn(FakeObjectStore.prototype, "put").mockImplementation(() => {
      throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
    });
    expect(await update("guest", mark("topic_drawdown"))).toEqual({ ok: false, reason: "unavailable" });
    put.mockRestore();
    expect(await rawOf("guest")).toBe(before);
    expect(await studied("guest")).toEqual(["topic_biases"]);
  });

  it("a browser without Web Locks or without IndexedDB: nothing is saved, and it says so", async () => {
    setFenceDepsForTests({ idb: new IDBFactory(), locks: null });
    resetAcademyProgressForTests();
    expect((await loadAcademyProgress("guest")).support).toBe("unsupported");
    expect(await updateAcademyProgress("guest", 0, mark())).toEqual({ ok: false, reason: "unsupported" });
    setFenceDepsForTests({ idb: null, locks });
    resetAcademyProgressForTests();
    expect(await loadAcademyProgress("guest")).toMatchObject({ support: "unsupported", available: false });
    expect(await updateAcademyProgress("guest", 0, mark())).toEqual({ ok: false, reason: "unsupported" });
  });

  it("a database that cannot be read is shown as unreadable and nothing is written", async () => {
    setFenceDepsForTests({ idb: { open: () => { throw new Error("SecurityError"); } } as unknown as IDBFactory, locks });
    resetAcademyProgressForTests();
    expect(await loadAcademyProgress("guest")).toMatchObject({ support: "unreadable", available: false });
    expect(await updateAcademyProgress("guest", 0, mark())).toEqual({ ok: false, reason: "unavailable" });
  });

  it("a change that cannot fit even after dropping every old result is refused, and the stored record stays", async () => {
    await update("guest", mark("topic_biases"));
    const before = await rawOf("guest");
    const ids = Array.from({ length: 50 }, (_, i) => `pr-risk-mgmt-${String(i).padStart(2, "0")}`);
    const answers = Object.fromEntries(ids.map((id) => [id, { kind: "numeric" as const, text: "9".repeat(500) }]));
    const tooMuch = (p: AcademyProgress) => {
      let next = p;
      for (let i = 0; i < 12; i++) next = putDraft(next, `topic_big${i}`, { id: `attempt-big-${i}`, setVersion: "1.0", round: "all", ids, index: 0, answers, checked: [], updatedAt: T }, null);
      return next;
    };
    expect(await update("guest", tooMuch)).toEqual({ ok: false, reason: "full" });
    expect(await rawOf("guest")).toBe(before);
  });
});

describe("safe recovery", () => {
  it("an unreadable record is shown empty and set aside in the same transaction as the first new write", async () => {
    await putRaw("guest", "{broken");
    expect((await loadAcademyProgress("guest")).reading.status).toBe("corrupt");
    expect((await update("guest", mark())).ok).toBe(true);
    expect(JSON.parse((await rawOf("guest", ACADEMY_BACKUPS))!)).toEqual([{ at: expect.any(String), raw: "{broken" }]);
    expect(await studied("guest")).toEqual(["topic_risk_mgmt"]);
  });

  it("a partly damaged record: the reading says so, the original text is backed up before the damaged part is dropped", async () => {
    const raw = JSON.stringify({ version: 1, topics: { topic_biases: { studied: { at: T, materialVersion: "1.0" }, results: [] }, topic_x: { results: [{ id: 1 }] } } });
    await putRaw("guest", raw);
    expect((await loadAcademyProgress("guest")).reading).toMatchObject({ status: "ok", dropped: 1 });
    expect((await update("guest", mark())).ok).toBe(true);
    expect(JSON.parse((await rawOf("guest", ACADEMY_BACKUPS))!).map((b: { raw: string }) => b.raw)).toEqual([raw]);
    expect((await loadAcademyProgress("guest")).backups).toBe(1);
    expect(await studied("guest")).toEqual(["topic_biases", "topic_risk_mgmt"]);
  });

  it("backups are bounded: at most two, the oldest dropped first", async () => {
    for (const n of [1, 2, 3]) {
      await putRaw("guest", `{broken ${n}`);
      expect((await update("guest", mark())).ok).toBe(true);
    }
    expect(JSON.parse((await rawOf("guest", ACADEMY_BACKUPS))!).map((b: { raw: string }) => b.raw)).toEqual(["{broken 2", "{broken 3"]);
    expect(MAX_BACKUPS).toBe(2);
  });

  it("a damaged text too long to back up is not overwritten: the write is refused", async () => {
    const huge = "{" + "x".repeat(300 * 1024);
    await putRaw("guest", huge);
    expect(await update("guest", mark())).toEqual({ ok: false, reason: "full" });
    expect(await rawOf("guest")).toBe(huge);
  });

  it("a record of a newer app version is never overwritten, whatever its shape", async () => {
    for (const newer of [{ version: 2, records: {} }, { version: 2, topics: { topic_risk_mgmt: { mastery: "verified" } } }, { version: 5 }]) {
      const raw = JSON.stringify(newer);
      await putRaw("guest", raw);
      expect(await update("guest", mark()), raw).toEqual({ ok: false, reason: "future" });
      expect(await rawOf("guest")).toBe(raw);
      expect(await rawOf("guest", ACADEMY_BACKUPS)).toBeNull();
    }
  });
});

describe("several tabs", () => {
  it("both tabs read before either writes, then both write: both marks are kept", async () => {
    const tab1 = await loadAcademyProgress("guest");
    const tab2 = await loadAcademyProgress("guest");
    const [w1, w2] = await Promise.all([
      updateAcademyProgress("guest", tab1.epoch, mark("topic_biases")),
      updateAcademyProgress("guest", tab2.epoch, mark("topic_drawdown")),
    ]);
    expect(w1.ok && w2.ok).toBe(true);
    expect(await studied("guest")).toEqual(["topic_biases", "topic_drawdown"]);
  });

  it("the same practice in two tabs: both restored revision 1; the first save wins, the second is an explicit conflict", async () => {
    await update("guest", (p) => putDraft(p, "topic_risk_mgmt", unsaved(), null));
    const epoch = await epochOf("guest");
    const ref = { id: "attempt-0002", rev: 1 };
    const moved = unsaved({ index: 2, answers: { [IDS[0]]: { kind: "numeric", text: "0,34" }, [IDS[1]]: { kind: "numeric", text: "1,17" } }, verdicts: { [IDS[0]]: { correct: true }, [IDS[1]]: { correct: true } } });
    const [first, second] = await Promise.all([
      updateAcademyProgress("guest", epoch, (p) => putDraft(p, "topic_risk_mgmt", moved, ref)),
      updateAcademyProgress("guest", epoch, (p) => putDraft(p, "topic_risk_mgmt", unsaved({ index: 0, verdicts: {} }), ref)),
    ]);
    expect(first.ok).toBe(true);
    expect(second).toEqual({ ok: false, reason: "conflict" });
    expect((await loadAcademyProgress("guest")).reading.progress.topics.topic_risk_mgmt.draft).toMatchObject({ rev: 2, index: 2 });
  });

  it("a round finished in two tabs is recorded once; the second gets a conflict, not «saved»", async () => {
    const texts = ["0,34", "1,17", "40", "14,5"];
    const all: Record<string, Answer> = Object.fromEntries(IDS.map((id, i) => [id, i < 4 ? { kind: "numeric", text: texts[i] } : { kind: "choice", ids: i === 4 ? ["b"] : ["a", "b"] }]));
    const verdicts = Object.fromEntries(IDS.map((id) => [id, { correct: true }]));
    await update("guest", (p) => putDraft(p, "topic_risk_mgmt", unsaved({ index: 5, answers: all, verdicts }), null));
    const epoch = await epochOf("guest");
    const finish = () => updateAcademyProgress("guest", epoch, (p) => finishAttempt(p, RISK, { id: "attempt-0002", rev: 1 }, T));
    const [one, two] = await Promise.all([finish(), finish()]);
    expect([one.ok, two.ok].sort()).toEqual([false, true]);
    expect(one.ok ? two : one).toEqual({ ok: false, reason: "conflict" });
    const results = (await loadAcademyProgress("guest")).reading.progress.topics.topic_risk_mgmt.results;
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ total: 6, correct: 6 });
  });

  it("listeners hear this tab's writes and space switches, and nothing after unsubscribing", async () => {
    const changed = vi.fn();
    const stop = subscribeAcademyProgress(changed);
    await update("guest", mark());
    const afterWrite = changed.mock.calls.length;
    expect(afterWrite).toBeGreaterThan(0);
    spaceTabChannel.notifyLocal("guest", SA);
    expect(changed.mock.calls.length).toBeGreaterThan(afterWrite);
    stop();
    const before = changed.mock.calls.length;
    await update("guest", mark("topic_biases"));
    expect(changed.mock.calls.length).toBe(before);
  });
});

describe("IndexedDB cannot be checked: unknown, never empty — every erase refused before any change (final audit P0, owner decision 2026-12-05)", () => {
  /** The IndexedDB API goes away (blocked, disabled) while the database and its data stay. */
  const ways: [string, () => void][] = [
    ["the fence is given no IndexedDB", () => setFenceDepsForTests({ idb: null, locks, lockTimeoutMs: 300 })],
    ["the browser global is gone", () => {
      vi.stubGlobal("indexedDB", undefined);
      setFenceDepsForTests({ locks, lockTimeoutMs: 300 }); // the fence then looks at the browser's (missing) API itself
    }],
  ];
  const off = ways[0][1];
  const back = () => {
    vi.unstubAllGlobals();
    setFenceDepsForTests({ idb, locks, lockTimeoutMs: 300 });
  };
  /** The old device registry of round 4 (removed); whatever it holds must change nothing. */
  const OLD_REGISTRY = "ayra_space_fence_spaces";
  type Draft = Parameters<typeof planDrafts.put>[0];
  const draft = (id: string, scope: string) => ({ id, scope, updatedAt: T } as unknown as Draft);

  for (const [how, turnOff] of ways) {
    it(`eraseAfterServerDeletion(A) while IndexedDB is off (${how}): false, nothing of A removed, the copy stays offered; back on: the repeat erases it`, async () => {
      AppStorage.setUserId(A);
      await update(SA, mark());
      localStorage.setItem(`ayra:${A}:ayra_lang_note`, "x");
      AppStorage.setUserId(null); // the guest is active
      AppStorage.markAccountDeleted(A);
      turnOff();
      expect(await eraseAfterServerDeletion(A)).toBe(false);
      expect(accountKeys(A)).toContain(`ayra:${A}:ayra_lang_note`); // refused before anything was erased
      expect(await deletedAccountsWithDeviceCopy()).toEqual([A]);
      for (const k of accountKeys(A)) localStorage.removeItem(k); // even with no key left, the copy is still offered
      expect(await deletedAccountsWithDeviceCopy()).toEqual([A]);
      back();
      expect(await readFenced(SA, [])).toMatchObject({ epoch: 0, erase: "done" });
      expect(await studied(SA)).toEqual(["topic_risk_mgmt"]);
      expect(await deletedAccountsWithDeviceCopy()).toEqual([A]);
      expect(await eraseAfterServerDeletion(A)).toBe(true);
      expect(await rawOf(SA)).toBeNull();
      expect(await deletedAccountsWithDeviceCopy()).toEqual([]);
    });
  }

  for (const [what, value] of [["absent", null], ["empty []", "[]"], ["damaged", "{broken"], ["listing only the guest", '["guest"]']] as const) {
    it(`the audit's sequence with the old registry ${what}: data of A, IndexedDB off → false, no key cleared, A stays offered; back on: still there`, async () => {
      AppStorage.setUserId(A);
      await update(SA, mark());
      localStorage.setItem(`ayra:${A}:ayra_lang_note`, "x");
      AppStorage.setUserId(null);
      if (value === null) localStorage.removeItem(OLD_REGISTRY);
      else localStorage.setItem(OLD_REGISTRY, value);
      AppStorage.markAccountDeleted(A); // the server's confirmation, written before the erase (the deletion contract)
      off();
      expect(await eraseAfterServerDeletion(A)).toBe(false); // refused: no fallback clear either
      expect(accountKeys(A)).toContain(`ayra:${A}:ayra_lang_note`);
      expect(await deletedAccountsWithDeviceCopy()).toEqual([A]);
      back();
      expect(await studied(SA)).toEqual(["topic_risk_mgmt"]);
      expect(await deletedAccountsWithDeviceCopy()).toEqual([A]);
    });
  }

  it("only Academy backups stored, IndexedDB off: refused and offered; back on: erased", async () => {
    AppStorage.setUserId(A);
    await writeFenced(SA, [ACADEMY_BACKUPS], 0, () => ({ puts: { [ACADEMY_BACKUPS]: JSON.stringify([{ at: T, raw: "{" }]) }, value: null }));
    AppStorage.setUserId(null);
    AppStorage.markAccountDeleted(A);
    off();
    expect(await eraseAfterServerDeletion(A)).toBe(false);
    expect(await deletedAccountsWithDeviceCopy()).toEqual([A]);
    back();
    expect(await rawOf(SA, ACADEMY_BACKUPS)).not.toBeNull();
    expect(await eraseAfterServerDeletion(A)).toBe(true);
    expect(await rawOf(SA, ACADEMY_BACKUPS)).toBeNull();
  });

  it("only an unfinished erase («started»), IndexedDB off: refused, still «started»; back on: the repeat reaches «done»", async () => {
    AppStorage.setUserId(A);
    await update(SA, mark());
    AppStorage.setUserId(B);
    await stopErase(SA);
    off();
    await expect(deleteAccountDeviceData(A)).rejects.toMatchObject({ reason: "unavailable" });
    back();
    expect(await readFenced(SA, [])).toMatchObject({ epoch: 1, erase: "started" });
    await deleteAccountDeviceData(A);
    expect(await readFenced(SA, [])).toMatchObject({ epoch: 2, erase: "done" });
  });

  it("a refused erase removes nothing of any other part: game and Journal keys, Plan drafts, the other space, Academy", async () => {
    await update("guest", mark("topic_biases"));
    AppStorage.setItem("ayra_demo_v1", JSON.stringify({ name: "g" }), null);
    AppStorage.setItem("ayra_journal_v1", JSON.stringify({ trades: [{ id: "t1" }] }), null);
    AppStorage.setUserId(A);
    await update(SA, mark());
    localStorage.setItem(`ayra:${A}:ayra_journal_v1`, JSON.stringify({ trades: [{ id: "a1" }] }));
    await planDrafts.put(draft("draft-guest", "guest"));
    await planDrafts.put(draft("draft-a", SA));
    off();
    await expect(deleteGuestData()).rejects.toMatchObject({ reason: "unavailable" });
    AppStorage.setUserId(B);
    await expect(deleteAccountDeviceData(A)).rejects.toMatchObject({ reason: "unavailable" });
    back();
    expect(AppStorage.getItem("ayra_demo_v1", null)).toBe(JSON.stringify({ name: "g" }));
    expect(AppStorage.getItem("ayra_journal_v1", null)).toBe(JSON.stringify({ trades: [{ id: "t1" }] }));
    expect(localStorage.getItem(`ayra:${A}:ayra_journal_v1`)).toBe(JSON.stringify({ trades: [{ id: "a1" }] }));
    expect((await planDrafts.list("guest")).map((d) => d.id)).toEqual(["draft-guest"]);
    expect((await planDrafts.list(SA)).map((d) => d.id)).toEqual(["draft-a"]);
    expect(await studied("guest")).toEqual(["topic_biases"]);
    expect(await studied(SA)).toEqual(["topic_risk_mgmt"]);
    expect(await readFenced("guest", [])).toMatchObject({ epoch: 0, erase: "done" });
    expect(await readFenced(SA, [])).toMatchObject({ epoch: 0, erase: "done" });
    // the repeat with IndexedDB back finishes both
    AppStorage.setUserId(B);
    await deleteGuestData();
    await deleteAccountDeviceData(A);
    expect(await rawOf("guest")).toBeNull();
    expect(await rawOf(SA)).toBeNull();
    expect(await planDrafts.list("guest")).toEqual([]);
    expect(await planDrafts.list(SA)).toEqual([]);
  });

  it("the guest and A erased at the same time while IndexedDB is off: both refused, both kept; back on: both erased", async () => {
    await update("guest", mark("topic_biases"));
    AppStorage.setUserId(A);
    await update(SA, mark());
    AppStorage.setUserId(B);
    off();
    const results = await Promise.allSettled([deleteGuestData(), deleteAccountDeviceData(A), eraseAfterServerDeletion(A)]);
    expect(results.map((r) => (r.status === "fulfilled" ? r.value : (r.reason as { reason?: string }).reason))).toEqual(["unavailable", "unavailable", false]);
    back();
    expect(await studied("guest")).toEqual(["topic_biases"]);
    expect(await studied(SA)).toEqual(["topic_risk_mgmt"]);
    await Promise.all([deleteGuestData(), deleteAccountDeviceData(A)]);
    expect(await rawOf("guest")).toBeNull();
    expect(await rawOf(SA)).toBeNull();
  });

  it("a browser that never had IndexedDB: nothing saved (unsupported), deletes refused (unknown), the account stays offered", async () => {
    setFenceDepsForTests({ idb: null, locks, lockTimeoutMs: 300 });
    expect(await update("guest", mark())).toEqual({ ok: false, reason: "unsupported" });
    expect(await loadAcademyProgress("guest")).toMatchObject({ support: "unsupported", available: false });
    AppStorage.setItem("ayra_lang_note", "g", null);
    AppStorage.setUserId(A);
    localStorage.setItem(`ayra:${A}:ayra_lang_note`, "x");
    await expect(deleteGuestData()).rejects.toMatchObject({ reason: "unavailable" });
    expect(AppStorage.getItem("ayra_lang_note", null)).toBe("g");
    AppStorage.setUserId(null);
    AppStorage.markAccountDeleted(A);
    expect(await eraseAfterServerDeletion(A)).toBe(false);
    expect(accountKeys(A)).toContain(`ayra:${A}:ayra_lang_note`);
    expect(await deletedAccountsWithDeviceCopy()).toEqual([A]);
  });
});

describe("the guest export while Academy cannot be checked (owner decision 2026-12-05: partial export, variant a)", () => {
  it("IndexedDB off: the rest is exported, academyProgress is { status: \"unavailable\" } (not null, {} or empty progress)", async () => {
    await update("guest", mark());
    AppStorage.setItem("ayra_journal_v1", JSON.stringify({ trades: [{ id: "t1" }] }), null);
    setFenceDepsForTests({ idb: null, locks, lockTimeoutMs: 300 });
    const file = await exportGuestData();
    expect(file.academyProgress).toEqual({ status: "unavailable" });
    expect(file.academyProgress).toBe(ACADEMY_EXPORT_UNAVAILABLE);
    expect(file.data.ayra_journal_v1).toEqual({ trades: [{ id: "t1" }] });
    // IndexedDB back: a full export again, with the progress
    setFenceDepsForTests({ idb, locks, lockTimeoutMs: 300 });
    expect(JSON.stringify((await exportGuestData()).academyProgress)).toContain("topic_risk_mgmt");
  });

  it("the database does not open (an error, not a missing API): also { status: \"unavailable\" }", async () => {
    setFenceDepsForTests({ idb: { open: () => { throw new Error("SecurityError"); } } as unknown as IDBFactory, locks, lockTimeoutMs: 300 });
    expect((await exportGuestData()).academyProgress).toEqual({ status: "unavailable" });
  });

  it("nothing stored and the database read: academyProgress is null (the only case that means «none»)", async () => {
    expect((await exportGuestData()).academyProgress).toBeNull();
  });

  it("restoring from a partial file never erases progress: no import reads academyProgress, the AYRA JSON import ignores the file", async () => {
    await update("guest", mark());
    const before = await rawOf("guest");
    setFenceDepsForTests({ idb: null, locks, lockTimeoutMs: 300 });
    const file = JSON.parse(JSON.stringify(await exportGuestData()));
    setFenceDepsForTests({ idb, locks, lockTimeoutMs: 300 });
    expect(ayraTradesFrom(file)).toBeNull(); // the guest export is not an AYRA JSON trades file
    expect(await rawOf("guest")).toBe(before);
  });
});

describe("a save that waited for the lock while the tab changed owner (final audit P1)", () => {
  /**
   * An erase of another tab takes the space's lock exclusive and keeps it until released. While this tab is present in
   * the space (D7) the erase waits for it to leave, and every later shared request (this tab's save) queues behind it.
   */
  const holdExclusive = (space: string) => {
    let release: (() => void) | null = null;
    let early = false;
    void locks.request(`ayra:space-fence:${space}`, { mode: "exclusive" }, () => new Promise<void>((r) => (early ? r() : (release = r))));
    return () => (release ? release() : (early = true));
  };

  it("Guest → A: refused (space), the guest record and A stay as they were", async () => {
    await update("guest", mark("topic_biases"));
    const before = await rawOf("guest");
    const epoch = await epochOf("guest");
    const release = holdExclusive("guest");
    const write = updateAcademyProgress("guest", epoch, mark("topic_drawdown"));
    await new Promise((r) => setTimeout(r, 10));
    AppStorage.setUserId(A); // this tab signs in while the save waits
    release();
    expect(await write).toEqual({ ok: false, reason: "space" });
    expect(await rawOf("guest")).toBe(before);
    expect(await rawOf(SA)).toBeNull();
  });

  it("A → Guest: refused (space), the record of A and the guest stay as they were", async () => {
    AppStorage.setUserId(A);
    await update(SA, mark("topic_biases"));
    const before = await rawOf(SA);
    const epoch = await epochOf(SA);
    const release = holdExclusive(SA);
    const write = updateAcademyProgress(SA, epoch, mark("topic_drawdown"));
    await new Promise((r) => setTimeout(r, 10));
    AppStorage.setUserId(null); // this tab signs out while the save waits
    release();
    expect(await write).toEqual({ ok: false, reason: "space" });
    expect(await rawOf(SA)).toBe(before);
    expect(await rawOf("guest")).toBeNull();
  });

  it("A deleted on the server while the save waits: refused (deleted), nothing written", async () => {
    AppStorage.setUserId(A);
    const epoch = await epochOf(SA);
    // A is this tab's active space, so no erase can hold A's lock (D7): the save is held right after its lock is granted
    const pause = locks.pauseNext(`ayra:space-fence:${SA}`, "shared");
    const write = updateAcademyProgress(SA, epoch, mark());
    await pause.granted;
    AppStorage.markAccountDeleted(A);
    pause.resume();
    expect(await write).toEqual({ ok: false, reason: "deleted" });
    expect(await rawOf(SA)).toBeNull();
  });

  it("the switch lands after the lock is granted, before the commit: refused, nothing written", async () => {
    await update("guest", mark("topic_biases"));
    const before = await rawOf("guest");
    const epoch = await epochOf("guest");
    const pause = locks.pauseNext("ayra:space-fence:guest", "shared");
    const write = updateAcademyProgress("guest", epoch, mark("topic_drawdown"));
    await pause.granted; // the shared lock is granted; the save has not reached its transaction yet
    AppStorage.setUserId(A);
    pause.resume();
    expect(await write).toEqual({ ok: false, reason: "space" });
    expect(await rawOf("guest")).toBe(before);
  });
});

describe("an erase refused at the lock (busy) removes nothing anywhere (audit MAJOR, round 6)", () => {
  /** Another tab holds the space's lock shared (a running Academy write) until released. */
  const holdShared = (space: string) => {
    let release!: () => void;
    void locks.request(`ayra:space-fence:${space}`, { mode: "shared" }, () => new Promise<void>((r) => (release = r)));
    return () => release();
  };
  const journal = (id: string) => localStorage.getItem(`ayra:${id}:ayra_journal_v1`);
  /** A with Academy progress in the database and a Journal in localStorage; this tab is signed out of A (B active). */
  const seedA = async () => {
    AppStorage.setUserId(A);
    await update(SA, mark());
    localStorage.setItem(`ayra:${A}:ayra_journal_v1`, JSON.stringify({ trades: [{ id: "a1" }] }));
    AppStorage.setUserId(B);
  };
  const intact = async () => {
    expect(journal(A)).toBe(JSON.stringify({ trades: [{ id: "a1" }] }));
    expect(await studied(SA)).toEqual(["topic_risk_mgmt"]);
    expect(await readFenced(SA, [])).toMatchObject({ epoch: 0, erase: "done" });
  };

  it("the audit's sequence (confirmed first, as the contract orders): timeout → false, Academy and Journal both kept; after release the repeat erases both", async () => {
    await seedA();
    expect(confirmationKept(await confirmServerDeletion(A))).toBe(true);
    const release = holdShared(SA);
    expect(await eraseAfterServerDeletion(A)).toBe(false);
    await intact(); // nothing removed: no clean-up outside the erase
    expect(AppStorage.isAccountDeleted(A)).toBe(true); // confirmed, so the notice offers it
    expect(await deletedAccountsWithDeviceCopy()).toEqual([A]);
    release();
    expect(await eraseAfterServerDeletion(A)).toBe(true);
    expect(journal(A)).toBeNull();
    expect(accountKeys(A)).toEqual([]);
    expect(await rawOf(SA)).toBeNull();
    expect(await readFenced(SA, [])).toMatchObject({ epoch: 1, erase: "done", deleted: true });
    expect(await deletedAccountsWithDeviceCopy()).toEqual([]);
  });

  it("the confirmation key cannot be written (storage full) and the lock is busy: the database keeps the confirmation; false, nothing removed", async () => {
    await seedA();
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith("ayra_account_deleted:")) throw new DOMException("full", "QuotaExceededError");
      return setItem.call(this, key, value);
    };
    const release = holdShared(SA);
    try {
      expect(await confirmServerDeletion(A)).toEqual({ local: false, database: true });
      expect(await eraseAfterServerDeletion(A)).toBe(false);
    } finally {
      Storage.prototype.setItem = setItem;
      release();
    }
    await intact();
    expect(await confirmedDeletions()).toEqual([A]);
    expect(await deletedAccountsWithDeviceCopy()).toEqual([A]);
  });

  it("an erase failing for another reason (a database part, after its commit point): false, the Journal is not cleared outside the erase; the repeat finishes", async () => {
    await seedA();
    await confirmServerDeletion(A);
    const broken = vi.spyOn(planDrafts, "clear").mockRejectedValueOnce(new Error("disk"));
    expect(await eraseAfterServerDeletion(A)).toBe(false);
    broken.mockRestore();
    expect(journal(A)).toBe(JSON.stringify({ trades: [{ id: "a1" }] })); // keys go last inside the erase, never in a fallback
    expect(await readFenced(SA, [])).toMatchObject({ erase: "started" }); // unfinished, repeatable, offered
    expect(await deletedAccountsWithDeviceCopy()).toEqual([A]);
    expect(await eraseAfterServerDeletion(A)).toBe(true);
    expect(accountKeys(A)).toEqual([]);
    expect(await readFenced(SA, [])).toMatchObject({ erase: "done" });
  });

  it("the account is still the active space (refused before the commit point): false, nothing removed", async () => {
    await seedA();
    AppStorage.setUserId(A);
    expect(await eraseAfterServerDeletion(A)).toBe(false);
    AppStorage.setUserId(B);
    await intact();
  });
});

describe("the deletion contract: pending → confirmed (only ever added) → erase → completed (derived) (AC-4a, final architecture A + A2)", () => {
  const PENDING = (id: string) => `ayra_account_deletion:${id}`;
  const CONFIRMED = (id: string) => `ayra_account_deleted:${id}`;
  /** Refuses writes of the matched keys (storage full for them) until restored; everything else is written. */
  const fullFor = (match: (key: string) => boolean) => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (match(key)) throw new DOMException("full", "QuotaExceededError");
      return setItem.call(this, key, value);
    };
    return () => {
      Storage.prototype.setItem = setItem;
    };
  };
  const holdShared = (space: string) => {
    let release!: () => void;
    void locks.request(`ayra:space-fence:${space}`, { mode: "shared" }, () => new Promise<void>((r) => (release = r)));
    return () => release();
  };
  const holdExclusive = (space: string) => {
    let release!: () => void;
    void locks.request(`ayra:space-fence:${space}`, { mode: "exclusive" }, () => new Promise<void>((r) => (release = r)));
    return () => release();
  };
  const journal = (id: string) => localStorage.getItem(`ayra:${id}:ayra_journal_v1`);
  const seed = async (id: string, space: string) => {
    AppStorage.setUserId(id);
    await update(space, mark());
    localStorage.setItem(`ayra:${id}:ayra_journal_v1`, JSON.stringify({ trades: [{ id: `${id}-t` }] }));
  };
  /** A reload: nothing in memory, only what the stores keep. */
  const reload = () => resetAcademyProgressForTests();

  it("D3 — the route's replies by their contract: only an explicit refusal drops pending; 401 is asked about, 410 is deleted, the rest unknown", () => {
    expect(classifyDeletionResponse(200, { state: "deleted" })).toBe("deleted");
    expect(classifyDeletionResponse(410, { error: "account_deletion_no_user" })).toBe("deleted");
    expect(classifyDeletionResponse(401, { error: "not_signed_in" })).toBe("check_session");
    for (const status of [400, 403, 404, 405, 429]) expect(classifyDeletionResponse(status, { error: "x" })).toBe("refused");
    expect(classifyDeletionResponse(503, { error: "files_left", retry: true, state: "files_listed" })).toBe("in_progress");
    expect(classifyDeletionResponse(409, { error: "foreign_object", retry: true, state: "requested" })).toBe("in_progress");
    expect(classifyDeletionResponse(409, { error: "x" })).toBe("unknown");
    expect(classifyDeletionResponse(503, { error: "unavailable", retry: true })).toBe("unknown");
    expect(classifyDeletionResponse(200, {})).toBe("unknown"); // a 200 whose body could not be read
    expect(classifyDeletionResponse(200, { state: "files_listed" })).toBe("unknown");
    expect(classifyDeletionResponse(500, null)).toBe("unknown");
    expect(classifyDeletionResponse(502, "<html>")).toBe("unknown");
  });

  it("pending gives no right: not deleted, not offered as deleted, the living account still writes (localStorage and Academy)", async () => {
    await seed(A, SA);
    expect(AppStorage.reserveAccountDeletion(A)).toBe(true);
    expect(localStorage.getItem(PENDING(A))).toBe("pending");
    expect(AppStorage.isAccountDeleted(A)).toBe(false);
    expect(await confirmedDeletions()).toEqual([]);
    AppStorage.setItem("ayra_lang_note", "still", A);
    expect(localStorage.getItem(`ayra:${A}:ayra_lang_note`)).toBe("still");
    expect((await update(SA, mark("topic_biases"))).ok).toBe(true);
    // the active account's own pending is never «unknown» (its session answers at the next start)
    expect(await deletionsOnDevice()).toEqual({ deleted: [], unknown: [] });
    AppStorage.setUserId(B);
    expect(await deletionsOnDevice()).toEqual({ deleted: [], unknown: [A] }); // only the A2 choice, never «deleted»
  });

  it("storage full before the request: reserve is false, nothing of the user's data is touched", async () => {
    await seed(A, SA);
    const before = { ...localStorage };
    const restore = fullFor((k) => k.startsWith("ayra_account_deletion:"));
    try {
      expect(AppStorage.reserveAccountDeletion(A)).toBe(false);
    } finally {
      restore();
    }
    expect({ ...localStorage }).toEqual(before);
    expect(await studied(SA)).toEqual(["topic_risk_mgmt"]);
  });

  it("the confirmation is written to both stores; Academy writes are refused by the database mark itself in every tab (here: with the localStorage key lost)", async () => {
    await seed(A, SA);
    expect(await confirmServerDeletion(A)).toEqual({ local: true, database: true });
    expect(localStorage.getItem(CONFIRMED(A))).toBe("1");
    expect(await fenceDeletedSpaces()).toEqual([SA]);
    localStorage.removeItem(CONFIRMED(A)); // a tab that never saw the key (or the key lost on its own)
    reload();
    expect(await update(SA, mark("topic_biases"))).toEqual({ ok: false, reason: "deleted" });
    expect(await studied(SA)).toEqual(["topic_risk_mgmt"]);
  });

  it("D1 — monotonic: a stale tab's reserve and a competing refusal never take a confirmation back", async () => {
    await seed(A, SA);
    AppStorage.reserveAccountDeletion(A); // tab 1 and tab 2 both open the dialog
    await confirmServerDeletion(A); // tab 2: the server confirmed
    // tab 1 had not seen it: its reserve writes «pending» again, then its own request is answered with a refusal
    localStorage.setItem(PENDING(A), "pending");
    expect(AppStorage.reserveAccountDeletion(A)).toBe(true);
    AppStorage.cancelAccountDeletion(A);
    expect(localStorage.getItem(CONFIRMED(A))).toBe("1");
    expect(AppStorage.isAccountDeleted(A)).toBe(true);
    expect(await fenceDeletedSpaces()).toEqual([SA]);
    AppStorage.setUserId(B);
    expect(await deletionsOnDevice()).toEqual({ deleted: [A], unknown: [] });
  });

  it("two tabs at once: confirm and cancel of A, confirm of B, run concurrently — every confirmation kept, nothing lost", async () => {
    AppStorage.reserveAccountDeletion(A);
    AppStorage.reserveAccountDeletion(B);
    await Promise.all([confirmServerDeletion(A), Promise.resolve().then(() => AppStorage.cancelAccountDeletion(A)), confirmServerDeletion(B)]);
    expect(AppStorage.deletedAccounts().sort()).toEqual([A, B]);
    expect((await fenceDeletedSpaces()).sort()).toEqual([SA, SB]);
  });

  it("D2 — the shared list is never written; an older device's list is still read; the confirmation stays after the erase, so a copy brought back is offered again", async () => {
    await seed(A, SA);
    AppStorage.setUserId(null);
    await confirmServerDeletion(A);
    await confirmServerDeletion(B);
    expect(localStorage.getItem("ayra_deleted_accounts")).toBeNull();
    await deleteAccountDeviceData(A);
    expect(localStorage.getItem(CONFIRMED(A))).toBe("1"); // never removed: no «settled» step that another tab could undo
    expect((await readFenced(SA, [])).deleted).toBe(true);
    expect(await deletionsOnDevice()).toEqual({ deleted: [], unknown: [] });
    // an older device's list (Q4.7-Б1) counts as before
    const C = "33333333-3333-3333-3333-333333333333";
    localStorage.setItem("ayra_deleted_accounts", JSON.stringify([C]));
    localStorage.setItem(`ayra:${C}:ayra_journal_v1`, "{}");
    expect(AppStorage.isAccountDeleted(C)).toBe(true);
    expect((await deletionsOnDevice()).deleted).toEqual([C]);
    // a key of A written back by an old tab (D7, outside AC-4a) is visible and erasable again
    localStorage.setItem(`ayra:${A}:ayra_journal_v1`, "{}");
    expect((await deletionsOnDevice()).deleted.sort()).toEqual([A, C].sort());
  });

  it("an older build's «deleted» value in the pending key is read as a confirmation and never turned back into pending", () => {
    localStorage.setItem(PENDING(A), "deleted");
    expect(AppStorage.isAccountDeleted(A)).toBe(true);
    expect(AppStorage.reserveAccountDeletion(A)).toBe(true);
    AppStorage.cancelAccountDeletion(A);
    expect(localStorage.getItem(PENDING(A))).toBe("deleted");
    expect(AppStorage.pendingDeletions()).toEqual([]);
  });

  it("the audit's sequence (round 7): key refused + lock busy → false, both kept; after a reload A is offered from the database's confirmation; the erase removes all of A", async () => {
    await seed(A, SA);
    AppStorage.reserveAccountDeletion(A);
    AppStorage.setUserId(B);
    const restore = fullFor((k) => k.startsWith("ayra_account_deleted:"));
    const release = holdShared(SA);
    try {
      expect(await confirmServerDeletion(A)).toEqual({ local: false, database: true });
      expect(await eraseAfterServerDeletion(A)).toBe(false);
    } finally {
      restore();
    }
    expect(journal(A)).toContain(`${A}-t`);
    expect(await studied(SA)).toEqual(["topic_risk_mgmt"]);
    release();
    reload();
    expect(await deletionsOnDevice()).toEqual({ deleted: [A], unknown: [] });
    await deleteAccountDeviceData(A); // what the notice calls
    expect(accountKeys(A)).toEqual([]);
    expect(await rawOf(SA)).toBeNull();
    expect(await deletionsOnDevice()).toEqual({ deleted: [], unknown: [] });
  });

  it("neither store takes the confirmation (key refused, IndexedDB off): not kept, nothing removed; pending stays, so A is offered as unknown (A2) and the person's erase removes all of A", async () => {
    await seed(A, SA);
    AppStorage.reserveAccountDeletion(A);
    AppStorage.setUserId(B);
    const restore = fullFor((k) => k.startsWith("ayra_account_deleted:"));
    setFenceDepsForTests({ idb: null, locks, lockTimeoutMs: 300 });
    try {
      expect(confirmationKept(await confirmServerDeletion(A))).toBe(false);
      expect(await eraseAfterServerDeletion(A)).toBe(false); // the erase cannot check the database either: refused
    } finally {
      restore();
      setFenceDepsForTests({ idb, locks, lockTimeoutMs: 300 });
    }
    expect(AppStorage.isAccountDeleted(A)).toBe(false); // → the dialog says «not remembered» and points to the A2 erase
    expect(journal(A)).toContain(`${A}-t`);
    expect(await studied(SA)).toEqual(["topic_risk_mgmt"]);
    expect(localStorage.getItem(PENDING(A))).toBe("pending");
    reload();
    expect(await deletionsOnDevice()).toEqual({ deleted: [], unknown: [A] });
    await eraseUnconfirmedCopy(A);
    expect(accountKeys(A)).toEqual([]);
    expect(await rawOf(SA)).toBeNull();
    expect(localStorage.getItem(PENDING(A))).toBeNull();
    expect(AppStorage.isAccountDeleted(A)).toBe(false); // the person's erase is no confirmation of the server
    expect(await deletionsOnDevice()).toEqual({ deleted: [], unknown: [] });
  });

  it("A2 protects: the active account, a confirmed one, one without pending and every other space are refused or untouched", async () => {
    const C = "33333333-3333-3333-3333-333333333333";
    await seed(B, SB);
    await seed(A, SA);
    localStorage.setItem(`ayra:${C}:ayra_journal_v1`, "{}");
    AppStorage.reserveAccountDeletion(A);
    // A is the active space: no A2 choice, the erase refused, nothing removed
    expect((await deletionsOnDevice()).unknown).toEqual([]);
    await expect(eraseUnconfirmedCopy(A)).rejects.toThrow(/unknown/);
    expect(journal(A)).toContain(`${A}-t`);
    AppStorage.setUserId(null);
    await expect(eraseUnconfirmedCopy(C)).rejects.toThrow(/unknown/); // no pending: a living account's copy
    await confirmServerDeletion(B);
    AppStorage.reserveAccountDeletion(B);
    await expect(eraseUnconfirmedCopy(B)).rejects.toThrow(/unknown/); // confirmed: the ordinary erase, not A2
    await update("guest", mark("topic_biases"));
    await eraseUnconfirmedCopy(A);
    expect(accountKeys(A)).toEqual([]);
    expect(journal(B)).toContain(`${B}-t`);
    expect(localStorage.getItem(`ayra:${C}:ayra_journal_v1`)).toBe("{}");
    expect(await studied("guest")).toEqual(["topic_biases"]);
    expect(await studied(SB)).toEqual(["topic_risk_mgmt"]);
  });

  it("A2 refused at the lock (another tab writes A's Academy): nothing removed, pending kept, the choice stays offered", async () => {
    await seed(A, SA);
    AppStorage.reserveAccountDeletion(A);
    AppStorage.setUserId(B);
    const release = holdShared(SA);
    await expect(eraseUnconfirmedCopy(A)).rejects.toMatchObject({ reason: "busy" });
    release();
    expect(journal(A)).toContain(`${A}-t`);
    expect(await studied(SA)).toEqual(["topic_risk_mgmt"]);
    expect((await deletionsOnDevice()).unknown).toEqual([A]);
  });

  it("the database mark lands while a save waits for the lock: the save is refused inside its transaction (deleted), even with no localStorage mark", async () => {
    await seed(A, SA);
    const restore = fullFor((k) => k.startsWith("ayra_account_deleted:"));
    // A is this tab's active space (D7: no erase holds its lock meanwhile): the save is held right after its lock is granted
    const pause = locks.pauseNext(`ayra:space-fence:${SA}`, "shared");
    try {
      const epoch = await epochOf(SA);
      const saving = updateAcademyProgress(SA, epoch, mark("topic_biases"));
      await pause.granted;
      expect(await confirmServerDeletion(A)).toEqual({ local: false, database: true });
      pause.resume();
      expect(await saving).toEqual({ ok: false, reason: "deleted" });
    } finally {
      restore();
    }
    expect(await studied(SA)).toEqual(["topic_risk_mgmt"]);
  });

  it("the mark is never taken back: repeated marks, an erase and its repeat keep it; it is not data of the space", async () => {
    await seed(A, SA);
    AppStorage.setUserId(B);
    await markFenceDeleted(SA);
    await markFenceDeleted(SA);
    await stopErase(SA); // an erase stopped after its commit point
    expect(await readFenced(SA, [])).toMatchObject({ erase: "started", deleted: true });
    await deleteAccountDeviceData(A);
    expect(await readFenced(SA, [])).toMatchObject({ epoch: 2, erase: "done", deleted: true });
    expect(await fenceDeletedSpaces()).toEqual([SA]);
    expect(await deletedAccountsWithDeviceCopy([A])).toEqual([]); // the mark alone is no copy left
  });

  it("localStorage and IndexedDB lost separately: either store alone keeps A confirmed and its copy offered", async () => {
    await seed(A, SA);
    AppStorage.setUserId(null);
    await confirmServerDeletion(A);
    // localStorage cleared (site data partly removed): the database still says deleted; Academy still held → offered
    localStorage.clear();
    expect(await deletionsOnDevice()).toEqual({ deleted: [A], unknown: [] });
    await deleteAccountDeviceData(A);
    expect(await rawOf(SA)).toBeNull();
    // the other way: a fresh database (IndexedDB cleared), the key keeps the confirmation; the keys are offered
    await seed(B, SB);
    AppStorage.setUserId(null);
    await confirmServerDeletion(B);
    setFenceDepsForTests({ idb: new IDBFactory(), locks, lockTimeoutMs: 300 });
    expect(await fenceDeletedSpaces()).toEqual([]);
    expect((await deletionsOnDevice()).deleted).toEqual([B]);
  });

  it("records are device keys: not guest data, not exported, not cleared with an account's keys", async () => {
    AppStorage.reserveAccountDeletion(A);
    AppStorage.markAccountDeleted(B);
    AppStorage.setUserId(A);
    const exported = Object.keys((await exportGuestData()).data);
    expect(exported.some((k) => k.startsWith("ayra_account_deletion:") || k.startsWith("ayra_account_deleted:"))).toBe(false);
    AppStorage.setUserId(A);
    await deleteGuestData();
    AppStorage.setUserId(null);
    AppStorage.clear(A);
    AppStorage.clear(B);
    expect(localStorage.getItem(PENDING(A))).toBe("pending");
    expect(localStorage.getItem(CONFIRMED(B))).toBe("1");
  });

  describe("a copy written back after a completed erase (a stale tab) is found again: no «already erased» cache stands for the databases", () => {
    /** Writes one record straight into a database store, as a tab that never saw the confirmation would. */
    const putRaw = (dbName: string, version: number | undefined, store: string, value: unknown, key?: IDBValidKey, create?: (db: IDBDatabase) => void) =>
      new Promise<void>((resolve, reject) => {
        const r = version ? indexedDB.open(dbName, version) : indexedDB.open(dbName);
        r.onupgradeneeded = () => create?.(r.result);
        r.onsuccess = () => {
          const tx = r.result.transaction(store, "readwrite");
          if (key === undefined) tx.objectStore(store).put(value);
          else tx.objectStore(store).put(value, key);
          tx.oncomplete = () => { r.result.close(); resolve(); };
          tx.onerror = () => { r.result.close(); reject(tx.error); };
        };
        r.onerror = () => reject(r.error);
      });
    /** Whether a store holds a record matching (an absent database or store holds none). */
    const holdsRaw = (dbName: string, store: string, match: (key: IDBValidKey, value: unknown) => boolean) =>
      new Promise<boolean>((resolve) => {
        const r = indexedDB.open(dbName);
        r.onupgradeneeded = () => r.transaction?.abort();
        r.onerror = () => resolve(false);
        r.onsuccess = () => {
          const db = r.result;
          if (!db.objectStoreNames.contains(store)) { db.close(); resolve(false); return; }
          let found = false;
          const c = db.transaction(store).objectStore(store).openCursor();
          c.onsuccess = () => {
            const row = c.result;
            if (!row) { db.close(); resolve(found); return; }
            if (match(row.key, row.value)) found = true;
            row.continue();
          };
        };
      });
    const focusDb = async () => (await openFocusDatabase(FOCUS_DATABASE)).close();
    const parts: [string, () => Promise<void>, () => Promise<boolean>][] = [
      ["Plan drafts", () => putRaw("ayra-plan-drafts", 1, "drafts", { id: "stale-draft", scope: SA }, undefined, (db) => db.createObjectStore("drafts", { keyPath: "id" })),
        () => holdsRaw("ayra-plan-drafts", "drafts", (_k, v) => (v as { scope?: string }).scope === SA)],
      ["Market Focus entries", async () => { await focusDb(); await putRaw(FOCUS_DATABASE, undefined, "entries", { spaceId: SA, instrumentId: "EURUSD" }); },
        () => holdsRaw(FOCUS_DATABASE, "entries", (k) => Array.isArray(k) && k[0] === SA)],
      ["Market Focus preferences", async () => { await focusDb(); await putRaw(FOCUS_DATABASE, undefined, "preferences", { spaceId: SA }); },
        () => holdsRaw(FOCUS_DATABASE, "preferences", (k) => k === SA)],
      ["attachments", () => putRaw(AppStorage.getAttachmentDbName(A), 1, "attachments", { bytes: [1] }, "stale-shot", (db) => db.createObjectStore("attachments")),
        () => holdsRaw(AppStorage.getAttachmentDbName(A), "attachments", () => true)],
    ];

    for (const [what, writeBack, held] of parts) {
      it(`${what}: confirmed, erased, written back by a stale tab → offered again; the repeated erase leaves nothing`, async () => {
        await seed(A, SA);
        AppStorage.setUserId(B);
        await confirmServerDeletion(A);
        await deleteAccountDeviceData(A);
        expect(await deletionsOnDevice()).toEqual({ deleted: [], unknown: [] });
        await writeBack();
        expect(await held()).toBe(true);
        reload();
        expect(await deletionsOnDevice()).toEqual({ deleted: [A], unknown: [] });
        await deleteAccountDeviceData(A); // what the notice's «Erase the copy» calls
        expect(await held()).toBe(false);
        expect(await deletionsOnDevice()).toEqual({ deleted: [], unknown: [] });
        expect(AppStorage.isAccountDeleted(A)).toBe(true); // the confirmation stays
      });
    }

    it("Academy: a stale tab cannot write A back — refused with the old epoch (erased) and with the current one (deleted); nothing to offer", async () => {
      await seed(A, SA);
      const staleEpoch = await epochOf(SA); // the epoch a stale tab of A still holds
      AppStorage.setUserId(B);
      await confirmServerDeletion(A);
      await deleteAccountDeviceData(A);
      const write = (epoch: number) => writeFenced(SA, [ACADEMY_RECORD], epoch, () => ({ puts: { [ACADEMY_RECORD]: "{}" }, value: null }));
      await expect(write(staleEpoch)).rejects.toMatchObject({ reason: "erased" });
      await expect(write((await readFenced(SA, [])).epoch)).rejects.toMatchObject({ reason: "deleted" });
      expect(await rawOf(SA)).toBeNull();
      expect(await fenceHolds(SA)).toBe(false);
      expect(await deletionsOnDevice()).toEqual({ deleted: [], unknown: [] });
    });

    it("checks are read-only: fenceHolds creates no database; a database that cannot be opened is never taken for «nothing left»", async () => {
      const fresh = new IDBFactory();
      setFenceDepsForTests({ idb: fresh, locks, lockTimeoutMs: 300 });
      expect(await fenceHolds(SA)).toBe(false);
      expect(await fresh.databases()).toEqual([]);
      const broken = { open: () => { throw new DOMException("blocked", "SecurityError"); } } as unknown as IDBFactory;
      setFenceDepsForTests({ idb: broken, locks, lockTimeoutMs: 300 });
      await expect(fenceHolds(SA)).rejects.toMatchObject({ reason: "unavailable" });
      AppStorage.markAccountDeleted(A);
      expect((await deletionsOnDevice()).deleted).toEqual([A]); // unknown database: still offered
    });
  });

  it("unknownDeletions: a pending account confirmed in the database only is never «unknown»", async () => {
    AppStorage.reserveAccountDeletion(A);
    await markFenceDeleted(SA);
    expect(await unknownDeletions()).toEqual([]);
  });
});
