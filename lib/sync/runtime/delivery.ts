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
 */
import { decodeCommandAnswer } from "../receipt";
import type { LeaseFence, OutboxRecord } from "../local/records";
import type { OwnerNow, SyncLocalStore } from "../local/store";
import type { AccountSyncScope } from "../scope";
import type { SyncRuntimeConfig } from "./config";
import { blocked, done, guarded, retry, type StepOutcome } from "./outcome";
import type { OutgoingCommand, SendResult, SyncTransport } from "./transport";
import { withTimeout, type Timers } from "./timers";

export interface DeliveryContext {
  readonly store: SyncLocalStore;
  readonly transport: SyncTransport;
  readonly scope: AccountSyncScope;
  readonly now: OwnerNow;
  /** the current fence, or null when the lease is no longer held (checked before every claim) */
  readonly fence: () => LeaseFence | null;
  readonly signal: AbortSignal;
  readonly timers: Timers;
  readonly config: Pick<SyncRuntimeConfig, "maxSendsPerCycle" | "maxInFlight" | "requestTimeoutMs">;
}

const outgoing = (c: OutboxRecord): OutgoingCommand => Object.freeze({
  project: c.project, account: c.account, dataEpoch: c.dataEpoch, operationId: c.operationId, domain: c.domain, kind: c.kind,
  entityId: c.entityId, action: c.action, expectedRevision: c.expectedRevision, hashVersion: c.hashVersion, requestHash: c.requestHash,
  wire: c.wire, attempt: c.attempts,
});

/** Delivers up to maxSendsPerCycle commands with at most maxInFlight concurrent requests. */
export async function deliverCycle(ctx: DeliveryContext): Promise<StepOutcome> {
  let budget = ctx.config.maxSendsPerCycle;
  let stop: StepOutcome | null = null;
  let exhausted = false;
  const worker = async () => {
    while (!stop) {
      if (budget <= 0) { exhausted = true; return; }
      budget--;
      const r = await deliverOne(ctx);
      if (r.kind === "done" && !r.more) return; // nothing deliverable now
      if (r.kind !== "done") { stop ??= r; return; }
    }
  };
  await Promise.all(Array.from({ length: ctx.config.maxInFlight }, worker));
  return stop ?? done(exhausted);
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
  let result: SendResult;
  try {
    result = await withTimeout(ctx.timers, ctx.config.requestTimeoutMs, ctx.signal, (signal) => ctx.transport.send(outgoing(c), signal));
  } catch {
    result = { kind: "retry", retryAfterMs: null }; // network error, timeout or abort: the result is unknown
  }
  return settle(ctx, c, result);
}

async function settle(ctx: DeliveryContext, c: OutboxRecord, result: SendResult): Promise<StepOutcome> {
  const unknown = () => guarded(() => ctx.store.markSendUnknown(ctx.scope, c.operationId, c.claimId!, ctx.now));
  if (ctx.signal.aborted && result.kind === "retry") { await unknown(); return { kind: "aborted" }; }
  switch (result.kind) {
    case "answer": {
      const a = decodeCommandAnswer(result.answer);
      // an answer that is not for exactly this operation/epoch is a protocol fault, not an owner change
      if (!a || a.operationId !== c.operationId || a.dataEpoch !== c.dataEpoch) { await unknown(); return blocked("invalid_answer"); }
      const r = await guarded(() => ctx.store.recordAnswer(ctx.scope, c.operationId, a, ctx.now));
      return r.ok ? done(true) : r.outcome;
    }
    case "refused": {
      const r = await guarded(() => ctx.store.recordRejection(ctx.scope, c.operationId, c.claimId!, result.code, ctx.now));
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
