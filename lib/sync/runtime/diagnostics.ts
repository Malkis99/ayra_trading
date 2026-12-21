/**
 * SYNC-05: structured runtime diagnostics. Counts and machine reasons only: never a command's wire/intent, an id list,
 * a token, a lease holder id or any financial value, so the object is safe to log.
 */
import type { CommandState } from "../local/records";
import { SyncStoreError } from "../local/schema";
import type { SyncLocalStore } from "../local/store";
import type { AccountSyncScope } from "../scope";
import type { StopReason } from "./outcome";

export type CoordinatorState = "IDLE" | "OFFLINE" | "FOLLOWER" | "LEADER" | "SYNCING" | "BACKOFF" | "BLOCKED" | "STOPPED";

export interface CoordinatorStatus {
  readonly state: CoordinatorState;
  /** why it is BLOCKED/STOPPED (null otherwise) */
  readonly reason: StopReason | null;
  readonly leader: boolean;
  readonly consecutiveFailures: number;
  readonly nextRunInMs: number | null;
}

export interface SyncDiagnostics extends CoordinatorStatus {
  /** commands of the scope's epoch by state */
  readonly queue: Readonly<Record<CommandState, number>> | null;
  /** commands of older epochs (retired/abandoned, never sent in this epoch) */
  readonly otherEpochs: number | null;
  /** damaged outbox records (incl. a wrong stored hash) and quarantined records of this owner */
  readonly corrupt: number | null;
  readonly quarantined: number | null;
  /** the feed position is known (the value itself is a server counter, safe) */
  readonly cursor: string | null;
  /** something may still reach the server: pending, sending or unknown commands */
  readonly unfinished: boolean | null;
  /** the store could not be read (machine reason) */
  readonly storeError: string | null;
}

const EMPTY: Record<CommandState, number> = { pending: 0, sending: 0, unknown: 0, applied: 0, conflict: 0, rejected: 0, retired: 0, abandoned: 0 };

export async function readDiagnostics(store: SyncLocalStore, scope: AccountSyncScope | null, status: CoordinatorStatus): Promise<SyncDiagnostics> {
  const none = { queue: null, otherEpochs: null, corrupt: null, quarantined: null, cursor: null, unfinished: null };
  if (!scope) return Object.freeze({ ...status, ...none, storeError: null });
  try {
    const view = await store.readQueue(scope);
    const queue = { ...EMPTY };
    for (const c of view.commands) queue[c.state]++;
    const quarantined = (await store.readQuarantine(scope.project, scope.account)).length;
    const cursor = (await store.readCursor(scope))?.cursor ?? null;
    return Object.freeze({
      ...status, queue: Object.freeze(queue), otherEpochs: view.otherEpochs.length, corrupt: view.corrupt, quarantined, cursor,
      unfinished: queue.pending + queue.sending + queue.unknown > 0, storeError: null,
    });
  } catch (e) {
    return Object.freeze({ ...status, ...none, storeError: e instanceof SyncStoreError ? e.reason : "unavailable" });
  }
}
