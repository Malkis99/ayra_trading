/**
 * SYNC-05: change-feed reader over the approved read-only SYNC-03B endpoint GET /api/sync/changes. The fetch function
 * must be passed explicitly (nothing here touches the network on its own). Statuses map strictly onto FeedResult:
 * anything unexpected is a bounded retry, never a guessed page.
 */
import { CHANGES_ERRORS } from "../changes-api";
import type { ChangesReadScope } from "../changes";
import { SYNC_SCHEMA_VERSION } from "../control";
import { SYNC_PROTOCOL_VERSION } from "../scope";
import { parseRetryAfter } from "./retry";
import type { FeedBlockReason, FeedResult } from "./transport";

export type FetchLike = (url: string, init: { method: "GET"; signal: AbortSignal; credentials: "same-origin"; cache: "no-store"; headers: Record<string, string> }) =>
  Promise<{ status: number; headers: { get(name: string): string | null }; json(): Promise<unknown> }>;

const BLOCKING: Record<string, FeedBlockReason> = {
  [CHANGES_ERRORS.invalidRequest]: "incompatible_client",
  [CHANGES_ERRORS.incompatibleClient]: "incompatible_client",
  [CHANGES_ERRORS.unauthenticated]: "unauthenticated",
  [CHANGES_ERRORS.notProvisioned]: "control_not_provisioned",
  [CHANGES_ERRORS.epochMismatch]: "epoch_mismatch",
  [CHANGES_ERRORS.lifecycleBlocked]: "lifecycle_blocked",
  [CHANGES_ERRORS.cursorAhead]: "cursor_ahead",
  [CHANGES_ERRORS.cursorExpired]: "cursor_expired",
  [CHANGES_ERRORS.accountDeleted]: "account_deleted",
};

export function changesUrl(request: ChangesReadScope, base = ""): string {
  const q = new URLSearchParams({ protocol: String(SYNC_PROTOCOL_VERSION), schema: String(SYNC_SCHEMA_VERSION), epoch: request.dataEpoch,
    after: request.after, limit: String(request.limit) });
  return `${base}/api/sync/changes?${q.toString()}`;
}

export function createHttpChangesReader(fetchFn: FetchLike, options: { base?: string; wallClock?: () => number } = {}) {
  const wallClock = options.wallClock ?? (() => Date.now());
  return async function readChanges(request: ChangesReadScope, signal: AbortSignal): Promise<FeedResult> {
    const res = await fetchFn(changesUrl(request, options.base), { method: "GET", signal, credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
    const retryAfterMs = parseRetryAfter(res.headers.get("Retry-After"), wallClock());
    let body: unknown = null;
    try { body = await res.json(); } catch { body = null; }
    if (res.status === 200) return body === null ? { kind: "retry", retryAfterMs } : { kind: "page", page: body };
    const code = body && typeof body === "object" && typeof (body as { error?: unknown }).error === "string" ? (body as { error: string }).error : "";
    const reason = Object.prototype.hasOwnProperty.call(BLOCKING, code) ? BLOCKING[code] : null;
    if (reason && res.status >= 400 && res.status < 500) return { kind: "blocked", reason };
    return { kind: "retry", retryAfterMs }; // 429, 5xx (sync_unavailable), anything unexpected
  };
}
