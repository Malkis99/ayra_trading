import type { PlanDraft } from '@/lib/journal/plan-persistence';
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
export const planDrafts = {
  put: (draft: PlanDraft) => draftsTransaction('readwrite', store => store.put(draft)),
  async remove(id: string, expected?: PlanDraft): Promise<void> {
    const database = await db();
    await new Promise<void>((resolve,reject) => {
      const tx = database.transaction('drafts','readwrite'), store=tx.objectStore('drafts'), read=store.get(id);
      read.onsuccess=()=>{if(!expected||equal(read.result,expected))store.delete(id)};
      tx.oncomplete=()=>resolve();tx.onerror=tx.onabort=()=>reject(tx.error);
    });
  },
  async clear(scope: string) { for (const row of await this.list(scope)) await this.remove(row.id); },
  async list(scope: string): Promise<PlanDraft[]> {
    return (await draftsTransaction('readonly', store => store.getAll()) as PlanDraft[]).filter(row => row.scope === scope);
  },
};

