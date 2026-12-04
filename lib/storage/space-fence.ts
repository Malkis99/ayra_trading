/**
 * Space fence: records of a storage space that must survive several tabs and an erase of the space exactly
 * (docs/academy-ac4a-progress.md, section 5). Used by Academy progress only; the Journal, the game and every other
 * localStorage key of the app stay outside it.
 *
 * - **Where.** One IndexedDB database, `ayra_space_fence`: `spaces` holds a row per space (its epoch and erase state),
 *   `records` holds the fenced records, keyed [spaceId, name]. The data and its commit are one thing: a write is one
 *   IndexedDB transaction, so there is no log that could say «saved» while the data is missing, or the other way round.
 * - **Concurrent writes.** IndexedDB runs read-write transactions over the same stores one after another, for all tabs
 *   of the site, and every tab sees a committed transaction at once (unlike localStorage). A write reads the record and
 *   stores the change inside its transaction, so two tabs cannot lose each other's change.
 * - **Erase.** The erase of a space holds the exclusive Web Lock `ayra:space-fence:<space>`; every fenced write holds it
 *   shared, so the erase starts only after the writes already running have finished and no write runs while it erases.
 *   In one durable transaction the erase raises the space's epoch, marks the erase «started» and deletes the space's
 *   fenced records: that transaction is the commit point. Then the caller's own erase runs (browser databases, keys), and
 *   a last transaction marks it «done». A write names the epoch its tab loaded the space in; a different epoch means the
 *   space was erased since, and the write is refused. So nothing begun before an erase can bring data back after it.
 * - **Refused erase.** Whether the erase is allowed (the space must not be the active one) is checked inside the exclusive
 *   lock, in the commit transaction itself, before anything is changed: a refused erase changes nothing, not even the epoch.
 * - **Crash or closed tab.** A transaction that did not commit leaves nothing; Web Locks are released by the browser. An
 *   erase stopped after its commit point stays «started»: the fenced records are gone already (the same transaction), old
 *   tabs are refused by the epoch, and every new fenced write is refused (`unfinished`) until the erase is repeated to
 *   «done». Repeating it takes the lock exclusive like the first time; nothing waits for the stopped erase, so there is no
 *   deadlock. `fenceHolds` reports such a space as still holding data, like one with records left.
 * - **Support.** Checked at run time. Without Web Locks or IndexedDB nothing fenced is written (`unsupported`); reading
 *   needs IndexedDB only. Lock waits are bounded (`busy`), and opening the database too (`unavailable`).
 * - **Unreadable is not empty.** A database that cannot be opened (an error, a newer version) or read rejects. A missing
 *   IndexedDB API alone does not prove that nothing is stored either (the API can be blocked while the data is kept), so the
 *   device key `ayra_space_fence_spaces` lists the spaces this device wrote fenced records for: a space is added before
 *   its first write commits and removed only after an erase of it reached «done». Without IndexedDB, a listed space (or an
 *   unreadable list) counts as holding data that cannot be reached: its erase is refused (`unavailable`) and stays
 *   repeatable. An unlisted space provably never had anything fenced on this device, so a browser that never had IndexedDB
 *   is never blocked.
 * - **Owner.** A write is told who may write (`allowed`): it is checked after the lock is granted and again inside the
 *   transaction, right before the commit, so a write that waited while the tab switched space is refused.
 */

const DB_NAME = "ayra_space_fence";
const DB_VERSION = 1;
const SPACES = "spaces";
const RECORDS = "records";
const CHANNEL = "ayra:space-fence";
const LOCAL_EVENT = "ayra:space-fence";
/** How long a write or an erase waits for the space lock before it gives up (technical, not a product rule). */
export const FENCE_LOCK_TIMEOUT_MS = 5000;
/** How long opening the database may take before it counts as unavailable. */
export const FENCE_OPEN_TIMEOUT_MS = 3000;

export type EraseState = "started" | "done";
export type FenceReason = "unsupported" | "busy" | "unavailable" | "erased" | "unfinished";

export class FenceError extends Error {
  constructor(public readonly reason: FenceReason, message?: string) {
    super(message ?? `Space fence: ${reason}`);
    this.name = "FenceError";
  }
}

export interface FenceDeps {
  idb: IDBFactory | null;
  locks: Pick<LockManager, "request"> | null;
  /** Lock wait limit (tests shorten it). */
  lockTimeoutMs: number;
}

let override: Partial<FenceDeps> | null = null;
const opened = new Map<IDBFactory, Promise<IDBDatabase>>();

/** Tests replace the browser's IndexedDB and Web Locks (null = the browser has none); `null` restores the browser's. */
export function setFenceDepsForTests(deps: Partial<FenceDeps> | null) {
  for (const db of opened.values()) void db.then((d) => d.close(), () => undefined);
  opened.clear();
  override = deps;
}

function deps(): FenceDeps {
  const idb = override && "idb" in override ? override.idb ?? null : typeof indexedDB !== "undefined" ? indexedDB : null;
  const browserLocks = typeof navigator !== "undefined" && typeof navigator.locks?.request === "function" ? navigator.locks : null;
  const locks = override && "locks" in override ? override.locks ?? null : browserLocks;
  return { idb, locks, lockTimeoutMs: override?.lockTimeoutMs ?? FENCE_LOCK_TIMEOUT_MS };
}

/** Whether fenced records can be written in this browser (both Web Locks and IndexedDB exist). */
export const fenceWritable = () => {
  const d = deps();
  return !!d.idb && !!d.locks;
};
/** Whether fenced records can be read in this browser. */
export const fenceReadable = () => !!deps().idb;

function open(idb: IDBFactory): Promise<IDBDatabase> {
  const cached = opened.get(idb);
  if (cached) return cached;
  const p = new Promise<IDBDatabase>((resolve, reject) => {
    const timer = setTimeout(() => reject(new FenceError("unavailable", "Opening the fence database timed out")), FENCE_OPEN_TIMEOUT_MS);
    let req: IDBOpenDBRequest;
    try {
      req = idb.open(DB_NAME, DB_VERSION);
    } catch (e) {
      clearTimeout(timer);
      reject(new FenceError("unavailable", String(e)));
      return;
    }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SPACES)) db.createObjectStore(SPACES);
      if (!db.objectStoreNames.contains(RECORDS)) db.createObjectStore(RECORDS);
    };
    req.onsuccess = () => {
      clearTimeout(timer);
      const db = req.result;
      const forget = () => {
        if (opened.get(idb) === p) opened.delete(idb);
      };
      // a newer version opened in another tab: let it upgrade, open again next time
      db.onversionchange = () => {
        db.close();
        forget();
      };
      db.onclose = forget;
      resolve(db);
    };
    req.onerror = () => {
      clearTimeout(timer);
      reject(new FenceError("unavailable", String(req.error)));
    };
    req.onblocked = () => {
      clearTimeout(timer);
      reject(new FenceError("unavailable", "The fence database is blocked by another tab"));
    };
  });
  opened.set(idb, p);
  p.catch(() => {
    if (opened.get(idb) === p) opened.delete(idb); // a failed open is not kept: the next call tries again
  });
  return p;
}

async function database(): Promise<IDBDatabase> {
  const { idb } = deps();
  if (!idb) throw new FenceError("unsupported");
  return open(idb);
}

/* ---------------------------------------------------------------- spaces with fenced records on this device */

const WRITTEN_KEY = "ayra_space_fence_spaces";

/** The spaces listed as having fenced records here; null when the list cannot be read (then any space may have some). */
function writtenSpaces(): string[] | null {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(WRITTEN_KEY) || "[]");
    return Array.isArray(list) && list.every((x) => typeof x === "string") ? list : null;
  } catch {
    return null;
  }
}

/** Lists the space before a fenced write; throws when the list cannot be stored (the write is then refused). */
function listWritten(spaceId: string) {
  const list = writtenSpaces();
  if (list?.includes(spaceId)) return;
  try {
    localStorage.setItem(WRITTEN_KEY, JSON.stringify([...(list ?? []), spaceId]));
  } catch (e) {
    throw new FenceError("unavailable", `The space list could not be stored: ${String(e)}`);
  }
}

/** After an erase reached «done» (under its exclusive lock): nothing fenced of the space is left. */
function unlistWritten(spaceId: string) {
  const list = writtenSpaces();
  if (!list?.includes(spaceId)) return; // an unreadable list stays as it is: it only asks for proof
  try {
    localStorage.setItem(WRITTEN_KEY, JSON.stringify(list.filter((s) => s !== spaceId)));
  } catch {
    // still listed: without IndexedDB its erase is refused, with it the erase proves the space empty again
  }
}

/** Without IndexedDB: whether the space may hold fenced records this browser cannot reach now. */
const unreachable = (spaceId: string) => writtenSpaces()?.includes(spaceId) ?? true;

interface SpaceRow {
  epoch: number;
  erase: EraseState;
}

function rowOf(v: unknown): SpaceRow {
  const o = (v && typeof v === "object" ? v : {}) as Partial<SpaceRow>;
  return {
    epoch: Number.isSafeInteger(o.epoch) && (o.epoch as number) >= 0 ? (o.epoch as number) : 0,
    erase: o.erase === "started" ? "started" : "done",
  };
}

export interface FencedState {
  /** Raised by every erase of the space; 0 for a space never erased. */
  epoch: number;
  /** «started» when an erase stopped after its commit point (tab closed, crash) and was not repeated since. */
  erase: EraseState;
  records: Record<string, string | null>;
}

/** Every record of a space: [spaceId] … [spaceId, []] (arrays sort after every string name). */
const spaceRange = (spaceId: string) => IDBKeyRange.bound([spaceId], [spaceId, []]);

/**
 * One transaction over both stores: the space row and the named records are read, then `then` runs synchronously inside
 * the same transaction (so nothing else can change them between reading and writing). A throw aborts it: nothing is kept.
 */
function transact<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  spaceId: string,
  names: readonly string[],
  then: (state: FencedState, stores: { spaces: IDBObjectStore; records: IDBObjectStore }) => T,
  durable = false,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = durable ? db.transaction([SPACES, RECORDS], mode, { durability: "strict" }) : db.transaction([SPACES, RECORDS], mode);
    } catch (e) {
      reject(e instanceof FenceError ? e : new FenceError("unavailable", String(e)));
      return;
    }
    const stores = { spaces: tx.objectStore(SPACES), records: tx.objectStore(RECORDS) };
    const state: FencedState = { epoch: 0, erase: "done", records: {} };
    let failure: unknown = null;
    let value: T;
    let pending = names.length + 1;
    const step = () => {
      if (--pending > 0) return;
      try {
        value = then(state, stores);
      } catch (e) {
        failure = e;
        tx.abort();
      }
    };
    const row = stores.spaces.get(spaceId);
    row.onsuccess = () => {
      Object.assign(state, rowOf(row.result));
      step();
    };
    for (const name of names) {
      const req = stores.records.get([spaceId, name]);
      req.onsuccess = () => {
        state.records[name] = typeof req.result === "string" ? req.result : null;
        step();
      };
    }
    tx.oncomplete = () => resolve(value);
    tx.onabort = () => reject(failure ?? new FenceError("unavailable", String(tx.error)));
  });
}

/** The space's epoch, erase state and named records, as committed now (no lock needed: a transaction is a consistent view). */
export async function readFenced(spaceId: string, names: readonly string[]): Promise<FencedState> {
  const db = await database();
  return transact(db, "readonly", spaceId, names, (state) => state);
}

async function withSpaceLock<T>(spaceId: string, mode: LockMode, run: () => Promise<T>): Promise<T> {
  const { locks, lockTimeoutMs } = deps();
  if (!locks) throw new FenceError("unsupported");
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), lockTimeoutMs);
  try {
    return await locks.request(`ayra:space-fence:${spaceId}`, { mode, signal: abort.signal }, async () => {
      clearTimeout(timer);
      return run();
    });
  } catch (e) {
    if (abort.signal.aborted && !(e instanceof FenceError) && (e as { name?: string })?.name === "AbortError") throw new FenceError("busy");
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export interface FencedChange<T> {
  /** Records to store (a string) or delete (null). */
  puts: Record<string, string | null>;
  value: T;
}

/**
 * Changes records of a space in one transaction, holding the space lock shared (no erase runs meanwhile). `epoch` is the
 * epoch the caller loaded the space in: if the space was erased since, the write is refused (`erased`) and nothing changes.
 * `change` runs inside the transaction on the committed records; a throw aborts the transaction and is passed on.
 * `allowed` throws when the caller may no longer write the space (another space became active, the account was deleted):
 * it is checked once the lock is granted and again first thing in the transaction, so a write that waited for the lock
 * while the owner changed is refused with its error and changes nothing.
 */
export async function writeFenced<T>(
  spaceId: string,
  names: readonly string[],
  epoch: number,
  change: (state: FencedState) => FencedChange<T>,
  allowed: () => void = () => undefined,
): Promise<T> {
  if (!fenceWritable()) throw new FenceError("unsupported");
  const value = await withSpaceLock(spaceId, "shared", async () => {
    allowed();
    const db = await database();
    listWritten(spaceId);
    return transact(db, "readwrite", spaceId, names, (state, { records }) => {
      allowed(); // the owner as of the commit: a throw aborts the transaction
      if (state.epoch !== epoch) throw new FenceError("erased");
      if (state.erase === "started") throw new FenceError("unfinished");
      const out = change(state);
      for (const [name, raw] of Object.entries(out.puts)) {
        if (!names.includes(name)) throw new Error(`Record ${name} was not read in this transaction`);
        if (raw === null) records.delete([spaceId, name]);
        else records.put(raw, [spaceId, name]);
      }
      return out.value;
    });
  });
  announce(spaceId);
  return value;
}

/**
 * Runs an erase of the space's device data inside the fence: the exclusive lock (waits for running writes, at most
 * FENCE_LOCK_TIMEOUT_MS, then `busy`), the commit point (epoch + 1, «started», fenced records deleted, durable), the
 * caller's erase, then «done». A failure anywhere rejects: the erase is never reported finished before it finished, and
 * repeating it is safe. Without Web Locks the commit point still runs (nothing fenced can be written without them).
 * Without IndexedDB the erase runs only for a space this device never wrote fenced records for; for a listed one (or when
 * the list is unreadable) it is refused (`unavailable`) before anything is changed, since its records cannot be reached.
 *
 * `allowed` throws when the erase must not run (for example the space became the active one). It is checked before
 * waiting for the lock and again inside the commit transaction, before anything is changed: a refusal rejects with its
 * error and leaves the fenced records, the epoch and the erase state as they were, and the caller's erase never runs.
 */
export async function eraseFenced<T>(spaceId: string, erase: () => Promise<T>, allowed: () => void = () => undefined): Promise<T> {
  const { idb, locks } = deps();
  allowed();
  const run = async () => {
    if (idb) {
      const db = await database();
      await transact(db, "readwrite", spaceId, [], (state, { spaces, records }) => {
        allowed(); // a throw aborts the transaction: nothing is changed
        spaces.put({ epoch: state.epoch + 1, erase: "started", at: new Date().toISOString() }, spaceId);
        records.delete(spaceRange(spaceId));
      }, true);
    }
    else {
      allowed();
      if (unreachable(spaceId)) throw new FenceError("unavailable", "IndexedDB is not available: the fenced records of the space cannot be erased");
    }
    announce(spaceId);
    const out = await erase();
    if (idb) {
      const db = await database();
      await transact(db, "readwrite", spaceId, [], (state, { spaces, records }) => {
        spaces.put({ epoch: state.epoch, erase: "done", at: new Date().toISOString() }, spaceId);
        records.delete(spaceRange(spaceId));
      }, true);
      unlistWritten(spaceId);
    }
    announce(spaceId);
    return out;
  };
  return locks ? withSpaceLock(spaceId, "exclusive", run) : run();
}

/**
 * Whether the fence still holds anything of the space: a record, or an erase that stopped after its commit point
 * («started», not repeated to «done»). Rejects when the database cannot be opened or read (for example a newer version
 * of the database this code cannot open): an unreadable fence is never taken for an empty one. Without IndexedDB: false
 * only for a space this device never wrote fenced records for; otherwise it rejects (`unavailable`).
 */
export async function fenceHolds(spaceId: string): Promise<boolean> {
  if (!deps().idb) {
    if (unreachable(spaceId)) throw new FenceError("unavailable", "IndexedDB is not available: the fenced records of the space cannot be read");
    return false;
  }
  const db = await database();
  return new Promise<boolean>((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction([SPACES, RECORDS], "readonly");
    } catch (e) {
      reject(new FenceError("unavailable", String(e)));
      return;
    }
    let started = false;
    let count = 0;
    const row = tx.objectStore(SPACES).get(spaceId);
    row.onsuccess = () => {
      started = rowOf(row.result).erase === "started";
    };
    const records = tx.objectStore(RECORDS).count(spaceRange(spaceId));
    records.onsuccess = () => {
      count = records.result;
    };
    tx.oncomplete = () => resolve(started || count > 0);
    tx.onabort = tx.onerror = () => reject(new FenceError("unavailable", String(tx.error)));
  });
}

/* ---------------------------------------------------------------- change notices between tabs */

let channel: BroadcastChannel | null | undefined;
function broadcast(): BroadcastChannel | null {
  if (channel === undefined) channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL) : null;
  return channel;
}

function announce(spaceId: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(LOCAL_EVENT, { detail: spaceId }));
  try {
    broadcast()?.postMessage(spaceId);
  } catch {
    // another tab then sees the change when it reads again (focus, next visit)
  }
}

/** Calls back with the space whose fenced records may have changed, in this tab or another one. */
export function subscribeFence(changed: (spaceId: string) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const local = (e: Event) => changed(String((e as CustomEvent).detail));
  const other = (e: MessageEvent) => changed(String(e.data));
  window.addEventListener(LOCAL_EVENT, local);
  const ch = broadcast();
  ch?.addEventListener("message", other);
  return () => {
    window.removeEventListener(LOCAL_EVENT, local);
    ch?.removeEventListener("message", other);
  };
}
