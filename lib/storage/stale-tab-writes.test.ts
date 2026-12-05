import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppStorage } from "./index";
import { deleteAccountDeviceData } from "./account-erase";
import { deleteGuestData } from "./profile-transfer";
import { eraseFenced, heldSpaceForTests, markFenceDeleted, readFenced, setFenceDepsForTests } from "./space-fence";
import { fakeLocks, type FakeLocks } from "./fake-locks.test-helper";
import { planDrafts } from "./plan-drafts";
import { LocalStorageJournalRepository } from "@/lib/journal/repository";
import type { PlanDraft } from "@/lib/journal/plan-persistence";

// D7 — a tab that still has an account open (a stale tab) must not bring back what an erase of that account removed:
// the erase waits until every tab has left the account, and a tab that left knows the account was deleted even when the
// localStorage confirmation never reached it. Fake Web Locks with the browser's rules and fake-indexeddb, deterministic.
const A = "11111111-1111-1111-1111-111111111111";
const B = "22222222-2222-2222-2222-222222222222";
const SA = `account:${A}`;
const SB = `account:${B}`;
const LOCK = (space: string) => `ayra:space-fence:${space}`;
let locks: FakeLocks;

const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const accountKeys = (id: string) => Object.keys(localStorage).filter((k) => k.startsWith(`ayra:${id}:`));
/** Another tab of this browser that has the space as its active one: it holds the space's lock shared until it leaves. */
const otherTabIn = (space: string) => {
  let leave!: () => void;
  void locks.request(LOCK(space), { mode: "shared" }, () => new Promise<void>((r) => (leave = r)));
  return () => leave();
};
const draft = (id: string, scope: string) => ({ id, scope, kind: "day", key: "2026-12-05", base: null, value: {} } as unknown as PlanDraft);

beforeEach(() => {
  localStorage.clear();
  locks = fakeLocks();
  setFenceDepsForTests({ idb: new IDBFactory(), locks, lockTimeoutMs: 300 });
  AppStorage.setUserId(null);
});
afterEach(() => {
  AppStorage.setUserId(null);
  setFenceDepsForTests(null);
});

describe("D7: a tab is present in its active space", () => {
  it("holds the space's lock shared while it is active, and lets it go when it leaves (A → B → guest)", async () => {
    AppStorage.setUserId(A);
    await tick();
    expect(heldSpaceForTests()).toBe(SA);
    expect(locks.held()).toContainEqual({ name: LOCK(SA), mode: "shared" });
    AppStorage.setUserId(B);
    await tick(20);
    expect(locks.held().map((h) => h.name)).toEqual([LOCK(SB)]);
    AppStorage.setUserId(null);
    await tick(20);
    expect(locks.held().map((h) => h.name)).toEqual([LOCK("guest")]);
  });

  it("an erase of A waits while another tab still shows A: refused at its limit (busy), nothing removed; once that tab left, it erases all", async () => {
    AppStorage.setUserId(A);
    localStorage.setItem(`ayra:${A}:ayra_journal_v1`, JSON.stringify({ trades: [{ id: "a1" }] }));
    AppStorage.setUserId(B); // this tab signed out of A
    const leave = otherTabIn(SA); // a second tab has not processed the sign-out yet
    await expect(deleteAccountDeviceData(A)).rejects.toMatchObject({ reason: "busy" });
    expect(accountKeys(A)).toEqual([`ayra:${A}:ayra_journal_v1`]);
    expect(await readFenced(SA, [])).toMatchObject({ epoch: 0, erase: "done" });
    leave(); // that tab signs out of A
    await deleteAccountDeviceData(A);
    expect(accountKeys(A)).toEqual([]);
  });

  it("the guest's erase waits for a tab that still shows the guest", async () => {
    AppStorage.setItem("ayra_journal_v1", JSON.stringify({ trades: [{ id: "g1" }] }), null);
    AppStorage.setUserId(A);
    const leave = otherTabIn("guest");
    await expect(deleteGuestData()).rejects.toMatchObject({ reason: "busy" });
    expect(AppStorage.getItem("ayra_journal_v1", null)).toContain("g1");
    leave();
    await deleteGuestData();
    expect(AppStorage.getItem("ayra_journal_v1", null)).toBeNull();
  });
});

describe("D7: a stale tab cannot bring back an erased account", () => {
  /**
   * This tab is the stale one: A is its active space, its Journal repository and Plan drafts are bound to A. Another tab
   * deleted A: the server confirmed, the confirmation reached the browser's database but NOT this tab's localStorage (it
   * arrives late between tabs, or could not be written), and that tab erases A's copy.
   */
  async function staleTabOfA() {
    AppStorage.setUserId(A);
    const journal = new LocalStorageJournalRepository(undefined, A);
    journal.setPreferences({ ...journal.getPreferences() });
    await planDrafts.put(draft("a-draft", SA));
    await tick();
    await markFenceDeleted(SA); // the other tab's confirmation (database only, as this tab sees it)
    expect(AppStorage.isAccountDeleted(A)).toBe(false); // this tab has not learned it yet
    // the other tab's erase (A is not active there): the same fenced erase that deleteAccountDeviceData runs
    let done = false;
    const erase = eraseFenced(SA, async () => {
      await planDrafts.clear(SA);
      for (const k of accountKeys(A)) localStorage.removeItem(k);
    }).then(() => (done = true), (e: { reason?: string }) => e.reason ?? String(e));
    return { journal, erase, isDone: () => done };
  }

  it("the erase does not start while the stale tab still shows A; it starts once the tab signs out, and nothing written after comes back", async () => {
    const { journal, erase, isDone } = await staleTabOfA();
    await tick(50);
    expect(isDone()).toBe(false); // waiting for the stale tab to leave A
    expect(accountKeys(A).length).toBeGreaterThan(0);
    AppStorage.setUserId(null); // the stale tab processes the sign-out: it learns the deletion, then lets go
    expect(await erase).toBe(true);
    expect(accountKeys(A)).toEqual([]);
    expect(await planDrafts.list(SA)).toEqual([]);
    expect(AppStorage.isAccountDeleted(A)).toBe(true); // learned from the database, without the localStorage key
    // late work of the stale tab, still bound to A (a debounced save, a sync answer, a draft): none of it lands
    journal.setPreferences({ ...journal.getPreferences() });
    AppStorage.setItem("ayra_demo_v1", JSON.stringify({ name: "late" }), A);
    await expect(planDrafts.put(draft("a-late", SA))).rejects.toThrow(/deleted/);
    expect(accountKeys(A)).toEqual([]);
    expect(await planDrafts.list(SA)).toEqual([]);
  });

  it("a stale tab that never signs out (frozen): the erase gives up at its limit and removes nothing; repeated after the tab left, it erases all", async () => {
    const { erase } = await staleTabOfA();
    expect(await erase).toBe("busy");
    expect(accountKeys(A).length).toBeGreaterThan(0);
    expect((await planDrafts.list(SA)).map((d) => d.id)).toEqual(["a-draft"]);
    AppStorage.setUserId(B);
    await deleteAccountDeviceData(A);
    expect(accountKeys(A)).toEqual([]);
    expect(await planDrafts.list(SA)).toEqual([]);
  });

  it("isolation: after A was deleted and erased, B and the guest write normally and A stays closed (sign-in to B, back to guest)", async () => {
    const { erase } = await staleTabOfA();
    AppStorage.setUserId(B); // the stale tab ends up in B
    expect(await erase).toBe(true);
    AppStorage.setItem("ayra_demo_v1", JSON.stringify({ name: "b" }));
    expect(AppStorage.getItem("ayra_demo_v1")).toContain("b");
    await planDrafts.put(draft("b-draft", SB));
    expect((await planDrafts.list(SB)).map((d) => d.id)).toEqual(["b-draft"]);
    AppStorage.setUserId(null);
    AppStorage.setItem("ayra_demo_v1", JSON.stringify({ name: "g" }));
    expect(AppStorage.getItem("ayra_demo_v1", null)).toContain("g");
    AppStorage.setItem("ayra_demo_v1", "{}", A);
    expect(accountKeys(A)).toEqual([]);
  });

  it("an ordinary sign-out (no deletion) changes nothing: the account's copy stays and it writes again after signing back in", async () => {
    AppStorage.setUserId(A);
    AppStorage.setItem("ayra_demo_v1", JSON.stringify({ name: "a" }));
    AppStorage.setUserId(null);
    await tick(20);
    expect(AppStorage.isAccountDeleted(A)).toBe(false);
    AppStorage.setUserId(A);
    AppStorage.setItem("ayra_demo_v1", JSON.stringify({ name: "a2" }));
    expect(AppStorage.getItem("ayra_demo_v1")).toContain("a2");
  });
});
