/**
 * SYNC-05: change-feed reader over the approved read-only SYNC-03B endpoint GET /api/sync/changes. The fetch function
 * must be passed explicitly (nothing here touches the network on its own). Statuses map strictly onto FeedResult:
 * anything unexpected is a bounded retry, never a guessed page.
 */
import { CHANGES_ERRORS } from "../changes-api";
import { decodeChangesPage, type ChangesReadScope } from "../changes";
import { SYNC_SCHEMA_VERSION } from "../control";
import { SYNC_PROTOCOL_VERSION } from "../scope";
import { parseRetryAfter } from "./retry";
import type { FeedBlockReason, FeedResult } from "./transport";

export type FetchLike = (url: string, init: { method: "GET"; signal: AbortSignal; credentials: "same-origin"; cache: "no-store"; headers: Record<string, string> }) =>
  Promise<{ status: number; headers: { get(name: string): string | null }; json(): Promise<unknown> }>;

/**
 * The SYNC-03B contract, exactly: a typed machine error counts ONLY with the HTTP status the server pairs it with
 * (tests drive the real handler to keep this table honest). Any other combination — a known code under another status
 * (429 with account_deleted, 500 with epoch_mismatch, …) — is not a server answer and is retried with a bound.
 */
export const CHANGES_CONTRACT: Readonly<Record<string, { readonly status: number; readonly reason: FeedBlockReason }>> = Object.freeze({
  [CHANGES_ERRORS.invalidRequest]: { status: 400, reason: "incompatible_client" },
  [CHANGES_ERRORS.incompatibleClient]: { status: 426, reason: "incompatible_client" },
  [CHANGES_ERRORS.unauthenticated]: { status: 401, reason: "unauthenticated" },
  [CHANGES_ERRORS.notProvisioned]: { status: 404, reason: "control_not_provisioned" },
  [CHANGES_ERRORS.epochMismatch]: { status: 409, reason: "epoch_mismatch" },
  [CHANGES_ERRORS.lifecycleBlocked]: { status: 409, reason: "lifecycle_blocked" },
  [CHANGES_ERRORS.cursorAhead]: { status: 409, reason: "cursor_ahead" },
  [CHANGES_ERRORS.cursorExpired]: { status: 410, reason: "cursor_expired" },
  [CHANGES_ERRORS.accountDeleted]: { status: 410, reason: "account_deleted" },
});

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
    const transient: FeedResult = { kind: "retry", retryAfterMs };
    // only a JSON body can be a server answer (a proxy or captive portal answers HTML, or nothing)
    if (!/json/i.test(res.headers.get("Content-Type") ?? "")) return transient;
    let body: unknown;
    try { body = await res.json(); } catch { return transient; }
    // 200 counts only as a valid page for exactly THIS request; anything else is not a server result (never a guessed page)
    if (res.status === 200) {
      const page = decodeChangesPage(body, request);
      const mine = page !== null && page.account === request.account && page.project === request.project && page.dataEpoch === request.dataEpoch;
      return mine ? { kind: "page", page: body } : transient;
    }
    const code = body && typeof body === "object" && typeof (body as { error?: unknown }).error === "string" ? (body as { error: string }).error : "";
    const typed = Object.prototype.hasOwnProperty.call(CHANGES_CONTRACT, code) ? CHANGES_CONTRACT[code] : null;
    if (typed && typed.status === res.status) return { kind: "blocked", reason: typed.reason };
    return transient; // 408, 429, 5xx (sync_unavailable), a code under a foreign status, anything unexpected
  };
}
