/**
 * SYNC-05: the delivery lease inside the sync database. Every function runs INSIDE a caller's IndexedDB transaction
 * (which must include the `leases` store), so "I still hold the lease" and the write it protects commit together:
 * a stale leader (closed, hung, superseded) can never claim a command or move the cursor after another tab took over.
 *
 * Liveness is judged by the caller with its own monotonic clock (see lib/sync/runtime/leadership.ts); this module never
 * reads a clock to decide anything. Correctness of delivery still rests on server idempotency, not on the lease.
 */
import { decodeLease, RECORD_VERSION, type LeaseFence, type LeaseRecord } from "./records";
import { idbGet, idbPut, STORE, SyncStoreError } from "./schema";

/** What a candidate saw when it decided the lease is stale: it may take over only if nothing moved since. */
export interface LeaseObservation {
  readonly token: number;
  readonly beat: number;
}

export async function readLeaseTx(tx: IDBTransaction, project: string, account: string): Promise<LeaseRecord | null> {
  const raw = await idbGet(tx.objectStore(STORE.leases), [project, account]);
  if (raw === undefined) return null;
  const row = decodeLease(raw);
  if (!row) throw new SyncStoreError("corrupt", "Corrupt lease record");
  return row;
}
/** The fence still holds: same holder, same token. Otherwise the write that relies on it is refused (`lease_lost`). */
export async function requireFence(tx: IDBTransaction, fence: LeaseFence): Promise<LeaseRecord> {
  const row = await readLeaseTx(tx, fence.project, fence.account);
  if (!row || row.holder !== fence.holder || row.token !== fence.token) throw new SyncStoreError("lease_lost");
  return row;
}

/**
 * Takes the lease when it is free (absent or released), or when it is exactly as the candidate observed it while it
 * judged it stale (`expected`). Already holding it returns the same fence. Anything else: `lease_held`.
 * A damaged lease record is replaced only through an explicit takeover of an observed state, never silently.
 */
export async function acquireLeaseTx(tx: IDBTransaction, project: string, account: string, holder: string,
  expected: LeaseObservation | null, at: number): Promise<LeaseFence> {
  const row = await readLeaseTx(tx, project, account);
  if (row?.holder === holder) return Object.freeze({ project, account, holder, token: row.token });
  const free = !row || row.holder === null;
  const stale = row !== null && expected !== null && row.token === expected.token && row.beat === expected.beat;
  if (!free && !stale) throw new SyncStoreError("lease_held");
  const token = (row?.token ?? 0) + 1;
  if (!Number.isSafeInteger(token)) throw new SyncStoreError("invalid", "Lease token overflow");
  await idbPut(tx.objectStore(STORE.leases), { v: RECORD_VERSION, project, account, holder, token, beat: 0, updatedAt: at } satisfies LeaseRecord);
  return Object.freeze({ project, account, holder, token });
}

/** Heartbeat of the holder (beat + 1); refused when the fence no longer holds. */
export async function renewLeaseTx(tx: IDBTransaction, fence: LeaseFence, at: number): Promise<LeaseRecord> {
  const row = await requireFence(tx, fence);
  const next: LeaseRecord = { ...row, beat: row.beat + 1 >= Number.MAX_SAFE_INTEGER ? 1 : row.beat + 1, updatedAt: at };
  await idbPut(tx.objectStore(STORE.leases), next);
  return next;
}

/** Gives the lease up (holder null, token kept so the next holder is fenced above it). Not holding it: no change. */
export async function releaseLeaseTx(tx: IDBTransaction, fence: LeaseFence, at: number): Promise<boolean> {
  const row = await readLeaseTx(tx, fence.project, fence.account);
  if (!row || row.holder !== fence.holder || row.token !== fence.token) return false;
  await idbPut(tx.objectStore(STORE.leases), { ...row, holder: null, updatedAt: at } satisfies LeaseRecord);
  return true;
}

/** claimId of a fenced claim starts with the lease token: a later leader recognises claims of earlier terms. */
export const fencedClaimId = (fence: LeaseFence, id: string) => `${fence.token}.${id}`;
export function claimTerm(claimId: string | null): number | null {
  const m = claimId === null ? null : /^([0-9]{1,15})\./.exec(claimId);
  return m ? Number(m[1]) : null;
}
