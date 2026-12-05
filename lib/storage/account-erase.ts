import { AppStorage, validateUserId } from "./index";
import { planDrafts } from "./plan-drafts";
import { clearFocusSpace, FOCUS_DATABASE } from "./market-focus-db";
import { eraseFenced, fenceHolds } from "./space-fence";

/**
 * Erasing an account's copy from this device. Light on purpose (no Market Focus logic, no Temporal): the deleted-account
 * notice of every page holds it, so erasing never waits for code that a lost network could keep from arriving.
 */

/**
 * Empties the attachments store of a space's database without creating the database when it does not exist (a store-less
 * database would break later opens). No database or no store = nothing kept; a failed open or write rejects.
 */
export function clearAttachmentStore(dbName: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const idb = typeof window !== "undefined" ? window.indexedDB : undefined;
    if (!idb) {
      resolve();
      return;
    }
    let absent = false;
    const request = idb.open(dbName);
    request.onupgradeneeded = () => {
      absent = true;
      request.transaction?.abort();
    };
    request.onerror = () => (absent ? resolve() : reject(request.error ?? new Error("Attachment storage unavailable")));
    request.onblocked = () => reject(new Error("Attachment storage blocked"));
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("attachments")) {
        db.close();
        resolve();
        return;
      }
      let tx: IDBTransaction;
      try {
        tx = db.transaction("attachments", "readwrite");
        tx.objectStore("attachments").clear();
      } catch (error) {
        db.close();
        reject(error);
        return;
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = tx.onabort = () => {
        db.close();
        reject(tx.error ?? new Error("Attachment clear failed"));
      };
    };
  });
}

/** Every database part is tried even when one fails, so a retry has less left to do; any failure is reported. */
export async function clearSpaceDatabases(spaceId: string, attachmentDb: string): Promise<void> {
  const results = await Promise.allSettled([
    clearFocusSpace(FOCUS_DATABASE, spaceId),
    planDrafts.clear(spaceId),
    clearAttachmentStore(attachmentDb),
  ]);
  const failed = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed.length) throw new Error(`Device data of ${spaceId} was not fully erased (${failed.length} part(s) failed)`, { cause: failed[0].reason });
}

/**
 * Deletes an account's data from this device (not from the cloud). The account must no longer be the active space (sign
 * out first). The browser databases go first and the localStorage keys last: the keys are what tells this device a copy is
 * still here (the deleted-account notice offers erasing while they exist), so a failure leaves the erase visibly unfinished
 * and repeatable. Repeating it is harmless and touches no other space.
 *
 * It runs inside the space fence (lib/storage/space-fence.ts): it waits for Academy progress writes already running, erases
 * the space's fenced records at its commit point and refuses every such write begun before it. Whether the account is still
 * the active space is checked inside the fence's lock before that commit point, so a refused erase changes nothing. When the
 * browser's database cannot be checked (no IndexedDB, it does not open) the erase is refused before anything is changed.
 */
export async function deleteAccountDeviceData(userId: string): Promise<{ removedKeys: number }> {
  validateUserId(userId);
  const spaceId = `account:${userId}`;
  const refuseActive = () => {
    if (AppStorage.getActiveSpaceId() === spaceId) throw new Error("deleteAccountDeviceData requires signing out of the account first.");
  };
  const removed = await eraseFenced(spaceId, async () => {
    refuseActive();
    await clearSpaceDatabases(spaceId, AppStorage.getAttachmentDbName(userId));
    refuseActive();
    const prefix = `ayra:${userId}:`;
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(prefix)) keys.push(k);
    }
    for (const k of keys) localStorage.removeItem(k);
    return keys.length;
  }, refuseActive);
  rememberErased(userId);
  return { removedKeys: removed };
}

/**
 * The server already deleted the account; erases this device's copy. True only when the copy is fully gone. Never asks the
 * server again. Nothing is ever removed outside the erase itself: what it removed is decided by its own lock and commit
 * point, so an erase refused before that point (the lock busy past its limit, the browser's database not checkable, the
 * account still active) leaves every part of the copy — Academy, Journal, game, databases — as it was.
 *
 * A failed erase only makes sure the «deleted» mark is stored, so the notice keeps offering what is left. Only when that
 * mark itself cannot be stored (storage full) is the erase repeated — through the same fenced erase, which removes the
 * keys and so makes room — and the mark stored again afterwards.
 */
export async function eraseAfterServerDeletion(userId: string): Promise<boolean> {
  try {
    await deleteAccountDeviceData(userId);
    return true;
  } catch {
    // never a clean-up of its own here: a refused or failed erase is repeated whole, later
  }
  if (!AppStorage.isAccountDeleted(userId)) AppStorage.markAccountDeleted(userId);
  if (AppStorage.isAccountDeleted(userId)) return false;
  // the mark could not be written (storage full): the erase itself frees room, then the mark is written again
  try {
    await deleteAccountDeviceData(userId);
    return true;
  } catch {
    return false;
  } finally {
    AppStorage.markAccountDeleted(userId);
  }
}

const ERASED_KEY = "ayra_deleted_erased";
function erasedAccounts(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(ERASED_KEY) || "[]");
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}
/** Only an account marked deleted is remembered (a later deletion of an account erased before is looked for afresh). */
function rememberErased(userId: string) {
  if (typeof window === "undefined" || !AppStorage.isAccountDeleted(userId)) return;
  AppStorage.settleAccountDeletion(userId); // the copy is gone: the deletion record is no longer needed once the list holds it
  try {
    const list = erasedAccounts();
    if (!list.includes(userId)) localStorage.setItem(ERASED_KEY, JSON.stringify([...list, userId].slice(-20)));
  } catch {
    // not remembered: the databases are looked at again next time, which is only slower
  }
}

/** Whether one store of one database holds a matching record; an absent database or store holds none and is not created. */
function holds(dbName: string, store: string, match: (key: IDBValidKey, value: unknown) => boolean): Promise<boolean> {
  return new Promise((resolve, reject) => {
    let absent = false;
    const request = indexedDB.open(dbName);
    request.onupgradeneeded = () => {
      absent = true;
      request.transaction?.abort();
    };
    request.onerror = () => (absent ? resolve(false) : reject(request.error ?? new Error("Storage unavailable")));
    request.onblocked = () => reject(new Error("Storage blocked"));
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(store)) {
        db.close();
        resolve(false);
        return;
      }
      let found = false;
      try {
        const cursor = db.transaction(store, "readonly").objectStore(store).openCursor();
        cursor.onsuccess = () => {
          const row = cursor.result;
          if (!row) { db.close(); resolve(found); return; }
          if (match(row.key, row.value)) { found = true; db.close(); resolve(true); return; }
          row.continue();
        };
        cursor.onerror = () => { db.close(); reject(cursor.error ?? new Error("Storage read failed")); };
      } catch (error) {
        db.close();
        reject(error);
      }
    };
  });
}

/**
 * Whether this device's browser databases still keep anything of the account: screenshots, Plan drafts, Market Focus, or
 * in the space fence Academy progress, its backups or an erase that did not finish. A database that cannot be opened or
 * read rejects (the caller then counts the copy as still here).
 */
async function databasesHold(userId: string): Promise<boolean> {
  const spaceId = `account:${userId}`;
  const parts = await Promise.all([
    fenceHolds(spaceId),
    holds(AppStorage.getAttachmentDbName(userId), "attachments", () => true),
    holds("ayra-plan-drafts", "drafts", (_key, value) => (value as { scope?: unknown } | undefined)?.scope === spaceId),
    holds(FOCUS_DATABASE, "entries", (key) => Array.isArray(key) && key[0] === spaceId),
    holds(FOCUS_DATABASE, "preferences", (key) => key === spaceId),
  ]);
  return parts.some(Boolean);
}

/**
 * Accounts deleted on the server whose copy is still on this device: by their keys, or — when the keys are already gone
 * (an older erase removed them first, or a partial one) — by what the browser databases still keep for exactly those
 * accounts. Only the accounts this device marked deleted are looked at, and only their own databases. A database that
 * cannot be read counts as still holding the copy (the erase stays offered rather than falsely confirmed).
 */
export async function deletedAccountsWithDeviceCopy(): Promise<string[]> {
  if (typeof window === "undefined") return [];
  const withKeys = AppStorage.deletedAccountsWithLocalData();
  const erased = erasedAccounts();
  const out = [...withKeys];
  for (const id of AppStorage.deletedAccounts()) {
    if (withKeys.includes(id) || erased.includes(id)) continue;
    try {
      validateUserId(id);
    } catch {
      continue;
    }
    // without IndexedDB nothing of the databases can be confirmed absent: the copy stays offered, never remembered as erased
    if (typeof indexedDB === "undefined") {
      out.push(id);
      continue;
    }
    const left = await databasesHold(id).catch(() => true);
    if (left) out.push(id);
    else rememberErased(id);
  }
  return out;
}
