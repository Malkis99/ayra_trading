import type { PlanDraft } from '@/lib/journal/plan-persistence';
import { AppStorage } from './index';
const equal = (a: unknown,b: unknown) => JSON.stringify(a) === JSON.stringify(b);
let database: Promise<IDBDatabase> | undefined;
function db(): Promise<IDBDatabase> {
  if (!database) database = new Promise((resolve, reject) => {
    const request = indexedDB.open('ayra-plan-drafts', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts', { keyPath: 'id' });
    request.onsuccess = () => { request.result.onversionchange = () => { request.result.close(); database = undefined; }; resolve(request.result); };
    request.onerror = () => { database = undefined; reject(request.error); };
    request.onblocked = () => { database = undefined; reject(new Error('Draft storage blocked')); };
  });
  return database.catch(error => { database = undefined; throw error; });
}
async function draftsTransaction<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction('drafts', mode), request = run(tx.objectStore('drafts'));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('Draft write failed'));
  });
}
/** A deleted account's drafts are never written again (a late save of a tab that still had it open cannot bring them back). */
function refuseDeleted(scope: string) {
  if (scope.startsWith('account:') && AppStorage.isAccountDeleted(scope.slice(8))) throw new Error('Draft owner deleted');
}
export const planDrafts = {
  put: (draft: PlanDraft) => draftsTransaction('readwrite', store => { refuseDeleted(draft.scope); return store.put(draft); }),
  async remove(id: string, expected?: PlanDraft): Promise<void> {
    const database = await db();
    await new Promise<void>((resolve,reject) => {
      const tx = database.transaction('drafts','readwrite'), store=tx.objectStore('drafts'), read=store.get(id);
      read.onsuccess=()=>{if(!expected||equal(read.result,expected))store.delete(id)};
      tx.oncomplete=()=>resolve();tx.onerror=tx.onabort=()=>reject(tx.error ?? new Error('Draft delete failed'));
    });
  },
  /** Erases one owner's drafts in one transaction. No IndexedDB at all = nothing was ever kept; any other failure rejects. */
  async clear(scope: string): Promise<void> {
    if (typeof indexedDB === 'undefined') return;
    const database = await db();
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction('drafts', 'readwrite'), cursor = tx.objectStore('drafts').openCursor();
      cursor.onsuccess = () => { const row = cursor.result; if (!row) return; if ((row.value as PlanDraft | undefined)?.scope === scope) row.delete(); row.continue(); };
      tx.oncomplete = () => resolve();
      tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('Draft clear failed'));
    });
  },
  async list(scope: string): Promise<PlanDraft[]> {
    return (await draftsTransaction('readonly', store => store.getAll()) as PlanDraft[]).filter(row => row.scope === scope);
  },
};

