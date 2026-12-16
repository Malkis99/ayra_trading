/** Test-only helpers for the SYNC-04 local store (fake IndexedDB per test, owner contexts, server answers, feed pages). */
import { IDBFactory } from "fake-indexeddb";
import { captureChangesRead } from "../changes";
import type { CommandIdentity } from "../request-hash";
import type { SyncOwnerContext } from "../scope";
import { A, owner, scope } from "../fixtures.test-helper";
import { createSyncLocalStore, type SyncLocalOptions } from "./store";

export const op = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const EPOCH = "5";
export const identity = (entityId = "t1", action: CommandIdentity["action"] = "create", expectedRevision: string | null = null): CommandIdentity =>
  ({ domain: "journal", kind: "journal.mutate", entityId, action, expectedRevision });

/** A live owner context the test can switch (A → Guest → B → A); `now` is what the store re-checks in its transactions. */
export function liveOwner(edits: Partial<SyncOwnerContext> = {}) {
  let ctx = owner({ dataEpoch: EPOCH, ...edits });
  return {
    get: () => ctx,
    set: (next: Partial<SyncOwnerContext>) => { ctx = { ...ctx, ...next }; },
    scope: () => scope(ctx),
    now: () => ctx,
  };
}
export const guest = (): Partial<SyncOwnerContext> => ({ confirmedUserId: null, activeSpace: "guest", loadedSpace: "guest" });
export const asAccount = (id: string, gen: number): Partial<SyncOwnerContext> =>
  ({ confirmedUserId: id, activeSpace: `account:${id}`, loadedSpace: `account:${id}`, authGeneration: gen, spaceGeneration: gen });

export function freshStore(extra: Partial<SyncLocalOptions> = {}) {
  const idb = new IDBFactory();
  let t = 1000;
  const options: SyncLocalOptions = { idb, clock: () => ++t, ...extra };
  return { idb, options, store: createSyncLocalStore(options), another: () => createSyncLocalStore(options) };
}

export const applied = (operationId: string, revision: string, dataEpoch = EPOCH, status: "done" | "replay" = "done") =>
  ({ status, operationId, dataEpoch, outcome: "applied", revision, cursor: revision, conflictReason: null, conflictRevision: null });
export const conflict = (operationId: string, reason: "exists" | "missing" | "revision" | "tombstoned", conflictRevision: string | null, dataEpoch = EPOCH) =>
  ({ status: "done", operationId, dataEpoch, outcome: "conflict", revision: null, cursor: null, conflictReason: reason, conflictRevision });

export interface FeedEntry { cursor: number; entityId: string; tombstone?: boolean; operationId?: string }
export function feedPage(ctx: SyncOwnerContext, after: number, head: number, entries: FeedEntry[], limit = 10) {
  const request = captureChangesRead(ctx, String(after), limit)!;
  const page = {
    account: ctx.confirmedUserId ?? A, project: ctx.project, dataEpoch: ctx.dataEpoch!, after: String(after), head: String(head),
    changes: entries.map((e) => ({ cursor: String(e.cursor), operationId: e.operationId ?? op(9000 + e.cursor), domain: "journal",
      entityId: e.entityId, revision: String(e.cursor), tombstone: e.tombstone ?? false })),
  };
  return { request, page };
}

/** Write a raw value straight into a store (to simulate damage). */
export function rawPut(idb: IDBFactory, store: string, value: unknown, key?: IDBValidKey): Promise<void> {
  return new Promise((resolve, reject) => {
    const r = idb.open("ayra_sync_v1");
    r.onsuccess = () => {
      const db = r.result, tx = db.transaction(store, "readwrite");
      if (key === undefined) tx.objectStore(store).put(value); else tx.objectStore(store).put(value, key);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
    r.onerror = () => reject(r.error);
  });
}
