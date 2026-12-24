/**
 * SYNC-05B step 4: what a device does when an account signs in, before the SYNC-05A runtime may start. It asks the server
 * what the account is, asks for provisioning ONLY after the server itself said `new_eligible`, installs the control record
 * into the owner context and binds the local store to its epoch. NOT connected to the product: nothing starts it.
 *
 * IDLE → (OFFLINE | READING ⇄ PROVISIONING ⇄ WAITING) → READY | LEGACY | INACTIVE | BLOCKED | STOPPED (the last five end it).
 * - Unknown is never "new": offline, a timeout or an unreadable answer leads to no provisioning.
 * - The provisioning answer is never applied. Whatever happened to it (confirmed, lost, cut off), the next step reads the
 *   server again and only that read is adopted, so a lost answer and a replay take the same path.
 * - Bound to the owner captured at start(): account, space, project and both generations are re-checked after every wait,
 *   and in the same synchronous step as the installation. A late answer of A changes nothing for B, Guest or a new A.
 * - Local data is never read, uploaded, retired or deleted here. A device bound to ANOTHER epoch ends BLOCKED
 *   epoch_changed with its queue as it was: switching the epoch retires commands, which is a separate decision.
 * - READY means "control known, store bound". It is NOT "synced" or "hydrated": see `coverage`.
 */
import { captureControlRead, controlReplyBelongs, SYNC_SCHEMA_VERSION, type AccountControl, type ControlReadScope } from "../control";
import type { OwnerNow, SyncLocalStore } from "../local/store";
import { syncRuntimeConfig, type SyncRuntimeConfig } from "../runtime/config";
import type { NetworkStatus } from "../runtime/coordinator";
import { guarded, type StopReason } from "../runtime/outcome";
import { retryDelay } from "../runtime/retry";
import { systemMonotonic, systemTimers, withTimeout, type Timers } from "../runtime/timers";
import { captureSyncScope, SYNC_PROTOCOL_VERSION, type ServerCounter, type SyncOwnerContext } from "../scope";
import { decodeBootstrapAnswer, decodeProvisionAnswer, type BootstrapAnswer, type DomainCoverage, type EligibilityStatus } from "./contract";
import type { BootstrapRefusal, BootstrapRequest, BootstrapTransport } from "./transport";

export type BootstrapState = "IDLE" | "OFFLINE" | "READING" | "PROVISIONING" | "WAITING" | "READY" | "LEGACY" | "INACTIVE" | "BLOCKED" | "STOPPED";
/** Why it waits: the server was not reached / could not decide / refused after all / answered from the past; IndexedDB failed. */
export type WaitReason = "network" | "undetermined" | "not_eligible" | "stale_answer" | "storage";
export type BootstrapReason = WaitReason | BootstrapRefusal | StopReason | "install_failed";

export interface BootstrapStatus {
  readonly state: BootstrapState;
  readonly reason: BootstrapReason | null;
  /** the server's last verdict for this owner; null = not known (never "new") */
  readonly eligibility: EligibilityStatus | null;
  /** the server's own reason code (a legacy trace, an undetermined cause, a lifecycle) */
  readonly detail: string | null;
  /** only in READY */
  readonly head: ServerCounter | null;
  readonly coverage: readonly DomainCoverage[] | null;
  readonly nextRunInMs: number | null;
}

export interface BootstrapOptions {
  readonly store: Pick<SyncLocalStore, "bindAccount">;
  /** required: there is no default network transport */
  readonly transport: BootstrapTransport;
  readonly now: OwnerNow;
  /** Puts dataEpoch, controlRevision and lifecycle into the owner context, all three at once and synchronously. */
  readonly install: (control: Readonly<AccountControl>) => void;
  /** requestTimeoutMs, backoff* and retryAfterMaxMs are used; the last one is also the period of an `undetermined` re-check */
  readonly config?: Partial<SyncRuntimeConfig>;
  readonly timers?: Timers;
  readonly monotonic?: () => number;
  readonly random?: () => number;
  readonly network?: NetworkStatus;
  readonly onState?: (status: BootstrapStatus) => void;
}

const ALWAYS_ONLINE: NetworkStatus = { isOnline: () => true, subscribe: () => () => undefined };
const TRANSIENT = Object.freeze({ kind: "retry", retryAfterMs: null } as const);
const sameOwner = (a: ControlReadScope, b: ControlReadScope) => a.project === b.project && a.account === b.account && a.space === b.space
  && a.authGeneration === b.authGeneration && a.spaceGeneration === b.spaceGeneration;

export class SyncBootstrapCoordinator {
  private readonly config: SyncRuntimeConfig;
  private readonly timers: Timers;
  private readonly monotonic: () => number;
  private readonly random: () => number;
  private readonly network: NetworkStatus;
  private owner: ControlReadScope | null = null;
  private view: Omit<BootstrapStatus, "nextRunInMs"> = { state: "IDLE", reason: null, eligibility: null, detail: null, head: null, coverage: null };
  private started = false;
  private terminal = false;
  private timer: unknown = null;
  private nextRunAt: number | null = null;
  private cycle: Promise<void> | null = null;
  private rerun = false;
  private cycleAbort: AbortController | null = null;
  private unsubscribe: (() => void) | null = null;
  private failures = 0;
  private wait: { readonly until: number; readonly reason: WaitReason } | null = null;
  /** a provisioning this instance saw confirmed: a later read may know neither an older epoch nor an older revision */
  private confirmed: { readonly dataEpoch: ServerCounter; readonly controlRevision: ServerCounter } | null = null;

  constructor(private readonly options: BootstrapOptions) {
    if (!options.transport) throw new TypeError("SyncBootstrapCoordinator needs an explicit transport");
    this.config = syncRuntimeConfig(options.config);
    this.timers = options.timers ?? systemTimers;
    this.monotonic = options.monotonic ?? systemMonotonic;
    this.random = options.random ?? Math.random;
    this.network = options.network ?? ALWAYS_ONLINE;
  }

  /** Starts once; an instance that ended is never restarted (create a new one). */
  start(): void {
    if (this.started || this.terminal) return;
    this.started = true;
    const now = this.readOwner();
    this.owner = now && captureControlRead(now);
    if (!this.owner) { this.finish("BLOCKED", "no_scope"); return; } // a guest has no server account
    if (now!.lifecycle === "deleted") { this.finish("BLOCKED", "account_deleted"); return; }
    this.unsubscribe = this.network.subscribe(() => this.onNetwork());
    this.schedule(0);
  }

  /** Ends it: no timer, no subscription, no request, no installation afterwards. */
  async stop(): Promise<void> {
    if (!this.terminal) this.finish("STOPPED", "stopped");
    await this.cycle;
  }

  /** A hint (sign-out, account switch, focus): checks the owner at once; a running wait (Retry-After) is not shortened. */
  kick(): void {
    if (!this.started || this.terminal) return;
    if (!this.request()) { this.finish("STOPPED", "owner_changed"); return; }
    if (this.view.state === "WAITING" && this.timer !== null && this.network.isOnline()) return; // its timer is already the right one
    this.schedule(0);
  }

  status(): BootstrapStatus {
    return Object.freeze({ ...this.view, nextRunInMs: this.nextRunAt === null ? null : Math.max(0, Math.round(this.nextRunAt - this.monotonic())) });
  }

  private onNetwork(): void {
    if (this.terminal) return;
    if (!this.network.isOnline()) this.cycleAbort?.abort();
    this.kick();
  }

  private readOwner(): SyncOwnerContext | null {
    try { return this.options.now(); } catch { return null; }
  }
  /** The control read of the owner as it is now, or null when it is no longer the owner this instance was started for. */
  private request(): ControlReadScope | null {
    const now = this.readOwner(), current = now && captureControlRead(now);
    return current && this.owner && sameOwner(current, this.owner) ? current : null;
  }

  private setView(state: BootstrapState, reason: BootstrapReason | null = null, more: Partial<BootstrapStatus> = {}) {
    const { eligibility, detail, head, coverage } = { ...this.view, ...more };
    const next = { state, reason, eligibility, detail, head, coverage };
    if ((Object.keys(next) as Array<keyof typeof next>).every((k) => this.view[k] === next[k])) return;
    this.view = next;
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
      .catch(() => this.later("storage")) // nothing here is expected to throw; if it does, retry within the bounds
      .finally(() => {
        this.cycle = null;
        this.cycleAbort = null;
        if (this.rerun && !this.terminal) { this.rerun = false; this.schedule(0); }
      });
    return this.cycle;
  }

  /** Bounded backoff; `atLeastMs` is a server Retry-After or the re-check period (both capped by retryAfterMaxMs). */
  private later(reason: WaitReason, atLeastMs: number | null = null) {
    if (this.terminal) return;
    this.failures++;
    const ms = retryDelay(this.failures, atLeastMs, this.config, this.random);
    this.wait = { until: this.monotonic() + ms, reason };
    this.setView("WAITING", reason);
    this.schedule(ms);
  }

  /** One request with a time limit. A thrown error, a timeout and an abort all mean: the result is unknown. */
  private async ask<T>(signal: AbortSignal, send: (request: BootstrapRequest, signal: AbortSignal) => Promise<T>): Promise<T | typeof TRANSIENT> {
    const request: BootstrapRequest = Object.freeze({ project: this.owner!.project, protocol: SYNC_PROTOCOL_VERSION, schema: SYNC_SCHEMA_VERSION });
    try { return await withTimeout(this.timers, this.config.requestTimeoutMs, signal, (s) => send(request, s)); } catch { return TRANSIENT; }
  }

  /** After every await: may this step go on? (ended, another owner, or cut off by going offline → no) */
  private goesOn(signal: AbortSignal): boolean {
    if (this.terminal) return false;
    if (!this.request()) { this.finish("STOPPED", "owner_changed"); return false; }
    return !signal.aborted; // offline: onNetwork has scheduled the next step
  }

  private async step(signal: AbortSignal): Promise<void> {
    if (this.terminal) return;
    const request = this.request();
    if (!request) { this.finish("STOPPED", "owner_changed"); return; }
    if (!this.network.isOnline()) { this.setView("OFFLINE"); return; } // the online event continues; no timer meanwhile
    const left = this.wait ? this.wait.until - this.monotonic() : 0;
    if (left > 0) { this.setView("WAITING", this.wait!.reason); this.schedule(left); return; }
    this.wait = null;

    this.setView("READING");
    const read = await this.ask(signal, (r, s) => this.options.transport.readBootstrap(r, s));
    if (!this.goesOn(signal)) return;
    if (read.kind === "retry") { this.later("network", read.retryAfterMs); return; }
    if (read.kind === "blocked") { this.finish("BLOCKED", read.reason); return; }
    const answer = decodeBootstrapAnswer(read.answer);
    if (!answer || answer.account !== request.account || answer.project !== request.project) { this.finish("BLOCKED", "invalid_answer"); return; }

    const { status, reason } = answer.eligibility;
    const verdict = { eligibility: status, detail: reason };
    if (status === "existing") { await this.adopt(request, answer, signal); return; }
    if (status === "blocked") { this.finish("BLOCKED", "account_deleted", verdict); return; }
    // A known control record outranks every sign of legacy or doubt (§8.1, priority 3): "none" now contradicts the server itself.
    if (request.observedRevision !== null || this.confirmed !== null) { this.finish("BLOCKED", "invalid_answer"); return; }
    if (status === "legacy") { this.finish("LEGACY", null, verdict); return; }
    this.setView("READING", null, verdict);
    if (status === "undetermined") { this.later("undetermined", this.config.retryAfterMaxMs); return; }
    await this.provision(signal);
  }

  /** Called in the same synchronous step as the `new_eligible` answer it relies on. */
  private async provision(signal: AbortSignal): Promise<void> {
    this.setView("PROVISIONING");
    if (!this.goesOn(signal)) return; // a state listener may have ended it or switched the account
    const result = await this.ask(signal, (r, s) => this.options.transport.provision(r, s));
    if (!this.goesOn(signal)) return; // cut off: the server may have committed; the next read tells
    switch (result.kind) {
      case "retry": this.later("network", result.retryAfterMs); return;
      case "not_eligible": this.later("not_eligible"); return; // the server changed its mind: read the reason, more slowly each time
      case "blocked": this.finish("BLOCKED", result.reason); return;
      case "answer": {
        const answer = decodeProvisionAnswer(result.answer);
        if (!answer) { this.finish("BLOCKED", "invalid_answer"); return; }
        this.confirmed = { dataEpoch: answer.dataEpoch, controlRevision: answer.controlRevision };
        this.failures = 0;
        this.schedule(0); // the answer names no account: only the next read is adopted
      }
    }
  }

  private async adopt(request: ControlReadScope, answer: Readonly<BootstrapAnswer>, signal: AbortSignal): Promise<void> {
    const control = answer.control!, verdict = { eligibility: answer.eligibility.status, detail: answer.eligibility.reason };
    const older = (now: ServerCounter, then: ServerCounter) => BigInt(now) < BigInt(then); // both come from server sequences that never go back
    if (this.confirmed && (older(control.dataEpoch, this.confirmed.dataEpoch) || older(control.controlRevision, this.confirmed.controlRevision))) { this.finish("BLOCKED", "invalid_answer"); return; }
    const now = this.readOwner()!; // goesOn() has just accepted this owner
    if (!controlReplyBelongs(request, control, now)) {
      // another tab or request installed something newer meanwhile → read again; the same or a newer revision that does not fit is damage
      if (now.controlRevision !== null && BigInt(control.controlRevision) < BigInt(now.controlRevision)) this.later("stale_answer");
      else this.finish("BLOCKED", "invalid_answer");
      return;
    }
    try { this.options.install(control); } catch { this.finish("BLOCKED", "install_failed"); return; }
    if (this.terminal) return; // the installation may stop this instance
    const installed = this.readOwner();
    if (!this.request()) { this.finish("STOPPED", "owner_changed"); return; }
    if (!installed || installed.dataEpoch !== control.dataEpoch || installed.controlRevision !== control.controlRevision
      || installed.lifecycle !== control.lifecycle) { this.finish("BLOCKED", "install_failed"); return; }
    if (control.lifecycle !== "active") { this.finish("INACTIVE", null, verdict); return; }

    const scope = captureSyncScope(installed)!; // same owner, active, with an epoch: checked above
    const bound = await guarded(() => this.options.store.bindAccount(scope, this.options.now));
    if (!this.terminal && !bound.ok && bound.outcome.kind === "blocked") {
      const { reason } = bound.outcome;
      this.finish(reason === "owner_changed" ? "STOPPED" : "BLOCKED", reason);
      return;
    }
    if (!this.goesOn(signal)) return;
    if (!bound.ok) { this.later("storage"); return; }
    const latest = this.readOwner()!;
    if (latest.dataEpoch !== scope.dataEpoch || latest.lifecycle !== "active") { this.later("stale_answer"); return; }
    this.finish("READY", null, { ...verdict, head: answer.head, coverage: answer.coverage });
  }

  private finish(state: "READY" | "LEGACY" | "INACTIVE" | "BLOCKED" | "STOPPED", reason: BootstrapReason | null, more: Partial<BootstrapStatus> = {}) {
    if (this.terminal) return;
    this.terminal = true;
    if (this.timer !== null) this.timers.clearTimeout(this.timer);
    this.timer = null;
    this.nextRunAt = null;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.cycleAbort?.abort();
    this.setView(state, reason, more);
  }
}

export function createSyncBootstrap(options: BootstrapOptions): SyncBootstrapCoordinator {
  return new SyncBootstrapCoordinator(options);
}
