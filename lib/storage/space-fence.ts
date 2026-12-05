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
 * - **Unknown is not empty.** Only the database itself can tell that a space holds nothing. When it cannot be checked (no
 *   IndexedDB API, an open error, a newer version, a read error, a timeout) the state is unknown: an erase is refused
 *   (`unavailable`) before anything is changed and stays repeatable, and `fenceHolds` rejects. No marker outside the
 *   database stands in for it, since such a marker can be lost on its own. So a browser that never had IndexedDB cannot
 *   erase a space through the fence either (owner decision 2026-12-05).
 * - **Owner.** A write is told who may write (`allowed`): it is checked after the lock is granted and again inside the
 *   transaction, right before the commit, so a write that waited while the tab switched space is refused.
 * - **Deleted account (AC-4a).** Once the server confirmed an account's deletion, its space row is marked `deleted`
 *   (`markFenceDeleted`). The mark is only ever added: nothing clears it, every later row write keeps it (the erase too),
 *   and every fenced write of the space is refused inside its transaction (`deleted`) — for every tab at once, unlike a
 *   localStorage mark. It needs no lock: it only adds a refusal, and the transaction alone orders it against the writes.
 *   It is one of the two stores of the deletion confirmation (lib/storage/account-deletion.ts); it is not data of the
 *   space, so `fenceHolds` does not count it.
 * - **Presence (D7).** A tab holds the space's lock shared for as long as the space is its active one (`holdSpace`, called
 *   by AppStorage.setUserId). An erase takes it exclusive, so it starts only after every tab has left the space — that is,
 *   after each of them has processed the sign-out (a tab leaves an account space only then) — or it is refused at its
 *   limit (`busy`) before anything is changed. Leaving an account space, a tab first reads the space's `deleted` mark
 *   and remembers it (`fenceKnownDeleted`, read by AppStorage.isAccountDeleted), then lets go: so once an erase runs,
 *   every tab that had the account open refuses its late writes into it, even when the localStorage confirmation did not
 *   reach it or could not be written.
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
export type FenceReason = "unsupported" | "busy" | "unavailable" | "erased" | "unfinished" | "deleted";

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
  if (presence) {
    presence.abort.abort();
    presence.release();
  }
  presence = null;
  knownDeleted.clear();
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

interface SpaceRow {
  epoch: number;
  erase: EraseState;
  /** The server confirmed the deletion of this space's account (only ever set, never cleared). */
  deleted: boolean;
}

function rowOf(v: unknown): SpaceRow {
  const o = (v && typeof v === "object" ? v : {}) as Partial<SpaceRow>;
  return {
    epoch: Number.isSafeInteger(o.epoch) && (o.epoch as number) >= 0 ? (o.epoch as number) : 0,
    erase: o.erase === "started" ? "started" : "done",
    deleted: o.deleted === true,
  };
}

/** The stored row: every write keeps the deletion mark (it is never taken back). */
const storedRow = (row: Omit<SpaceRow, "deleted">, deleted: boolean) => ({ ...row, ...(deleted ? { deleted: true } : {}), at: new Date().toISOString() });

export interface FencedState {
  /** Raised by every erase of the space; 0 for a space never erased. */
  epoch: number;
  /** «started» when an erase stopped after its commit point (tab closed, crash) and was not repeated since. */
  erase: EraseState;
  /** The server confirmed the deletion of the space's account: no fenced write is accepted any more. */
  deleted: boolean;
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
    const state: FencedState = { epoch: 0, erase: "done", deleted: false, records: {} };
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
    return transact(db, "readwrite", spaceId, names, (state, { records }) => {
      allowed(); // the owner as of the commit: a throw aborts the transaction
      if (state.epoch !== epoch) throw new FenceError("erased");
      if (state.erase === "started") throw new FenceError("unfinished");
      if (state.deleted) throw new FenceError("deleted");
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
 * When the database cannot be checked (no IndexedDB, it does not open) the erase is refused (`unavailable`) before the
 * caller's erase runs and before anything is changed: whether the space still holds records is unknown.
 *
 * `allowed` throws when the erase must not run (for example the space became the active one). It is checked before
 * waiting for the lock and again inside the commit transaction, before anything is changed: a refusal rejects with its
 * error and leaves the fenced records, the epoch and the erase state as they were, and the caller's erase never runs.
 */
export async function eraseFenced<T>(spaceId: string, erase: () => Promise<T>, allowed: () => void = () => undefined): Promise<T> {
  const { idb, locks } = deps();
  allowed();
  if (!idb) throw new FenceError("unavailable", "IndexedDB is not available: whether the space holds fenced records is unknown");
  const run = async () => {
    const db = await database(); // cannot be opened: refused, nothing changed
    await transact(db, "readwrite", spaceId, [], (state, { spaces, records }) => {
      allowed(); // a throw aborts the transaction: nothing is changed
      spaces.put(storedRow({ epoch: state.epoch + 1, erase: "started" }, state.deleted), spaceId);
      records.delete(spaceRange(spaceId));
    }, true);
    announce(spaceId);
    const out = await erase();
    await transact(await database(), "readwrite", spaceId, [], (state, { spaces, records }) => {
      spaces.put(storedRow({ epoch: state.epoch, erase: "done" }, state.deleted), spaceId);
      records.delete(spaceRange(spaceId));
    }, true);
    announce(spaceId);
    return out;
  };
  return locks ? withSpaceLock(spaceId, "exclusive", run) : run();
}

/**
 * Whether the fence still holds anything of the space: a record, or an erase that stopped after its commit point
 * («started», not repeated to «done»). Read-only: a missing database is not created (it holds nothing). Rejects when the database cannot be opened or read (for example a newer version
 * of the database this code cannot open), and without IndexedDB too: what cannot be checked is never taken for empty.
 */
export async function fenceHolds(spaceId: string): Promise<boolean> {
  const { idb } = deps();
  if (!idb) throw new FenceError("unavailable", "IndexedDB is not available: whether the space holds fenced records is unknown");
  // a check creates nothing: no database means no record (an open that fails rejects, never «none»)
  if (!(await fenceDatabaseExists(idb))) return false;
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

/**
 * AC-4a: marks the space's account deleted on the server (see «Deleted account» above). Only adds the mark, keeps the
 * epoch and the erase state, deletes nothing. Rejects (`unavailable`) when the database cannot be opened or written.
 */
export async function markFenceDeleted(spaceId: string): Promise<void> {
  if (!deps().idb) throw new FenceError("unavailable", "IndexedDB is not available");
  const db = await database();
  await transact(db, "readwrite", spaceId, [], (state, { spaces }) => {
    if (!state.deleted) spaces.put(storedRow({ epoch: state.epoch, erase: state.erase }, true), spaceId);
  }, true);
  announce(spaceId);
}

/** Whether the fence database exists, without creating it (pages that never used it do not get one by being read). */
function fenceDatabaseExists(idb: IDBFactory): Promise<boolean> {
  if (opened.has(idb)) return Promise.resolve(true);
  return new Promise<boolean>((resolve, reject) => {
    // bounded like opening it: a database that does not answer in time is unavailable, never «absent»
    const timer = setTimeout(() => reject(new FenceError("unavailable", "Checking the fence database timed out")), FENCE_OPEN_TIMEOUT_MS);
    const done = <T>(settle: (v: T) => void) => (v: T) => {
      clearTimeout(timer);
      settle(v);
    };
    const ok = done(resolve);
    const fail = done(reject);
    let absent = false;
    let req: IDBOpenDBRequest;
    try {
      req = idb.open(DB_NAME);
    } catch (e) {
      fail(new FenceError("unavailable", String(e)));
      return;
    }
    req.onupgradeneeded = () => {
      absent = true;
      req.transaction?.abort();
    };
    req.onsuccess = () => {
      req.result.close();
      ok(true);
    };
    req.onerror = () => (absent ? ok(false) : fail(new FenceError("unavailable", String(req.error))));
    req.onblocked = () => fail(new FenceError("unavailable", "The fence database is blocked by another tab"));
  });
}

/**
 * AC-4a: every space whose account is marked deleted in the fence (none when the database was never created; it is not
 * created by this). Rejects when the database cannot be read.
 */
export async function fenceDeletedSpaces(): Promise<string[]> {
  const { idb } = deps();
  if (!idb) throw new FenceError("unavailable", "IndexedDB is not available");
  if (!(await fenceDatabaseExists(idb))) return [];
  const db = await database();
  return new Promise<string[]>((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction(SPACES, "readonly");
    } catch (e) {
      reject(new FenceError("unavailable", String(e)));
      return;
    }
    const out: string[] = [];
    const cursor = tx.objectStore(SPACES).openCursor();
    cursor.onsuccess = () => {
      const row = cursor.result;
      if (!row) return;
      if (typeof row.key === "string" && rowOf(row.value).deleted) out.push(row.key);
      row.continue();
    };
    tx.oncomplete = () => resolve(out);
    tx.onabort = tx.onerror = () => reject(new FenceError("unavailable", String(tx.error)));
  });
}

/** Whether an erase or a check failed because the browser's database could not be checked (nothing was changed). */
export const fenceUnavailable = (e: unknown) => e instanceof FenceError && e.reason === "unavailable";

/* ---------------------------------------------------------------- presence of this tab in its active space (D7) */

let presence: { spaceId: string; abort: AbortController; release: () => void } | null = null;
/** Spaces whose fence row this tab has read as `deleted` (only ever added, like the mark itself). */
const knownDeleted = new Set<string>();

/** Whether this tab has read the space's `deleted` mark (synchronous: for the write guards). */
export const fenceKnownDeleted = (spaceId: string) => knownDeleted.has(spaceId);
/** This tab learned (wrote or read) the space's `deleted` mark. */
export function noteFenceDeleted(spaceId: string) {
  knownDeleted.add(spaceId);
}

/** The space this tab currently holds its presence in (tests). */
export const heldSpaceForTests = () => presence?.spaceId ?? null;

/**
 * This tab's active space is now `spaceId` (null: none). The lock of the space left is let go only after its `deleted`
 * mark was read (bounded: an unreadable database lets go without it); the new one is taken shared, without a limit — it
 * waits only behind an erase already running, which is right: the space is being erased.
 */
export function holdSpace(spaceId: string | null) {
  if (presence?.spaceId === spaceId) return;
  const previous = presence;
  presence = null;
  if (previous) void leave(previous);
  const { locks } = deps();
  if (!spaceId || !locks) return;
  const abort = new AbortController();
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  presence = { spaceId, abort, release };
  locks.request(`ayra:space-fence:${spaceId}`, { mode: "shared", signal: abort.signal }, () => held).catch(() => undefined);
}

async function leave(left: { spaceId: string; abort: AbortController; release: () => void }) {
  try {
    const { idb } = deps();
    if (idb && left.spaceId.startsWith("account:") && (await fenceDatabaseExists(idb))) {
      const state = await Promise.race([
        readFenced(left.spaceId, []),
        new Promise<never>((_, reject) => setTimeout(() => reject(new FenceError("unavailable")), FENCE_OPEN_TIMEOUT_MS)),
      ]);
      if (state.deleted) knownDeleted.add(left.spaceId);
    }
  } catch {
    // unreadable: the localStorage confirmation still guards; the erase is not held up by it
  } finally {
    left.abort.abort(); // not granted yet: never granted
    left.release(); // granted: let go
  }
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
