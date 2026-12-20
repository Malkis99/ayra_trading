/**
 * SYNC-05: the isolated sync runtime coordinator of ONE owner scope (project, account, dataEpoch, auth/space generation).
 * NOT connected to the product runtime: nothing starts it, and it never creates a network transport by itself.
 *
 * Lifecycle: start() → IDLE → (OFFLINE | FOLLOWER | LEADER ⇄ SYNCING ⇄ BACKOFF) → BLOCKED | STOPPED.
 * - Exactly one timer is pending at a time (plus the leader's heartbeat timer); stop() clears both, aborts the request
 *   in flight, releases the lease, and no callback runs afterwards. Cycles never overlap (single-flight + re-run flag).
 * - Bound to the scope captured at start(): when the live owner context differs (A → Guest → B, a new generation, a
 *   reset, logout) the coordinator stops itself; every store write is ALSO owner-fenced inside its transaction, so a
 *   late step of a stale coordinator cannot write into the new scope.
 * - BLOCKED is terminal for this instance (epoch moved, account deleted, protocol mismatch, corrupt data, …): the owner
 *   side must re-read control / decide / repair and start a new coordinator. Commands are never deleted by it.
 */
import { newOperationId, type OwnerNow, type SyncLocalStore } from "../local/store";
import { captureSyncScope, type AccountSyncScope } from "../scope";
import { syncRuntimeConfig, type SyncRuntimeConfig } from "./config";
import { deliverCycle } from "./delivery";
import { feedCycle } from "./feed";
import { LeaseKeeper } from "./leadership";
import { fromStoreError, guarded, type StepOutcome, type StopReason } from "./outcome";
import { retryDelay } from "./retry";
import { systemMonotonic, systemTimers, type Timers } from "./timers";
import type { SyncTransport } from "./transport";
import { readDiagnostics, type CoordinatorState, type CoordinatorStatus, type SyncDiagnostics } from "./diagnostics";

export interface NetworkStatus {
  isOnline(): boolean;
  /** called on every online/offline change; returns the unsubscribe function */
  subscribe(listener: () => void): () => void;
}
const ALWAYS_ONLINE: NetworkStatus = { isOnline: () => true, subscribe: () => () => undefined };

export interface CoordinatorOptions {
  readonly store: SyncLocalStore;
  /** required: there is no default network transport */
  readonly transport: SyncTransport;
  readonly now: OwnerNow;
  readonly config?: Partial<SyncRuntimeConfig>;
  readonly timers?: Timers;
  readonly monotonic?: () => number;
  readonly random?: () => number;
  readonly network?: NetworkStatus;
  readonly holderId?: string;
  readonly onState?: (status: CoordinatorStatus) => void;
}

const sameScope = (a: AccountSyncScope, b: AccountSyncScope) => a.project === b.project && a.account === b.account
  && a.dataEpoch === b.dataEpoch && a.authGeneration === b.authGeneration && a.spaceGeneration === b.spaceGeneration;

export class SyncCoordinator {
  readonly config: SyncRuntimeConfig;
  private readonly timers: Timers;
  private readonly monotonic: () => number;
  private readonly random: () => number;
  private readonly network: NetworkStatus;
  private readonly holder: string;
  private scope: AccountSyncScope | null = null;
  private lease: LeaseKeeper | null = null;
  private state: CoordinatorState = "IDLE";
  private reason: StopReason | null = null;
  private started = false;
  private terminal = false;
  private timer: unknown = null;
  private beatTimer: unknown = null;
  private nextRunAt: number | null = null;
  private cycle: Promise<void> | null = null;
  private rerun = false;
  private controller = new AbortController();
  private failures = 0;
  private backoffUntil: number | null = null;
  private unsubscribe: (() => void) | null = null;
  private releasing: Promise<void> = Promise.resolve();

  constructor(private readonly options: CoordinatorOptions) {
    if (!options.transport) throw new TypeError("SyncCoordinator needs an explicit transport");
    this.config = syncRuntimeConfig(options.config);
    this.timers = options.timers ?? systemTimers;
    this.monotonic = options.monotonic ?? systemMonotonic;
    this.random = options.random ?? Math.random;
    this.network = options.network ?? ALWAYS_ONLINE;
    this.holder = options.holderId ?? newOperationId();
  }

  /** Starts once; a second call is a no-op (also after stop: create a new coordinator instead). */
  start(): void {
    if (this.started) return;
    this.started = true;
    let owner;
    try { owner = this.options.now(); } catch { owner = null; }
    const scope = owner && owner.lifecycle === "active" ? captureSyncScope(owner) : null;
    if (!scope) { this.finish("BLOCKED", "no_scope"); return; }
    this.scope = scope;
    this.lease = new LeaseKeeper(this.options.store, scope, this.holder, this.options.now, this.monotonic, this.config);
    this.unsubscribe = this.network.subscribe(() => this.kick());
    this.schedule(0);
  }

  /** Stops for good: no timer, no request, no write afterwards; the lease is released. */
  async stop(): Promise<void> {
    if (!this.terminal) this.finish("STOPPED", "stopped");
    await this.cycle;
    await this.releasing;
  }

  /** A hint (reconnect, focus, a local commit): run as soon as possible, never concurrently. */
  kick(): void {
    if (!this.started || this.terminal) return;
    if (!this.ownerStill()) { this.finish("STOPPED", "owner_changed"); return; } // aborts a request in flight at once
    this.schedule(0);
  }

  status(): CoordinatorStatus {
    return Object.freeze({
      state: this.state, reason: this.reason, leader: this.lease?.holds() ?? false, consecutiveFailures: this.failures,
      nextRunInMs: this.nextRunAt === null ? null : Math.max(0, Math.round(this.nextRunAt - this.monotonic())),
    });
  }

  /** Status + queue/quarantine/cursor counts (no command content, no tokens). */
  diagnostics(): Promise<SyncDiagnostics> {
    return readDiagnostics(this.options.store, this.scope, this.status());
  }

  private setState(state: CoordinatorState, reason: StopReason | null = null) {
    if (this.state === state && this.reason === reason) return;
    this.state = state;
    this.reason = reason;
    this.options.onState?.(this.status());
  }

  private schedule(ms: number) {
    if (this.terminal) return;
    if (this.timer !== null) this.timers.clearTimeout(this.timer);
    this.nextRunAt = this.monotonic() + ms;
    this.timer = this.timers.setTimeout(() => { this.timer = null; this.nextRunAt = null; void this.run(); }, ms);
  }

  private run(): Promise<void> {
    if (this.cycle) { this.rerun = true; return this.cycle; }
    this.cycle = this.step()
      .catch((e) => this.apply(fromStoreError(e)))
      .finally(() => {
        this.cycle = null;
        if (this.rerun && !this.terminal) { this.rerun = false; this.schedule(0); }
      });
    return this.cycle;
  }

  private ownerStill(): boolean {
    let owner;
    try { owner = this.options.now(); } catch { return false; }
    const current = owner.lifecycle === "active" ? captureSyncScope(owner) : null;
    return current !== null && this.scope !== null && sameScope(current, this.scope);
  }

  private async step(): Promise<void> {
    if (this.terminal || !this.scope || !this.lease) return;
    if (!this.ownerStill()) { this.finish("STOPPED", "owner_changed"); return; }
    if (!this.network.isOnline()) {
      this.stopBeat();
      await this.lease.release(); // an offline tab does not hold delivery for the others
      this.setState("OFFLINE");
      this.schedule(this.config.leaseCheckMs);
      return;
    }
    const role = await this.lease.tick();
    if (this.terminal) return;
    if (role === "follower") { this.stopBeat(); this.setState("FOLLOWER"); this.schedule(this.config.leaseCheckMs); return; }
    this.startBeat();
    const waitMs = this.backoffUntil === null ? 0 : this.backoffUntil - this.monotonic();
    if (waitMs > 0) { this.setState("BACKOFF"); this.schedule(waitMs); return; }
    this.setState("SYNCING");
    await this.work();
  }

  private async work(): Promise<void> {
    const scope = this.scope!, lease = this.lease!, { store, transport, now } = this.options;
    const fence = () => lease.current();
    if (lease.takeFreshTerm()) {
      const f = fence();
      const r = f ? await guarded(() => store.recoverInterrupted(scope, this.config.recoverAfterMs, now, f)) : null;
      if (r && !r.ok) { this.apply(r.outcome); return; }
    }
    const common = { store, transport, scope, now, fence, signal: this.controller.signal, timers: this.timers, config: this.config };
    const feed = await feedCycle(common);
    if (feed.kind !== "done") { this.apply(feed); return; }
    const delivery = await deliverCycle(common);
    if (delivery.kind !== "done") { this.apply(delivery); return; }
    this.failures = 0;
    this.backoffUntil = null;
    this.setState("LEADER");
    this.schedule(feed.more || delivery.more ? 0 : this.config.pollMs);
  }

  private apply(outcome: StepOutcome) {
    if (this.terminal) return;
    switch (outcome.kind) {
      case "done": return;
      case "aborted": return;
      case "lease_lost":
        this.lease?.drop();
        this.stopBeat();
        this.setState("FOLLOWER");
        this.schedule(this.config.leaseCheckMs);
        return;
      case "retry": {
        this.failures++;
        const delay = retryDelay(this.failures, outcome.retryAfterMs, this.config, this.random);
        this.backoffUntil = this.monotonic() + delay;
        this.setState("BACKOFF");
        this.schedule(delay);
        return;
      }
      case "blocked":
        this.finish(outcome.reason === "owner_changed" ? "STOPPED" : "BLOCKED", outcome.reason);
    }
  }

  private startBeat() {
    if (this.beatTimer !== null || this.terminal) return;
    const beat = () => {
      this.beatTimer = this.timers.setTimeout(async () => {
        if (!this.ownerStill()) { this.finish("STOPPED", "owner_changed"); return; } // also during a long request
        const ok = await this.lease?.heartbeat().catch(() => true); // a damaged record is reported by the next tick
        if (this.terminal) return;
        if (ok === false) { this.beatTimer = null; this.kick(); return; } // lost: the next step becomes FOLLOWER
        beat();
      }, this.config.leaseRenewMs);
    };
    beat();
  }
  private stopBeat() {
    if (this.beatTimer !== null) this.timers.clearTimeout(this.beatTimer);
    this.beatTimer = null;
  }

  private finish(state: "BLOCKED" | "STOPPED", reason: StopReason) {
    if (this.terminal) return;
    this.terminal = true;
    if (this.timer !== null) this.timers.clearTimeout(this.timer);
    this.timer = null;
    this.nextRunAt = null;
    this.stopBeat();
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.controller.abort();
    this.releasing = this.lease ? this.lease.release() : Promise.resolve();
    this.setState(state, reason);
  }
}

export function createSyncCoordinator(options: CoordinatorOptions): SyncCoordinator {
  return new SyncCoordinator(options);
}
