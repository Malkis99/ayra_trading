/**
 * SYNC-05: the outbox delivery engine (one leader cycle). Uses ONLY the SYNC-04 outbox transitions:
 *
 *   claimNext (fenced; `sending` is committed BEFORE the request) → transport.send(stored immutable fields)
 *     answer   → recordAnswer   (receipt + state + server metadata in one transaction; applied | conflict | replay)
 *     refused  → recordRejection (terminal for this command; needs a decision)
 *     blocked  → markSendUnknown + stop the coordinator (account-level: epoch/lifecycle/deletion/protocol)
 *     retry / network error / timeout / abort → markSendUnknown (same operationId/hash/wire next time) + backoff
 *
 * Never: a new operationId, a re-hash, a changed expectedRevision or intent, a deleted unconfirmed command.
 * A crash between "answer received" and "recordAnswer committed" leaves `sending`; the next leader recovers it to
 * `unknown` and resends the same operation; the server's idempotency answers with a replay of the stored result.
 *
 * Parallel workers: every worker's outcome is kept and folded with mergeOutcome (blocked > lease_lost > retry > aborted
 * > done), so the result never depends on which request finished first. A terminal outcome (blocked, lease_lost) stops
 * new claims and aborts the sibling requests; a transient one stops new claims only.
 * Admission (FIX-08): between "claimNext committed" and the request there is an asynchronous window. Right before every
 * send ONE read-only transaction (store.confirmSendable) confirms the owner scope, the account's epoch (a reset/switch
 * in another tab retires the claim), the stored lease (holder + term) and that the command still is this very claim; the
 * code then continues synchronously — signal live, owner context unchanged, the keeper still holds the SAME fence on its
 * own monotonic clock — and calls transport.send in that same synchronous stretch (no await in between). Otherwise nothing
 * is sent and the claim is parked as `unknown` (or left `sending` when the owner fence even forbids that write).
 * Residual risk: a stored-lease read cannot be atomic with a network send, so another tab may take the lease right after
 * it; that window is covered only by server idempotency (same operationId/hash -> replay, one domain effect).
 * Liveness: the claims this leader has in flight are tracked; when a settling write fails (the command stays `sending`)
 * the state is marked dirty and the coordinator recovers every claim that is NOT in flight before the next cycle.
 */
import { decodeCommandAnswer } from "../receipt";
import type { LeaseFence, OutboxRecord } from "../local/records";
import type { OwnerNow, SyncLocalStore } from "../local/store";
import type { AccountSyncScope } from "../scope";
import type { SyncRuntimeConfig } from "./config";
import { blocked, done, guarded, isTerminal, mergeOutcome, retry, type StepOutcome } from "./outcome";
import type { OutgoingCommand, SendResult, SyncTransport } from "./transport";
import { withTimeout, type Timers } from "./timers";

/** What the leader knows about its own claims (shared by the delivery cycles of one coordinator). */
export interface DeliveryState {
  /** claimIds of requests that are being sent right now */
  readonly inFlight: Set<string>;
  /** a settling write failed: some `sending` claims may be orphaned and need recovery */
  dirty: boolean;
}
export const newDeliveryState = (): DeliveryState => ({ inFlight: new Set(), dirty: false });

export interface DeliveryContext {
  readonly store: SyncLocalStore;
  readonly transport: SyncTransport;
  readonly scope: AccountSyncScope;
  readonly now: OwnerNow;
  /** the current fence, or null when the lease is no longer held (checked before every claim) */
  readonly fence: () => LeaseFence | null;
  /** the live owner is still exactly this scope (read synchronously, right before a send) */
  readonly ownerCurrent: () => boolean;
  readonly signal: AbortSignal;
  readonly timers: Timers;
  readonly config: Pick<SyncRuntimeConfig, "maxSendsPerCycle" | "maxInFlight" | "requestTimeoutMs">;
  readonly state: DeliveryState;
}

const outgoing = (c: OutboxRecord): OutgoingCommand => Object.freeze({
  project: c.project, account: c.account, dataEpoch: c.dataEpoch, operationId: c.operationId, domain: c.domain, kind: c.kind,
  entityId: c.entityId, action: c.action, expectedRevision: c.expectedRevision, hashVersion: c.hashVersion, requestHash: c.requestHash,
  wire: c.wire, attempt: c.attempts,
});

/** Delivers up to maxSendsPerCycle commands with at most maxInFlight concurrent requests. */
export async function deliverCycle(ctx: DeliveryContext): Promise<StepOutcome> {
  const cycle = new AbortController(); // aborts the siblings of a terminal result (and follows the coordinator's signal)
  const follow = () => cycle.abort();
  if (ctx.signal.aborted) cycle.abort(); else ctx.signal.addEventListener("abort", follow, { once: true });
  const inner: DeliveryContext = { ...ctx, signal: cycle.signal };
  let budget = ctx.config.maxSendsPerCycle;
  let stopped = false;
  let exhausted = false;
  const results: StepOutcome[] = [];
  const worker = async () => {
    while (!stopped) {
      if (budget <= 0) { exhausted = true; return; }
      budget--;
      const r = await deliverOne(inner);
      if (r.kind === "done" && !r.more) return; // nothing deliverable now
      if (r.kind === "done") continue;
      results.push(r);
      stopped = true; // no new claims after any non-done result
      if (isTerminal(r)) cycle.abort();
      return;
    }
  };
  try {
    await Promise.all(Array.from({ length: ctx.config.maxInFlight }, worker));
  } finally {
    ctx.signal.removeEventListener("abort", follow);
  }
  return results.reduce(mergeOutcome, done(exhausted));
}

/** One command: claim → send → record. `done(true)` = one was settled or parked; `done(false)` = none deliverable. */
export async function deliverOne(ctx: DeliveryContext): Promise<StepOutcome> {
  if (ctx.signal.aborted) return { kind: "aborted" };
  const fence = ctx.fence();
  if (!fence) return { kind: "lease_lost" };
  const claimed = await guarded(() => ctx.store.claimNext(ctx.scope, ctx.now, fence));
  if (!claimed.ok) return claimed.outcome;
  const c = claimed.value;
  if (!c) return done(false);
  ctx.state.inFlight.add(c.claimId!);
  try {
    const confirmed = await guarded(() => ctx.store.confirmSendable(ctx.scope, ctx.now, fence, c.operationId, c.claimId!));
    // from here to transport.send everything is synchronous: nothing can change between the last check and the request
    // superseded (taken back by a recovery, or already settled by a receipt): nothing to send and nothing to park, but the
    // cycle is NOT aborted — the worker goes on with the next command, so a live leader never stalls (bounded by the budget)
    if (confirmed.ok && !confirmed.value) return done(true);
    const stale = !confirmed.ok ? confirmed.outcome : staleLocally(ctx, fence);
    if (stale) { await keep(ctx, () => ctx.store.markSendUnknown(ctx.scope, c.operationId, c.claimId!, ctx.now)); return stale; }
    let result: SendResult;
    try {
      result = await withTimeout(ctx.timers, ctx.config.requestTimeoutMs, ctx.signal, (signal) => ctx.transport.send(outgoing(c), signal));
    } catch {
      result = { kind: "retry", retryAfterMs: null }; // network error, timeout or abort: the result is unknown
    }
    return await settle(ctx, c, result);
  } finally {
    ctx.state.inFlight.delete(c.claimId!);
  }
}

/** A failed settling write leaves the claim in `sending`: remember it so the leader recovers it (never a hijack of a live request). */
async function keep<T>(ctx: DeliveryContext, call: () => Promise<T>) {
  const r = await guarded(call);
  if (!r.ok) ctx.state.dirty = true;
  return r;
}

/** The local facts, read synchronously right before the request: signal, owner context, and the keeper's own fence. */
function staleLocally(ctx: DeliveryContext, claimed: LeaseFence): StepOutcome | null {
  if (ctx.signal.aborted) return { kind: "aborted" };
  if (!ctx.ownerCurrent()) return blocked("owner_changed");
  const held = ctx.fence();
  if (!held || held.holder !== claimed.holder || held.token !== claimed.token) return { kind: "lease_lost" };
  return null;
}

async function settle(ctx: DeliveryContext, c: OutboxRecord, result: SendResult): Promise<StepOutcome> {
  const kept = <T>(call: () => Promise<T>) => keep(ctx, call);
  const unknown = () => kept(() => ctx.store.markSendUnknown(ctx.scope, c.operationId, c.claimId!, ctx.now));
  if (ctx.signal.aborted && result.kind === "retry") { await unknown(); return { kind: "aborted" }; }
  switch (result.kind) {
    case "answer": {
      const a = decodeCommandAnswer(result.answer);
      // an answer that is not for exactly this operation/epoch is a protocol fault, not an owner change
      if (!a || a.operationId !== c.operationId || a.dataEpoch !== c.dataEpoch) { await unknown(); return blocked("invalid_answer"); }
      const r = await kept(() => ctx.store.recordAnswer(ctx.scope, c.operationId, a, ctx.now));
      return r.ok ? done(true) : r.outcome;
    }
    case "refused": {
      const r = await kept(() => ctx.store.recordRejection(ctx.scope, c.operationId, c.claimId!, result.code, ctx.now));
      return r.ok ? done(true) : r.outcome;
    }
    case "blocked": {
      await unknown();
      return blocked(result.reason);
    }
    case "retry": {
      const r = await unknown();
      return r.ok ? retry(result.retryAfterMs) : r.outcome;
    }
  }
}
