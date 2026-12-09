import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "fake-indexeddb/auto";
import { AppStorage } from "./index";
import { IndexedDBAttachmentRepository } from "./indexeddb-repository";
import { planDrafts } from "./plan-drafts";
import { focusStorage, FOCUS_DATABASE } from "./market-focus";
import { clearFocusSpace, openFocusDatabase } from "./market-focus-db";
import { clearAttachmentStore, clearSpaceDatabases, deleteAccountDeviceData, deletedAccountsWithDeviceCopy, eraseAfterServerDeletion } from "./account-erase";
import { deleteGuestData } from "./profile-transfer";
import { createDraft, readDraft, removeDraft, writeDraft } from "@/lib/auth/registration-draft";
import type { PlanDraft } from "@/lib/journal/plan-persistence";

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const spaces = { guest: null, A, B } as const;
const scopeOf = (user: string | null) => (user ? `account:${user}` : "guest");
const blob = new Blob(["x"], { type: "image/png" });

function draft(user: string | null, id: string): PlanDraft {
  const value = { date: "2026-12-01", bias: [], levels: [], events: [], checklist: [], createdAt: "2026-12-01T08:00:00Z", updatedAt: "2026-12-01T08:00:00Z" };
  return { id, scope: scopeOf(user), kind: "day", key: "2026-12-01", base: null, value };
}
async function putFocus(space: string) {
  const db = await openFocusDatabase(FOCUS_DATABASE);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["entries", "preferences"], "readwrite");
    tx.objectStore("entries").put({ spaceId: space, instrumentId: "eurusd" });
    tx.objectStore("preferences").put({ spaceId: space, version: 1 });
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => reject(tx.error);
  });
}
/** Every kind of local data the app keeps for one space: keys, screenshots, plan drafts and Market Focus. */
async function seed(user: string | null) {
  AppStorage.setItem("ayra_journal_v1", JSON.stringify({ trades: [{ id: "t" }] }), user);
  AppStorage.setItem("ayra_demo_v1", JSON.stringify({ name: "x" }), user);
  AppStorage.setUserId(user);
  await new IndexedDBAttachmentRepository(user).addAttachment({ id: `att_${user ?? "guest"}`, tradeId: "t", kind: "before", width: 1, height: 1, bytes: 1, mime: "image/png", hash: "h", originalBlob: blob, previewBlob: blob });
  await planDrafts.put(draft(user, `d_${user ?? "guest"}`));
  await putFocus(scopeOf(user));
  AppStorage.setUserId(null);
}
async function left(user: string | null) {
  const keys = Object.keys(localStorage).filter((k) => (user ? k.startsWith(`ayra:${user}:`) : k === "ayra_journal_v1" || k === "ayra_demo_v1"));
  return {
    keys: keys.length,
    screenshots: (await new IndexedDBAttachmentRepository(user).getAllMetadata()).length,
    drafts: (await planDrafts.list(scopeOf(user))).length,
    focus: (await focusStorage.exportSpace(scopeOf(user))).entries.length,
  };
}
const full = { keys: 2, screenshots: 1, drafts: 1, focus: 1 };
const none = { keys: 0, screenshots: 0, drafts: 0, focus: 0 };
/** Makes one IndexedDB store fail when it is opened for writing (a full disk, a broken database). */
function failStore(store: string) {
  const original = IDBDatabase.prototype.transaction;
  return vi.spyOn(IDBDatabase.prototype, "transaction").mockImplementation(function (this: IDBDatabase, names, mode, ...rest) {
    if (mode === "readwrite" && ([] as string[]).concat(names as string | string[]).includes(store)) throw new DOMException("disk full", "QuotaExceededError");
    return original.call(this, names, mode, ...rest);
  });
}

describe("erasing an account's copy from this device", () => {
  beforeEach(async () => {
    localStorage.clear();
    AppStorage.setUserId(null);
    // the browser databases outlive a test: start every test from empty ones
    for (const user of [...Object.values(spaces), "cccccccc-cccc-4ccc-8ccc-cccccccccccc"]) await clearSpaceDatabases(scopeOf(user), AppStorage.getAttachmentDbName(user));
    for (const user of Object.values(spaces)) await seed(user);
    localStorage.setItem("sb-project-auth-token", "session-of-someone-else");
  });
  afterEach(() => { vi.restoreAllMocks(); AppStorage.setUserId(null); });

  it("erases keys, screenshots, plan drafts and Focus of A only; guest, B and the auth session stay", async () => {
    AppStorage.markAccountDeleted(A);
    expect(AppStorage.deletedAccountsWithLocalData()).toEqual([A]);
    const result = await deleteAccountDeviceData(A);
    expect(result.removedKeys).toBe(2);
    expect(await left(A)).toEqual(none);
    expect(await left(null)).toEqual(full);
    expect(await left(B)).toEqual(full);
    expect(localStorage.getItem("sb-project-auth-token")).toBe("session-of-someone-else");
    expect(AppStorage.getActiveSpaceId()).toBe("guest");
    expect(AppStorage.deletedAccountsWithLocalData()).toEqual([]);
  });

  it("F2-B × AUTH 2.0: erasing a deleted account's copy never touches this device's registration draft, and removing the draft deletes no account", async () => {
    const draft = createDraft("someone-registering@example.com");
    writeDraft(draft);
    AppStorage.markAccountDeleted(A);
    await deleteAccountDeviceData(A);
    expect(readDraft()?.id).toBe(draft.id); // another person's unfinished registration stays
    removeDraft(); // «remove the registration from this device» (/verify-email)
    expect(readDraft()).toBeNull();
    expect(await left(B)).toEqual(full); // no account's copy is touched by it
    expect(AppStorage.deletedAccountsWithLocalData()).toEqual([]); // and it records no deletion of any account
  });

  it("refuses while A is the active space and touches nothing", async () => {
    AppStorage.setUserId(A);
    await expect(deleteAccountDeviceData(A)).rejects.toThrow(/signing out/);
    AppStorage.setUserId(null);
    expect(await left(A)).toEqual(full);
  });

  it.each(["attachments", "drafts"])("a failing %s store leaves the erase unfinished and visible; the retry completes it", async (store) => {
    AppStorage.markAccountDeleted(A);
    const broken = failStore(store);
    await expect(deleteAccountDeviceData(A)).rejects.toThrow(/not fully erased/);
    broken.mockRestore();
    const after = await left(A);
    // the keys stay, so the notice still offers the erase; the parts that could be erased are gone
    expect(after.keys).toBe(2);
    expect(after[store === "attachments" ? "screenshots" : "drafts"]).toBe(1);
    expect(AppStorage.deletedAccountsWithLocalData()).toEqual([A]);
    await deleteAccountDeviceData(A);
    expect(await left(A)).toEqual(none);
    expect(await left(B)).toEqual(full);
    expect(await left(null)).toEqual(full);
  });

  it("an attachments database that cannot be opened is a failure, not an empty success", async () => {
    const open = indexedDB.open.bind(indexedDB);
    vi.spyOn(indexedDB, "open").mockImplementation((name: string, version?: number) => {
      if (name !== `ayra:${A}:ayra_attachments_v1`) return open(name, version);
      const request = { error: new DOMException("broken", "UnknownError") } as unknown as IDBOpenDBRequest;
      setTimeout(() => request.onerror?.(new Event("error")), 0);
      return request;
    });
    await expect(deleteAccountDeviceData(A)).rejects.toThrow(/not fully erased/);
    vi.restoreAllMocks();
    expect((await left(A)).keys).toBe(2);
  });

  it("erasing again is harmless and creates no empty databases", async () => {
    await deleteAccountDeviceData(A);
    await deleteAccountDeviceData(A);
    expect(await left(A)).toEqual(none);
    const C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    await deleteAccountDeviceData(C);
    expect((await indexedDB.databases()).map((d) => d.name)).not.toContain(`ayra:${C}:ayra_attachments_v1`);
  });

  it("a late write of a deleted account (plan draft, screenshot) cannot bring its copy back", async () => {
    AppStorage.markAccountDeleted(A);
    await deleteAccountDeviceData(A);
    await expect(planDrafts.put(draft(A, "late"))).rejects.toThrow(/deleted/);
    AppStorage.setUserId(A);
    await expect(new IndexedDBAttachmentRepository(A).addAttachment({ id: "late", tradeId: "t", kind: "before", width: 1, height: 1, bytes: 1, mime: "image/png", hash: "h", originalBlob: blob, previewBlob: blob })).rejects.toThrow(/Write dropped/);
    AppStorage.setUserId(null);
    expect(await left(A)).toEqual(none);
    // B keeps writing
    await planDrafts.put(draft(B, "d_b2"));
    expect((await left(B)).drafts).toBe(2);
  });

  it("a screenshot whose space was left while its bytes were read is not written", async () => {
    AppStorage.setUserId(B);
    const repo = new IndexedDBAttachmentRepository(B);
    const pending = repo.addAttachment({ id: "slow", tradeId: "t", kind: "before", width: 1, height: 1, bytes: 1, mime: "image/png", hash: "h", originalBlob: blob, previewBlob: blob });
    AppStorage.setUserId(null);
    await expect(pending).rejects.toThrow(/Write dropped/);
    expect((await left(B)).screenshots).toBe(1);
  });

  it("deleting the guest profile clears its databases before its keys; a failure keeps the guest profile", async () => {
    AppStorage.setUserId(B);
    const broken = failStore("attachments");
    await expect(deleteGuestData()).rejects.toThrow(/not fully erased/);
    broken.mockRestore();
    expect((await left(null)).keys).toBe(2);
    await deleteGuestData();
    AppStorage.setUserId(null);
    expect(await left(null)).toEqual(none);
    expect(await left(A)).toEqual(full);
    expect(await left(B)).toEqual(full);
  });

  describe("a deleted account's copy that only the browser databases still keep (keys already gone)", () => {
    const removeKeys = (user: string) => Object.keys(localStorage).filter((k) => k.startsWith(`ayra:${user}:`)).forEach((k) => localStorage.removeItem(k));
    const opened = () => {
      const names: string[] = [];
      const open = indexedDB.open.bind(indexedDB);
      vi.spyOn(indexedDB, "open").mockImplementation((name: string, version?: number) => { names.push(name); return open(name, version); });
      return names;
    };
    /** Leaves only one part of A's copy, as an older or interrupted erase could (it removed the keys first). */
    async function onlyLeft(part: "screenshots" | "drafts" | "focus") {
      if (part !== "screenshots") await clearAttachmentStore(AppStorage.getAttachmentDbName(A));
      if (part !== "drafts") await planDrafts.clear(`account:${A}`);
      if (part !== "focus") await clearFocusSpace(FOCUS_DATABASE, `account:${A}`);
      removeKeys(A);
    }

    const databaseNames = async () => (await indexedDB.databases()).map((d) => d.name).sort();

    it.each(["screenshots", "drafts", "focus"] as const)("only %s left: still offered; the erase removes it; looked at again (only A's own databases, nothing created), nothing offered", async (part) => {
      AppStorage.markAccountDeleted(A);
      await onlyLeft(part);
      expect(AppStorage.deletedAccountsWithLocalData()).toEqual([]);
      expect(await deletedAccountsWithDeviceCopy()).toEqual([A]);
      await deleteAccountDeviceData(A);
      expect(await left(A)).toEqual(none);
      const before = await databaseNames();
      const names = opened();
      expect(await deletedAccountsWithDeviceCopy()).toEqual([]);
      // AC-4a: an erase done before proves nothing about now — A's databases are read again, every time
      expect(names).toEqual(expect.arrayContaining([AppStorage.getAttachmentDbName(A), "ayra-plan-drafts", FOCUS_DATABASE]));
      expect(names).not.toContain(AppStorage.getAttachmentDbName(B));
      expect(names).not.toContain(AppStorage.getAttachmentDbName(null));
      expect(await databaseNames()).toEqual(before); // read-only: no database created
      expect(await left(B)).toEqual(full);
      expect(await left(null)).toEqual(full);
    });

    it("only the marked account's own databases are looked at; the guest and B, unmarked, are never offered", async () => {
      AppStorage.markAccountDeleted(A);
      removeKeys(A);
      const names = opened();
      expect(await deletedAccountsWithDeviceCopy()).toEqual([A]);
      expect(names).not.toContain(AppStorage.getAttachmentDbName(B));
      expect(names).not.toContain(AppStorage.getAttachmentDbName(null));
      vi.restoreAllMocks();
      await deleteAccountDeviceData(A);
      expect(await left(B)).toEqual(full);
      expect(await left(null)).toEqual(full);
      expect(await deletedAccountsWithDeviceCopy()).toEqual([]);
    });

    it("a marked account with nothing left anywhere is not offered, is looked at again each time, and creates no database", async () => {
      const C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
      AppStorage.markAccountDeleted(C);
      const before = await databaseNames();
      expect(await deletedAccountsWithDeviceCopy()).toEqual([]);
      const names = opened();
      expect(await deletedAccountsWithDeviceCopy()).toEqual([]);
      expect(names).toContain(AppStorage.getAttachmentDbName(C)); // read again, not skipped
      expect(names).not.toContain(AppStorage.getAttachmentDbName(A));
      expect(await databaseNames()).toEqual(before); // neither C's screenshots database nor the fence database is created
      expect(before).not.toContain(AppStorage.getAttachmentDbName(C));
      expect(await left(A)).toEqual(full);
    });

    it("a database that cannot be read keeps the erase offered (never a silent «nothing left»)", async () => {
      AppStorage.markAccountDeleted(A);
      await onlyLeft("focus");
      const open = indexedDB.open.bind(indexedDB);
      vi.spyOn(indexedDB, "open").mockImplementation((name: string, version?: number) => {
        if (name !== "ayra-plan-drafts") return open(name, version);
        const request = { error: new DOMException("broken", "UnknownError") } as unknown as IDBOpenDBRequest;
        setTimeout(() => request.onerror?.(new Event("error")), 0);
        return request;
      });
      expect(await deletedAccountsWithDeviceCopy()).toEqual([A]);
    });
  });

  describe("erasing right after the server deleted the account", () => {
    it("a failed erase is reported as unfinished; the copy and its mark stay, so the notice offers finishing it", async () => {
      AppStorage.markAccountDeleted(A);
      const broken = failStore("attachments");
      expect(await eraseAfterServerDeletion(A)).toBe(false);
      broken.mockRestore();
      expect((await left(A)).keys).toBe(2);
      expect(AppStorage.isAccountDeleted(A)).toBe(true);
      expect(await deletedAccountsWithDeviceCopy()).toEqual([A]);
      expect(await eraseAfterServerDeletion(A)).toBe(true);
      expect(await left(A)).toEqual(none);
      expect(await left(B)).toEqual(full);
      expect(await deletedAccountsWithDeviceCopy()).toEqual([]);
    });
  });
});
