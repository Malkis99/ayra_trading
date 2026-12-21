/**
 * SYNC-04 browser harness: bundled by e2e/sync-local-idb.spec.ts (esbuild) and injected into a blank page of a real
 * Chromium/Firefox/WebKit. Exposes small scenario steps on `globalThis.SyncHarness`; the store under test is the
 * production lib/sync/local code against the browser's own IndexedDB. Never part of the app bundle.
 */
import { captureChangesRead } from "../../lib/sync/changes";
import { captureSyncScope, type SyncOwnerContext } from "../../lib/sync/scope";
import { createSyncLocalStore, SyncStoreError, UPGRADES, SCHEMA_CURRENT, SYNC_DB_VERSION, verifySchema, type SyncLocalOptions } from "../../lib/sync/local";

const A = "00000000-0000-4000-8000-0000000000a1";
const ctx: SyncOwnerContext = {
  confirmedUserId: A, project: "e2e-project", dataEpoch: "5", controlRevision: "1", lifecycle: "active",
  activeSpace: `account:${A}`, loadedSpace: `account:${A}`, authGeneration: 1, spaceGeneration: 1,
};
const now = () => ctx;
const scope = () => captureSyncScope(ctx)!;
const op = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const reasonOf = (e: unknown) => (e instanceof SyncStoreError ? e.reason : `other:${String((e as Error)?.name ?? e)}`);
let store = createSyncLocalStore({ idb: indexedDB });

/** A future schema version (current + 1) for the versionchange / blocked-upgrade tests. */
const NEXT_VERSION = SYNC_DB_VERSION + 1;
const v2Upgrades = { ...UPGRADES, [NEXT_VERSION]: (_db: IDBDatabase, tx: IDBTransaction) => { tx.objectStore("outbox").createIndex("byState", "state", { unique: false }); } };
const v2Verify = (db: IDBDatabase, tx: IDBTransaction) => verifySchema(db, tx, {
  ...SCHEMA_CURRENT, outbox: { ...SCHEMA_CURRENT.outbox, indexes: [...SCHEMA_CURRENT.outbox.indexes, { name: "byState", keyPath: "state", unique: false }] },
});

function rawTx<T>(storeName: string, mode: IDBTransactionMode, body: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open("ayra_sync_v1");
    r.onsuccess = () => {
      const db = r.result, tx = db.transaction(storeName, mode);
      const req = body(tx.objectStore(storeName));
      tx.oncomplete = () => { db.close(); resolve(req ? req.result : undefined); };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
    r.onerror = () => reject(r.error);
  });
}

/** Incompressible padding (Chromium compresses IndexedDB values, so repeated characters would never fill a quota). */
function noise(length: number): string {
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i += 65536) crypto.getRandomValues(bytes.subarray(i, Math.min(length, i + 65536)));
  return Array.from(bytes, (b) => String.fromCharCode(97 + (b % 26))).join("");
}
let held: IDBDatabase | null = null;
const harness = {
  async open(options: Partial<SyncLocalOptions> & { v2?: boolean } = {}) {
    await store.close();
    const { v2, ...rest } = options;
    store = createSyncLocalStore({ idb: indexedDB, ...(v2 ? { version: NEXT_VERSION, upgrades: v2Upgrades, verify: v2Verify } : {}), ...rest });
    try { await store.bindAccount(scope(), now); return "ok"; } catch (e) { return reasonOf(e); }
  },
  /** One local change + command; `pad` makes the intent large (quota tests). */
  async commit(n: number, pad = 0): Promise<string> {
    try {
      const intent = pad ? { n, pad: noise(pad) } : { n };
      const prepared = await store.prepareCommand(scope(), op(n), { domain: "journal", kind: "journal.mutate", entityId: `t${n}`, action: "create", expectedRevision: null }, intent, now);
      await store.commitLocalChange(scope(), prepared, now);
      return "ok";
    } catch (e) { return reasonOf(e); }
  },
  async commitMany(from: number, count: number) {
    return Promise.all(Array.from({ length: count }, (_, i) => harness.commit(from + i)));
  },
  /** Fire-and-forget commits (the tab is closed right after). */
  /** The first commit lands, then the rest are fired without waiting (the tab is closed right after). */
  async fire(from: number, count: number) {
    const first = await harness.commit(from, 2000);
    for (let i = 1; i < count; i++) void harness.commit(from + i, 2000);
    return first;
  },
  async claimMany(count: number) {
    const out: string[] = [];
    await Promise.all(Array.from({ length: count }, async () => { try { const c = await store.claimNext(scope(), now); if (c) out.push(c.operationId); } catch (e) { out.push(`error:${reasonOf(e)}`); } }));
    return out;
  },
  async recover() { return store.recoverInterrupted(scope(), 0, now); },
  async applyPage(after: number, head: number, cursors: number[]) {
    const request = captureChangesRead(ctx, String(after), 10)!;
    const page = { account: A, project: ctx.project, dataEpoch: ctx.dataEpoch!, after: String(after), head: String(head),
      changes: cursors.map((c) => ({ cursor: String(c), operationId: op(9000 + c), domain: "journal", entityId: `f${c}`, revision: String(c), tombstone: false })) };
    try { return (await store.applyChangesPage(request, page, now)).cursor; } catch (e) { return reasonOf(e); }
  },
  /** Everything needed to check atomicity invariants, read straight from IndexedDB. */
  async view() {
    try {
      const q = await store.readQueue(scope());
      const account = await store.readAccount(ctx.project, A);
      const cursor = await store.readCursor(scope());
      const entities = (await rawTx<unknown[]>("entities", "readonly", (s) => s.getAll())) as Array<{ entityId: string; local: { operationId: string; seq: number } | null }>;
      return {
        commands: q.commands.map((c) => ({ op: c.operationId, seq: c.seq, state: c.state, attempts: c.attempts, hash: c.requestHash, wire: c.wire })),
        corrupt: q.corrupt, nextSeq: account?.nextSeq ?? null, cursor: cursor?.cursor ?? null,
        overlays: entities.filter((e) => e.local).map((e) => ({ entity: e.entityId, op: e.local!.operationId, seq: e.local!.seq })),
      };
    } catch (e) { return { error: reasonOf(e) }; }
  },
  async corruptEntity(n: number) {
    await rawTx("entities", "readwrite", (s) => s.put({ project: ctx.project, account: A, dataEpoch: ctx.dataEpoch, domain: "journal", entityId: `t${n}`, junk: true }));
    return true;
  },
  /** Replaces a command's requestHash by another well-formed hex value (review FIX-03). */
  async tamperHash(n: number) {
    const c = (await rawTx<Record<string, unknown>>("outbox", "readonly", (s) => s.get(op(n)) as IDBRequest<Record<string, unknown>>))!;
    await rawTx("outbox", "readwrite", (s) => s.put({ ...c, requestHash: "0".repeat(64) }));
    return true;
  },
  async claimReason() { try { const c = await store.claimNext(scope(), now); return c ? c.operationId : "none"; } catch (e) { return reasonOf(e); } },
  async quarantineCorrupt() { try { return await store.quarantineCorrupt(scope(), now); } catch (e) { return reasonOf(e); } },
  /** Damages the account row, then records the server-confirmed deletion (review FIX-01). */
  async deleteWithDamagedRow() {
    await rawTx("accounts", "readwrite", (s) => s.put({ project: ctx.project, account: A, junk: true }));
    try { await store.markAccountDeleted(ctx.project, A); } catch (e) { return reasonOf(e); }
    const row = await store.readAccount(ctx.project, A);
    const quarantined = (await store.readQuarantine(ctx.project, A)).map((q) => q.source);
    let rebind = "ok";
    try { await store.bindAccount(scope(), now); } catch (e) { rebind = reasonOf(e); }
    return { deleted: row?.deleted ?? null, quarantined, rebind };
  },
  /** Hardening FIX-10: a prepared command whose well-formed requestHash is not its SHA-256. */
  async forgedCommit(n: number) {
    try {
      const prepared = await store.prepareCommand(scope(), op(n), { domain: "journal", kind: "journal.mutate", entityId: `t${n}`, action: "create", expectedRevision: null }, { n }, now);
      await store.commitLocalChange(scope(), { ...prepared, requestHash: "a".repeat(64) }, now);
      return "ok";
    } catch (e) { return reasonOf(e); }
  },
  /** Hardening FIX-11: erase without a confirmed deletion mark. */
  async eraseUnmarked() { try { await store.eraseAccount(ctx.project, A); return "ok"; } catch (e) { return reasonOf(e); } },
  /** Hardening FIX-12: deliver n, record its applied receipt, prune it. */
  async settleAndPrune(n: number) {
    await store.claimNext(scope(), now);
    await store.recordAnswer(scope(), op(n), { status: "done", operationId: op(n), dataEpoch: ctx.dataEpoch, outcome: "applied", revision: "3", cursor: "3", conflictReason: null, conflictRevision: null }, now);
    return store.pruneSettled(scope(), now);
  },
  async replayAnswer(n: number, revision: string) {
    try {
      const r = await store.recordAnswer(scope(), op(n), { status: "replay", operationId: op(n), dataEpoch: ctx.dataEpoch, outcome: "applied", revision, cursor: revision, conflictReason: null, conflictRevision: null }, now);
      return r.kind;
    } catch (e) { return reasonOf(e); }
  },
  /** Final review FIX-06: record the deletion, then damage the stored mark. */
  async deleteThenDamageMark() {
    await store.markAccountDeleted(ctx.project, A);
    await rawTx("accounts", "readwrite", (s) => s.put({ project: ctx.project, account: A, deleted: "yes?" }));
    return true;
  },
  /** Every way the account could come back: bind, a higher epoch, an enqueue, erase. */
  async reactivationAttempts() {
    const tryIt = async (f: () => Promise<unknown>) => { try { await f(); return "ok"; } catch (e) { return reasonOf(e); } };
    const ctx9 = { ...ctx, dataEpoch: "9" };
    return {
      bind: await tryIt(() => store.bindAccount(scope(), now)),
      switchEpoch: await tryIt(() => store.switchEpoch(captureSyncScope(ctx9)!, () => ctx9)),
      commit: await harness.commit(77),
      erase: await tryIt(() => store.eraseAccount(ctx.project, A)),
    };
  },
  /** A foreign connection that ignores versionchange (blocks any upgrade until released). */
  async holdForeign() {
    held = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open("ayra_sync_v1"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    return held.version;
  },
  releaseForeign() { held?.close(); held = null; return true; },
  async dbVersion() {
    const dbs = typeof indexedDB.databases === "function" ? await indexedDB.databases() : null;
    if (dbs) return dbs.find((d) => d.name === "ayra_sync_v1")?.version ?? 0;
    return new Promise<number>((res) => { const r = indexedDB.open("ayra_sync_v1"); r.onsuccess = () => { const v = r.result.version; r.result.close(); res(v); }; });
  },
  async close() { await store.close(); return true; },
  async wipe() {
    await store.close();
    return new Promise<boolean>((res) => { const r = indexedDB.deleteDatabase("ayra_sync_v1"); r.onsuccess = () => res(true); r.onerror = () => res(false); r.onblocked = () => res(false); });
  },
};
(globalThis as unknown as { SyncHarness: typeof harness }).SyncHarness = harness;
