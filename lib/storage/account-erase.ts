import { AppStorage, validateUserId } from "./index";
import { planDrafts } from "./plan-drafts";
import { clearFocusSpace, FOCUS_DATABASE } from "./market-focus-db";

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
 */
export async function deleteAccountDeviceData(userId: string): Promise<{ removedKeys: number }> {
  validateUserId(userId);
  const spaceId = `account:${userId}`;
  const refuseActive = () => {
    if (AppStorage.getActiveSpaceId() === spaceId) throw new Error("deleteAccountDeviceData requires signing out of the account first.");
  };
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
  return { removedKeys: keys.length };
}
