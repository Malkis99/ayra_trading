/**
 * SYNC-05: the change-feed coordinator step (SYNC-03B, metadata only). Pages are read strictly one after another from
 * the stored cursor; each page is decoded against exactly its request (scope, epoch, `after`, limit) and stored through
 * applyChangesPage — entries' metadata + cursor in ONE fenced transaction, which also refuses a gap or a regression.
 * A page only marks entities stale; it is never treated as a domain payload or as "this entity is synchronised".
 */
import { captureChangesRead, decodeChangesPage, hasMore } from "../changes";
import type { LeaseFence } from "../local/records";
import type { OwnerNow, SyncLocalStore } from "../local/store";
import type { AccountSyncScope } from "../scope";
import type { SyncRuntimeConfig } from "./config";
import { blocked, done, guarded, retry, type StepOutcome } from "./outcome";
import type { FeedResult, SyncTransport } from "./transport";
import { withTimeout, type Timers } from "./timers";

export interface FeedContext {
  readonly store: SyncLocalStore;
  readonly transport: SyncTransport;
  readonly scope: AccountSyncScope;
  readonly now: OwnerNow;
  readonly fence: () => LeaseFence | null;
  readonly signal: AbortSignal;
  readonly timers: Timers;
  readonly config: Pick<SyncRuntimeConfig, "maxPagesPerCycle" | "pageLimit" | "requestTimeoutMs">;
}

const sameOwner = (a: AccountSyncScope, b: AccountSyncScope) => a.project === b.project && a.account === b.account
  && a.dataEpoch === b.dataEpoch && a.authGeneration === b.authGeneration && a.spaceGeneration === b.spaceGeneration;

/** Reads up to maxPagesPerCycle pages. `done(true)` = the bound was reached while the server had more. */
export async function feedCycle(ctx: FeedContext): Promise<StepOutcome> {
  for (let page = 0; page < ctx.config.maxPagesPerCycle; page++) {
    if (ctx.signal.aborted) return { kind: "aborted" };
    const fence = ctx.fence();
    if (!fence) return { kind: "lease_lost" };
    const cursor = await guarded(() => ctx.store.readCursor(ctx.scope));
    if (!cursor.ok) return cursor.outcome;
    let owner;
    try { owner = ctx.now(); } catch { return blocked("owner_changed"); }
    const request = captureChangesRead(owner, cursor.value?.cursor ?? "0", ctx.config.pageLimit);
    if (!request || !sameOwner(request, ctx.scope)) return blocked("owner_changed");
    let result: FeedResult;
    try {
      result = await withTimeout(ctx.timers, ctx.config.requestTimeoutMs, ctx.signal, (signal) => ctx.transport.readChanges(request, signal));
    } catch {
      if (ctx.signal.aborted) return { kind: "aborted" };
      result = { kind: "retry", retryAfterMs: null };
    }
    if (result.kind === "retry") return retry(result.retryAfterMs);
    if (result.kind === "blocked") return blocked(result.reason === "cursor_expired" ? "resnapshot_required" : result.reason);
    const decoded = decodeChangesPage(result.page, request);
    if (!decoded) return blocked("invalid_page");
    const stored = await guarded(() => ctx.store.applyChangesPage(request, decoded, ctx.now, fence));
    if (!stored.ok) return stored.outcome;
    if (!hasMore(decoded)) return done(false);
  }
  return done(true);
}
