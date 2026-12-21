/**
 * SYNC-05: the isolated sync runtime coordinator of ONE owner scope (project, account, dataEpoch, auth/space generation).
 * NOT connected to the product runtime: nothing starts it, and it never creates a network transport by itself.
 *
 * Lifecycle: start() → IDLE → (OFFLINE | FOLLOWER | LEADER ⇄ SYNCING ⇄ BACKOFF) → BLOCKED | STOPPED.
 * - Exactly one timer is pending at a time (plus the leader's heartbeat timer); stop() clears both, aborts the request
 *   in flight, releases the lease (also one whose acquisition was still committing), and no callback runs afterwards.
 *   Cycles never overlap (single-flight + re-run flag). An instance that was stopped or blocked never creates a resource.
 * - Going offline aborts the cycle's requests at once (their commands become `unknown`, never lost), starts no new
 *   request, and gives the lease back; coming online resumes with the SAME operations (the server replays, no 2nd effect).
 * - A claim left in `sending` by a failed settling write is recovered by the leader between cycles (never while its
 *   request is in flight): see delivery.ts.
 * - Bound to the scope captured at start(): when the live owner context differs (A → Guest → B, a new generation, a
 *   reset, logout) the coordinator stops itself; every store write is ALSO owner-fenced inside its transaction, so a
 *   late step of a stale coordinator cannot write into the new scope.
 * - BLOCKED is terminal for this instance (epoch moved, account deleted, protocol mismatch, corrupt data, …): the owner
 *   side must re-read control / decide / repair and start a new coordinator. Commands are never deleted by it.
 */
import { isLeaseHolder } from "../local/records";
import { newOperationId, type OwnerNow, type SyncLocalStore } from "../local/store";
import { captureSyncScope, type AccountSyncScope } from "../scope";
import { syncRuntimeConfig, type SyncRuntimeConfig } from "./config";
import { deliverCycle, newDeliveryState } from "./delivery";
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

/**
 * Leader identity contract (FIX-10). A fence is (holder, token); a damaged lease may lose the term counter, and only a
 * holder that is NEVER reused keeps an old leader's fence from equalling a new one. So a holder id is: generated per
 * coordinator instance from the CSPRNG (fails closed, no weak fallback), never persisted, never derived from a tab,
 * session, user or time, and never used by a second coordinator of this realm — not even after the first one stopped.
 * `holderId` exists for tests and diagnostics; the product wiring must not pass it.
 */
const USED_HOLDERS = new Set<string>();
function claimHolderId(explicit: string | undefined): string {
  if (explicit !== undefined) {
    if (!isLeaseHolder(explicit)) throw new TypeError("SyncCoordinator holderId must be 8-64 characters of [A-Za-z0-9_-]");
    if (USED_HOLDERS.has(explicit)) throw new TypeError("SyncCoordinator holderId was already used: a leader identity is never reused");
    USED_HOLDERS.add(explicit);
    return explicit;
  }
  for (;;) {
    const id = newOperationId(); // crypto.getRandomValues: throws when unavailable (fail closed)
    if (!USED_HOLDERS.has(id)) { USED_HOLDERS.add(id); return id; }
  }
}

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
  /** tests/diagnostics only: must be unique per instance and is never reusable (see claimHolderId); omit in product wiring */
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
  /** id of the live heartbeat chain (0 = none): a chain whose id is no longer current never reschedules itself */
  private beatChain = 0;
  private beatSeq = 0;
  private nextRunAt: number | null = null;
  private cycle: Promise<void> | null = null;
  private rerun = false;
  private cycleAbort: AbortController | null = null;
  private readonly delivery = newDeliveryState();
  /** a new lease term (or a failed settle) needs the orphaned `sending` claims recovered; cleared only when that succeeded */
  private recovery = false;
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
    this.holder = claimHolderId(options.holderId);
  }

  /** Starts once; a second call is a no-op (also after stop: create a new coordinator instead). */
  start(): void {
    if (this.started || this.terminal) return; // a stopped or blocked instance never builds anything again
    this.started = true;
    let owner;
    try { owner = this.options.now(); } catch { owner = null; }
    const scope = owner && owner.lifecycle === "active" ? captureSyncScope(owner) : null;
    if (!scope) { this.finish("BLOCKED", "no_scope"); return; }
    this.scope = scope;
    this.lease = new LeaseKeeper(this.options.store, scope, this.holder, this.options.now, this.monotonic, this.config);
    this.unsubscribe = this.network.subscribe(() => this.onNetwork());
    this.schedule(0);
  }

  /** Stops for good: no timer, no request, no write afterwards; the lease is released. */
  async stop(): Promise<void> {
    if (!this.terminal) this.finish("STOPPED", "stopped");
    await this.cycle;
    await this.releasing;
    await this.lease?.release(); // idempotent: gives back a lease that was committed while the cycle was winding down
  }

  /** A hint (reconnect, focus, a local commit): run as soon as possible, never concurrently. */
  kick(): void {
    if (!this.started || this.terminal) return;
    if (!this.ownerStill()) { this.finish("STOPPED", "owner_changed"); return; } // aborts a request in flight at once
    this.schedule(0);
  }

  /** online/offline: going offline aborts the requests of the running cycle at once; either way a new step follows. */
  private onNetwork(): void {
    if (!this.started || this.terminal) return;
    if (!this.network.isOnline()) this.cycleAbort?.abort();
    this.kick();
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
    const abort = new AbortController();
    this.cycleAbort = abort;
    this.cycle = this.step(abort.signal)
      .catch((e) => this.apply(fromStoreError(e)))
      .finally(() => {
        this.cycle = null;
        if (this.cycleAbort === abort) this.cycleAbort = null;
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

  private async step(signal: AbortSignal): Promise<void> {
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
    if (this.terminal || signal.aborted) return; // stopped or went offline meanwhile: the next step decides what to do
    if (role === "follower") { this.stopBeat(); this.setState("FOLLOWER"); this.schedule(this.config.leaseCheckMs); return; }
    this.startBeat();
    const waitMs = this.backoffUntil === null ? 0 : this.backoffUntil - this.monotonic();
    if (waitMs > 0) { this.setState("BACKOFF"); this.schedule(waitMs); return; }
    this.setState("SYNCING");
    await this.work(signal);
  }

  private async work(signal: AbortSignal): Promise<void> {
    const scope = this.scope!, lease = this.lease!, { store, transport, now } = this.options;
    const fence = () => lease.current();
    if (lease.takeFreshTerm()) this.recovery = true;
    if (this.recovery || this.delivery.dirty) {
      // every `sending` claim that is not one of OUR requests in flight is orphaned (dead leader, failed settle): back to
      // `unknown`, resent later with the same operation. Cycles never overlap, so nothing live is taken over.
      const f = fence();
      if (!f) { this.apply({ kind: "lease_lost" }); return; }
      const r = await guarded(() => store.recoverInterrupted(scope, this.config.recoverAfterMs, now, f, this.delivery.inFlight));
      if (!r.ok) { this.apply(r.outcome); return; } // still flagged: the next cycle retries it
      this.recovery = false;
      this.delivery.dirty = false;
    }
    if (signal.aborted) return;
    const common = { store, transport, scope, now, fence, signal, timers: this.timers, config: this.config };
    const feed = await feedCycle(common);
    if (feed.kind !== "done") { this.apply(feed); return; }
    const delivery = await deliverCycle({ ...common, state: this.delivery, ownerCurrent: () => this.ownerStill() });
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
        // going offline is not a server failure: no backoff, the next step gives the lease back at once
        if (!this.network.isOnline()) { this.schedule(0); return; }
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

  /**
   * One heartbeat chain at a time. A renewal can still be in flight when the chain is stopped (offline, lost lease, stop)
   * and even when a NEW chain has started (back online): the old chain then finds its id no longer current and ends, so a
   * stopped heartbeat is never recreated and two timer chains never coexist.
   */
  private startBeat() {
    if (this.beatChain !== 0 || this.terminal) return;
    const id = ++this.beatSeq;
    this.beatChain = id;
    const current = () => this.beatChain === id && !this.terminal;
    const beat = () => {
      this.beatTimer = this.timers.setTimeout(async () => {
        this.beatTimer = null;
        if (!current()) return;
        if (!this.ownerStill()) { this.finish("STOPPED", "owner_changed"); return; } // also during a long request
        const ok = await this.lease?.heartbeat().catch(() => true); // a damaged record is reported by the next tick
        if (!current()) return; // stopped, or replaced by a newer chain, while the renewal was in flight
        if (ok === false) { this.beatChain = 0; this.kick(); return; } // lost: the next step becomes FOLLOWER
        beat();
      }, this.config.leaseRenewMs);
    };
    beat();
  }
  private stopBeat() {
    if (this.beatTimer !== null) this.timers.clearTimeout(this.beatTimer);
    this.beatTimer = null;
    this.beatChain = 0;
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
    this.cycleAbort?.abort();
    this.lease?.close(); // an acquisition still in progress gives its lease back as soon as it lands
    this.releasing = this.lease ? this.lease.release() : Promise.resolve();
    this.setState(state, reason);
  }
}

export function createSyncCoordinator(options: CoordinatorOptions): SyncCoordinator {
  return new SyncCoordinator(options);
}
