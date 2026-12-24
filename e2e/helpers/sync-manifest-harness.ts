/** SYNC-06 browser harness: the production manifest code over the browser's own localStorage and IndexedDB (blank page). */
import { createSyncLocalStore } from "../../lib/sync/local";
import { captureDeviceManifest } from "../../lib/sync/manifest";
import { captureSyncScope, type SyncOwnerContext } from "../../lib/sync/scope";

const A = "11111111-1111-4111-8111-111111111111", SPACE = `account:${A}`;
const write = (name: string, version: number, stores: Record<string, IDBObjectStoreParameters>, store: string, value: unknown, key?: IDBValidKey) =>
  new Promise<void>((resolve, reject) => {
    const open = indexedDB.open(name, version);
    open.onupgradeneeded = () => { for (const [n, p] of Object.entries(stores)) open.result.createObjectStore(n, p); };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result, tx = db.transaction(store, "readwrite");
      if (key === undefined) tx.objectStore(store).put(value); else tx.objectStore(store).put(value, key);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
/** One queued command of an account, written by the production store. */
async function queue(account: string, n: number) {
  const space = `account:${account}`;
  const ctx: SyncOwnerContext = { confirmedUserId: account, project: "e2e", dataEpoch: "5", controlRevision: "5", lifecycle: "active", activeSpace: space, loadedSpace: space, authGeneration: 1, spaceGeneration: 1 };
  const store = createSyncLocalStore({ idb: indexedDB }), scope = captureSyncScope(ctx)!, now = () => ctx;
  await store.bindAccount(scope, now);
  await store.commitLocalChange(scope, await store.prepareCommand(scope, `20000000-0000-4000-8000-00000000000${n}`,
    { domain: "journal", kind: "journal.mutate", entityId: `t${n}`, action: "create", expectedRevision: null }, { n }, now), now);
  await store.close();
}
const names = async () => (await indexedDB.databases()).map((d) => d.name).sort();
let space = SPACE;

const harness = {
  names,
  async fill() {
    localStorage.setItem(`ayra:${A}:ayra_demo_v1`, '{"xp":1}');
    localStorage.setItem(`ayra:${A}:ayra_journal_v1`, '{"trades":');
    localStorage.setItem("sb-auth-token", "secret");
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    await write(`ayra:${A}:ayra_attachments_v1`, 1, { attachments: { keyPath: "id" } }, "attachments", { id: "att-1", originalBlob: { bytes, type: "image/png" } });
    await write("ayra_space_fence", 1, { spaces: {}, records: {} }, "records", '{"v":1}', [SPACE, "academy-progress"]);
    await write("ayra_space_fence", 1, {}, "records", '{"v":1}', ["guest", "academy-progress"]);
    await queue(A, 1);
    await queue("22222222-2222-4222-8222-222222222222", 2);
    return names();
  },
  /** An old record that kept its image as a Blob (not every browser can store one: then this says so). */
  async oldBlob() {
    try { await write(`ayra:${A}:ayra_attachments_v1`, 1, {}, "attachments", { id: "att-old", originalBlob: new Blob(["png"], { type: "image/png" }) }); return true; } catch { return false; }
  },
  /** `listing: false` hides indexedDB.databases(), so absent databases are probed by opening them. */
  async capture(listing = true) {
    const idb = listing ? indexedDB : ({ open: (n: string) => indexedDB.open(n) } as unknown as IDBFactory);
    const r = await captureDeviceManifest({ owner: () => ({ space, authGeneration: 1, project: "e2e", dataEpoch: null }), storage: () => localStorage, idb: () => idb });
    return r.kind === "manifest" ? { ...r.manifest, sources: r.manifest.sources.map((s) => [s.store, s.name, s.state, s.hash]) } : r;
  },
  set(value: string) { localStorage.setItem(`ayra:${A}:ayra_demo_v1`, value); return true; },
  signOut() { space = "guest"; return true; },
};
(globalThis as unknown as { SyncManifest: typeof harness }).SyncManifest = harness;
