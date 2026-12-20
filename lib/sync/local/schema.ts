/**
 * SYNC-04: the versioned IndexedDB schema of the local sync store (`ayra_sync_v1`). Not wired into the product runtime.
 *
 * One database, one transaction domain: the entity cache, the outbox, receipts and cursors live in the SAME database so
 * that "local change + command", "receipt + command state" and "server changes + cursor" are each ONE IndexedDB
 * transaction — there is no cross-database commit that could half-succeed. Every record carries project, account and
 * data epoch, and every key starts with them (except the globally unique operationId), so no read can cross an owner.
 *
 * Logical component → store:
 *   account metadata → accounts;  entity cache + entity revisions + tombstones → entities (one record per entity: the
 *   last validated server metadata — revision, tombstone — and the local overlay; one record = one atomic unit, a
 *   tombstone is a revision state, not a separate row that could disagree);  command outbox → outbox;
 *   command receipts → receipts;  change feed cursor → cursors;  quarantine → quarantine.
 *   SYNC-05 (version 2): delivery lease of each owner (holder, fencing token, heartbeat) → leases.
 *
 * Upgrades: steps are applied in order inside the versionchange transaction (all or nothing). Open connections close on
 * `versionchange`, so an upgrade in another tab is never blocked by this module; an upgrade blocked by a connection that
 * does not close fails after a bounded wait (`blocked`) instead of hanging. A database newer than this code is refused
 * (`schema_newer`) and a database whose stores/indexes differ from the expected schema is refused (`schema_invalid`):
 * nothing is created over it, nothing is deleted.
 */

export const SYNC_DB_NAME = "ayra_sync_v1";
export const SYNC_DB_VERSION = 2;
/** Technical bound (not a product rule): how long opening, including a blocked upgrade, may take. */
export const SYNC_OPEN_TIMEOUT_MS = 5000;

export const STORE = Object.freeze({
  accounts: "accounts", entities: "entities", outbox: "outbox", receipts: "receipts", cursors: "cursors", quarantine: "quarantine",
  leases: "leases",
} as const);
export type StoreName = (typeof STORE)[keyof typeof STORE];
export const ALL_STORES: readonly StoreName[] = Object.freeze(Object.values(STORE));

export type SyncStoreReason =
  | "unavailable" | "blocked" | "schema_newer" | "schema_invalid" | "upgrade_failed" | "quota" | "aborted" | "duplicate"
  | "not_bound" | "epoch_stale" | "epoch_mismatch" | "owner_changed" | "deleted" | "invalid" | "transition" | "immutable"
  | "receipt_mismatch" | "cursor_mismatch" | "corrupt" | "not_found" | "not_deleted" | "lease_held" | "lease_lost" | "lease_exhausted";

export class SyncStoreError extends Error {
  constructor(readonly reason: SyncStoreReason, message?: string, options?: { cause?: unknown }) {
    super(message ?? `Sync store: ${reason}`, options);
    this.name = "SyncStoreError";
  }
}

/** DOMException names → typed reasons; anything unknown is "aborted" (never success). */
export function toStoreError(error: unknown): SyncStoreError {
  if (error instanceof SyncStoreError) return error;
  const name = error && typeof error === "object" && "name" in error ? String((error as { name: unknown }).name) : "";
  const reason: SyncStoreReason = name === "QuotaExceededError" ? "quota" : name === "ConstraintError" ? "duplicate"
    : name === "VersionError" ? "schema_newer" : name === "InvalidStateError" ? "unavailable" : "aborted";
  return new SyncStoreError(reason, `Sync store: ${reason} (${name || String(error)})`, { cause: error });
}

interface IndexSpec { readonly name: string; readonly keyPath: string | readonly string[]; readonly unique: boolean }
interface StoreSpec { readonly keyPath: string | readonly string[]; readonly autoIncrement: boolean; readonly indexes: readonly IndexSpec[] }
const OWNER = ["project", "account"] as const;
const SCOPE = ["project", "account", "dataEpoch"] as const;

type V1StoreName = Exclude<StoreName, "leases">;
/** The schema of version 1 (released with SYNC-04; never edited). */
export const SCHEMA_V1: Readonly<Record<V1StoreName, StoreSpec>> = Object.freeze({
  accounts: { keyPath: OWNER, autoIncrement: false, indexes: [] },
  entities: { keyPath: [...SCOPE, "domain", "entityId"], autoIncrement: false, indexes: [{ name: "byOwner", keyPath: OWNER, unique: false }] },
  outbox: {
    keyPath: "operationId", autoIncrement: false, indexes: [
      { name: "bySeq", keyPath: [...SCOPE, "seq"], unique: true },
      { name: "byOwner", keyPath: OWNER, unique: false },
    ],
  },
  receipts: { keyPath: "operationId", autoIncrement: false, indexes: [{ name: "byOwner", keyPath: OWNER, unique: false }] },
  cursors: { keyPath: SCOPE, autoIncrement: false, indexes: [{ name: "byOwner", keyPath: OWNER, unique: false }] },
  // byKey: an operationId moved to quarantine stays reserved (it is looked up before every enqueue)
  quarantine: { keyPath: "id", autoIncrement: true, indexes: [{ name: "byOwner", keyPath: OWNER, unique: false }, { name: "byKey", keyPath: "key", unique: false }] },
});
/** Version 2 (SYNC-05): + the delivery lease of each owner (one record per project/account, fencing token inside). */
export const SCHEMA_V2: Readonly<Record<StoreName, StoreSpec>> = Object.freeze({
  ...SCHEMA_V1,
  leases: { keyPath: OWNER, autoIncrement: false, indexes: [] },
});
/** The expected schema at SYNC_DB_VERSION (also what verifySchema checks). */
export const SCHEMA_CURRENT = SCHEMA_V2;

export type UpgradeStep = (db: IDBDatabase, tx: IDBTransaction) => void;
/** UPGRADES[v] migrates version v-1 → v. Never edit a released step; add the next one. */
export const UPGRADES: Readonly<Record<number, UpgradeStep>> = Object.freeze({
  1: (db: IDBDatabase) => {
    for (const name of Object.keys(SCHEMA_V1) as V1StoreName[]) createStore(db, name, SCHEMA_V1[name]);
  },
  2: (db: IDBDatabase) => createStore(db, STORE.leases, SCHEMA_V2.leases),
});
function createStore(db: IDBDatabase, name: string, spec: StoreSpec) {
  const store = db.createObjectStore(name, { keyPath: spec.keyPath as string | string[], autoIncrement: spec.autoIncrement });
  for (const index of spec.indexes) store.createIndex(index.name, index.keyPath as string | string[], { unique: index.unique });
}

const samePath = (a: string | string[] | null, b: string | readonly string[]) =>
  JSON.stringify(typeof a === "string" ? a : a ? [...a] : null) === JSON.stringify(typeof b === "string" ? b : [...b]);

/** Exactly the expected stores, key paths and indexes (extra stores or indexes from a future step are not "ours"). */
export function verifySchema(db: IDBDatabase, tx: IDBTransaction, schema: Readonly<Record<string, StoreSpec>> = SCHEMA_CURRENT): boolean {
  const names = Object.keys(schema);
  if (db.objectStoreNames.length !== names.length || names.some((n) => !db.objectStoreNames.contains(n))) return false;
  for (const name of names) {
    const store = tx.objectStore(name), spec = schema[name];
    if (!samePath(store.keyPath, spec.keyPath) || store.autoIncrement !== spec.autoIncrement || store.indexNames.length !== spec.indexes.length) return false;
    for (const ix of spec.indexes) {
      if (!store.indexNames.contains(ix.name)) return false;
      const index = store.index(ix.name);
      if (!samePath(index.keyPath, ix.keyPath) || index.unique !== ix.unique) return false;
    }
  }
  return true;
}

export interface OpenOptions {
  readonly idb: IDBFactory | null;
  readonly name?: string;
  readonly version?: number;
  readonly upgrades?: Readonly<Record<number, UpgradeStep>>;
  /** Verifier of the opened schema (tests of a future version pass their own). */
  readonly verify?: (db: IDBDatabase, tx: IDBTransaction) => boolean;
  readonly timeoutMs?: number;
  /** Called after this connection closed itself for another tab's upgrade. */
  readonly onClosed?: () => void;
}

/** Opens (and upgrades) the database. Rejects with a SyncStoreError; never resolves a half-upgraded database. */
export function openSyncDatabase(options: OpenOptions): Promise<IDBDatabase> {
  const { idb } = options;
  if (!idb) return Promise.reject(new SyncStoreError("unavailable", "IndexedDB is not available"));
  const name = options.name ?? SYNC_DB_NAME, version = options.version ?? SYNC_DB_VERSION, upgrades = options.upgrades ?? UPGRADES;
  return new Promise<IDBDatabase>((resolve, reject) => {
    let settled = false;
    const finish = (error: SyncStoreError | null, db?: IDBDatabase) => {
      if (settled) { db?.close(); return; }
      settled = true; clearTimeout(timer);
      if (error) { db?.close(); reject(error); } else resolve(db!);
    };
    let blocked = false;
    const timer = setTimeout(() => finish(new SyncStoreError(blocked ? "blocked" : "unavailable", blocked
      ? "The sync database upgrade is blocked by another open connection" : "Opening the sync database timed out")), options.timeoutMs ?? SYNC_OPEN_TIMEOUT_MS);
    let request: IDBOpenDBRequest;
    try { request = idb.open(name, version); } catch (e) { finish(toStoreError(e)); return; }
    let upgradeFailed = false;
    request.onblocked = () => { blocked = true; };
    request.onupgradeneeded = (event) => {
      const db = request.result, tx = request.transaction!;
      // the caller already got `blocked`/timeout: a late, unblocked upgrade must not commit behind its back
      if (settled) { try { tx.abort(); } catch { /* already aborting */ } return; }
      try {
        for (let v = event.oldVersion + 1; v <= version; v++) {
          const step = upgrades[v];
          if (!step) throw new SyncStoreError("upgrade_failed", `No upgrade step to version ${v}`);
          step(db, tx);
        }
      } catch (e) {
        upgradeFailed = true;
        try { tx.abort(); } catch { /* already aborting */ }
        void e;
      }
    };
    request.onerror = (event) => {
      event.preventDefault?.();
      finish(upgradeFailed ? new SyncStoreError("upgrade_failed") : toStoreError(request.error));
    };
    request.onsuccess = () => {
      const db = request.result;
      let ok = false;
      try {
        const tx = db.transaction([...db.objectStoreNames], "readonly");
        ok = (options.verify ?? ((d, t) => verifySchema(d, t)))(db, tx);
      } catch { ok = false; }
      if (!ok) { finish(new SyncStoreError("schema_invalid", "The sync database does not have the expected schema"), db); return; }
      db.onversionchange = () => { db.close(); options.onClosed?.(); };
      finish(null, db);
    };
  });
}

const settle = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
export const idbGet = <T = unknown>(store: IDBObjectStore | IDBIndex, key: IDBValidKey) => settle(store.get(key) as IDBRequest<T | undefined>);
export const idbGetAll = <T = unknown>(store: IDBObjectStore | IDBIndex, range?: IDBKeyRange) => settle(store.getAll(range) as IDBRequest<T[]>);
export const idbPut = (store: IDBObjectStore, value: unknown) => settle(store.put(value));
export const idbAdd = (store: IDBObjectStore, value: unknown) => settle(store.add(value));
export const idbDelete = (store: IDBObjectStore, key: IDBValidKey | IDBKeyRange) => settle(store.delete(key));
/** Every [key, value] of a store (or an index range), for scans that must also see undecodable records. */
export function idbEntries(source: IDBObjectStore | IDBIndex, range?: IDBKeyRange): Promise<Array<[IDBValidKey, unknown]>> {
  return new Promise((resolve, reject) => {
    const out: Array<[IDBValidKey, unknown]> = [];
    const request = source.openCursor(range);
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) { resolve(out); return; }
      out.push([cursor.primaryKey, cursor.value]);
      cursor.continue();
    };
    request.onerror = () => reject(request.error);
  });
}

/**
 * One transaction: `body` may await only IndexedDB requests of `tx` (never the network, a timer or a digest — the
 * transaction would auto-commit). Any throw aborts the WHOLE transaction; the result is returned only after `complete`
 * (durability "strict": flushed before complete where the browser supports the hint).
 */
export async function transact<T>(db: IDBDatabase, stores: readonly StoreName[], mode: IDBTransactionMode,
  body: (tx: IDBTransaction) => Promise<T>): Promise<T> {
  let tx: IDBTransaction;
  try { tx = db.transaction([...stores], mode, { durability: "strict" }); } catch (e) { throw toStoreError(e); }
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new SyncStoreError("aborted"));
  });
  let result: T;
  try {
    result = await body(tx);
  } catch (e) {
    try { tx.abort(); } catch { /* already finished or aborting */ }
    await done.catch(() => undefined);
    throw toStoreError(e);
  }
  try { await done; } catch (e) { throw toStoreError(e); }
  return result;
}
