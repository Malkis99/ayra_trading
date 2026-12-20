/**
 * SYNC-05: multi-tab leadership over the IndexedDB lease (lib/sync/local/lease.ts).
 *
 * - Acquisition and takeover are ONE IndexedDB transaction each (atomic across tabs and connections).
 * - Every holder gets a strictly larger fencing token; fenced writes (claim, recovery, cursor) re-check it in their own
 *   transaction, so a superseded or resumed-after-hang leader writes nothing (split-brain cannot reach the data).
 * - Liveness never compares wall clocks: a follower takes over only after the holder's heartbeat counter has not moved
 *   for leaseTtlMs on the FOLLOWER's monotonic clock; the leader treats itself as expired when its own last successful
 *   heartbeat is leaseTtlMs old on ITS monotonic clock. Changing the system time therefore changes nothing.
 * - A closed or crashed tab simply stops beating; a hung tab is overtaken and fenced out when it resumes.
 */
import type { AccountSyncScope } from "../scope";
import type { LeaseFence } from "../local/records";
import { SyncStoreError } from "../local/schema";
import type { OwnerNow, SyncLocalStore } from "../local/store";
import type { SyncRuntimeConfig } from "./config";

interface Observation { readonly holder: string | null; readonly token: number; readonly beat: number; readonly since: number }

export class LeaseKeeper {
  private fence: LeaseFence | null = null;
  private lastRenewAt = 0;
  private observed: Observation | null = null;
  private freshTerm = false;
  private closed = false;

  constructor(
    private readonly store: SyncLocalStore,
    private readonly scope: AccountSyncScope,
    readonly holder: string,
    private readonly now: OwnerNow,
    private readonly monotonic: () => number,
    private readonly config: Pick<SyncRuntimeConfig, "leaseRenewMs" | "leaseTtlMs">,
  ) {}

  /** Held and not expired on this tab's own monotonic clock. */
  holds(): boolean {
    return this.fence !== null && this.monotonic() - this.lastRenewAt < this.config.leaseTtlMs;
  }
  current(): LeaseFence | null {
    return this.holds() ? this.fence : null;
  }
  /** True once right after a new term was acquired (the leader then recovers claims of earlier terms). */
  takeFreshTerm(): boolean {
    const fresh = this.freshTerm;
    this.freshTerm = false;
    return fresh;
  }

  /** After close() nothing is acquired or renewed any more; a lease that lands afterwards is given back at once. */
  close(): void {
    this.closed = true;
  }

  /** One leadership step: renew when due, or observe and take the lease when free or stale. */
  async tick(): Promise<"leader" | "follower"> {
    if (this.closed) return "follower";
    if (this.fence && !this.holds()) this.fence = null; // expired locally (e.g. this tab was frozen): never act on it
    if (this.fence) {
      if (this.monotonic() - this.lastRenewAt >= this.config.leaseRenewMs) await this.heartbeat();
      return this.fence ? "leader" : "follower";
    }
    const row = await this.store.readLease(this.scope.project, this.scope.account);
    if (this.closed) return "follower"; // stopped while the lease was being read: do not take it
    const at = this.monotonic();
    if (!row || row.holder === null) return this.acquire(null, at);
    // our own record that we no longer hold (it expired locally): taking it over is a NEW term, never the old one again
    if (row.holder === this.holder) return this.acquire({ token: row.token, beat: row.beat }, at);
    const o = this.observed;
    if (!o || o.holder !== row.holder || o.token !== row.token || o.beat !== row.beat) {
      this.observed = { holder: row.holder, token: row.token, beat: row.beat, since: at };
      return "follower";
    }
    return at - o.since >= this.config.leaseTtlMs ? this.acquire({ token: row.token, beat: row.beat }, at) : "follower";
  }

  /** Heartbeat now; losing the lease clears it (the caller stops delivering). */
  async heartbeat(): Promise<boolean> {
    const fence = this.fence;
    if (!fence) return false;
    const startedAt = this.monotonic(); // conservative: the renewal counts from before it was sent
    try {
      await this.store.renewLease(fence);
      if (this.fence === fence) this.lastRenewAt = startedAt;
      return true;
    } catch (e) {
      if (e instanceof SyncStoreError && e.reason === "lease_lost") { if (this.fence === fence) this.fence = null; return false; }
      throw e;
    }
  }

  /** Gives the lease up (best effort; a lost lease is simply forgotten). */
  async release(): Promise<void> {
    const fence = this.fence;
    this.fence = null;
    if (fence) await this.store.releaseLease(fence).catch(() => false);
  }

  /** Forget the lease locally (another holder proved it took over). */
  drop(): void {
    this.fence = null;
  }

  private async acquire(expected: { token: number; beat: number } | null, at: number): Promise<"leader" | "follower"> {
    try {
      const fence = await this.store.acquireLease(this.scope, this.holder, expected, this.now);
      this.fence = fence;
      this.lastRenewAt = at;
      this.observed = null;
      this.freshTerm = true;
      if (this.closed) { await this.release(); return "follower"; } // stopped while the takeover was committing
      return "leader";
    } catch (e) {
      if (e instanceof SyncStoreError && e.reason === "lease_held") { this.observed = null; return "follower"; }
      throw e;
    }
  }
}
