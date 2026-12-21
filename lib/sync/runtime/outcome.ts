/** SYNC-05: the result of one delivery/feed step and the mapping of local-store refusals onto it. */
import { SyncStoreError } from "../local/schema";
import type { FeedBlockReason } from "./transport";

/** Why the coordinator stopped working for its scope (needs a new owner context, a decision, or a repair). */
export type StopReason =
  | Exclude<FeedBlockReason, "cursor_expired"> | "resnapshot_required" | "epoch_changed" | "not_bound" | "corrupt" | "cursor_mismatch"
  | "receipt_mismatch" | "invalid_answer" | "invalid_page" | "owner_changed" | "no_scope" | "stopped" | "lease_exhausted";

export type StepOutcome =
  | { readonly kind: "done"; readonly more: boolean }
  | { readonly kind: "retry"; readonly retryAfterMs: number | null }
  | { readonly kind: "blocked"; readonly reason: StopReason }
  | { readonly kind: "lease_lost" }
  | { readonly kind: "aborted" };

export const done = (more: boolean): StepOutcome => ({ kind: "done", more });
export const retry = (retryAfterMs: number | null = null): StepOutcome => ({ kind: "retry", retryAfterMs });
export const blocked = (reason: StopReason): StepOutcome => ({ kind: "blocked", reason });

/**
 * Several parallel steps ended differently: ONE deterministic outcome, independent of which request finished first.
 * Precedence: blocked (terminal) > lease_lost > retry (the longest Retry-After wins) > aborted > done (`more` is ORed).
 * Among blocked reasons the order of BLOCK_ORDER decides (the owner leaving outranks everything else); unlisted reasons
 * follow, alphabetically. A transient error therefore can never mask a terminal one.
 */
const BLOCK_ORDER: readonly StopReason[] = ["owner_changed", "no_scope", "account_deleted", "epoch_changed", "epoch_mismatch",
  "lifecycle_blocked", "unauthenticated", "not_bound", "corrupt", "lease_exhausted", "cursor_mismatch", "receipt_mismatch", "invalid_answer",
  "invalid_page", "resnapshot_required", "cursor_ahead", "incompatible_client", "control_not_provisioned"];
const RANK: Record<StepOutcome["kind"], number> = { blocked: 4, lease_lost: 3, retry: 2, aborted: 1, done: 0 };
const blockRank = (reason: StopReason) => { const i = BLOCK_ORDER.indexOf(reason); return i < 0 ? BLOCK_ORDER.length : i; };

export function mergeOutcome(a: StepOutcome, b: StepOutcome): StepOutcome {
  if (RANK[a.kind] !== RANK[b.kind]) return RANK[a.kind] > RANK[b.kind] ? a : b;
  if (a.kind === "blocked" && b.kind === "blocked") {
    const d = blockRank(a.reason) - blockRank(b.reason);
    return d < 0 || (d === 0 && a.reason <= b.reason) ? a : b;
  }
  if (a.kind === "retry" && b.kind === "retry") return (a.retryAfterMs ?? -1) >= (b.retryAfterMs ?? -1) ? a : b;
  if (a.kind === "done" && b.kind === "done") return done(a.more || b.more);
  return a;
}
export const isTerminal = (o: StepOutcome) => o.kind === "blocked" || o.kind === "lease_lost";

/** A refusal of the local store → what the coordinator must do. Unknown errors are transient (bounded backoff). */
export function fromStoreError(error: unknown): StepOutcome {
  if (!(error instanceof SyncStoreError)) return retry();
  switch (error.reason) {
    case "lease_lost": case "lease_held": return { kind: "lease_lost" };
    case "owner_changed": return blocked("owner_changed");
    case "deleted": return blocked("account_deleted");
    case "epoch_stale": case "epoch_mismatch": return blocked("epoch_changed");
    case "not_bound": return blocked("not_bound");
    case "corrupt": case "schema_invalid": case "schema_newer": case "immutable": return blocked("corrupt");
    case "cursor_mismatch": return blocked("cursor_mismatch");
    case "lease_exhausted": return blocked("lease_exhausted");
    case "receipt_mismatch": return blocked("receipt_mismatch");
    default: return retry(); // quota, aborted, unavailable, blocked upgrade, transition races: retried later, bounded
  }
}

/** Run a store call; a refusal becomes a StepOutcome instead of an exception. */
export async function guarded<T>(call: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false; outcome: StepOutcome }> {
  try { return { ok: true, value: await call() }; } catch (e) { return { ok: false, outcome: fromStoreError(e) }; }
}
