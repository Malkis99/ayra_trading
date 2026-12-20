/**
 * SYNC-05: the network seam of the sync runtime. The runtime NEVER creates a network transport by itself: the caller
 * must pass one explicitly. There is no approved public write RPC yet (JOURNAL-02 is the first), so command delivery
 * has only test adapters; the change feed may use the approved read-only SYNC-03B GET (see http-changes.ts).
 *
 * Results are typed so the engine never guesses: an answer is decoded and validated by the local store; a transient
 * failure is retried with the SAME operationId/hash/wire; a terminal per-command refusal needs a decision; an
 * account-level refusal stops the coordinator (BLOCKED) with the command kept, untouched, for later.
 */
import type { ChangesReadScope } from "../changes";
import type { CommandAction } from "../request-hash";
import type { ServerCounter } from "../scope";

/** Exactly the immutable fields of a stored command (never rebuilt, never re-hashed). */
export interface OutgoingCommand {
  readonly project: string;
  readonly account: string;
  readonly dataEpoch: ServerCounter;
  readonly operationId: string;
  readonly domain: string;
  readonly kind: string;
  readonly entityId: string;
  readonly action: CommandAction;
  readonly expectedRevision: ServerCounter | null;
  readonly hashVersion: number;
  readonly requestHash: string;
  readonly wire: string;
  /** the delivery attempt number (1 = first), for the transport's own diagnostics */
  readonly attempt: number;
}

/** Account-level conditions: the coordinator stops; nothing is rejected or deleted. */
export type BlockReason =
  | "epoch_mismatch" | "lifecycle_blocked" | "account_deleted" | "incompatible_client" | "unauthenticated" | "control_not_provisioned";
/** Per-command terminal refusals of the server (recorded on the command; never retried automatically). */
export type CommandRefusal = "invalid_request" | "hash_mismatch";

export type SendResult =
  | { readonly kind: "answer"; readonly answer: unknown }
  | { readonly kind: "refused"; readonly code: CommandRefusal }
  | { readonly kind: "blocked"; readonly reason: BlockReason }
  /** network error, timeout, 5xx, 429: the result is unknown; retried later with the same operation */
  | { readonly kind: "retry"; readonly retryAfterMs: number | null };

export type FeedBlockReason = BlockReason | "cursor_ahead" | "cursor_expired";
export type FeedResult =
  | { readonly kind: "page"; readonly page: unknown }
  | { readonly kind: "blocked"; readonly reason: FeedBlockReason }
  | { readonly kind: "retry"; readonly retryAfterMs: number | null };

export interface SyncTransport {
  /** One delivery attempt. Must honour `signal` (abort = result unknown). Must not throw for HTTP statuses. */
  send(command: OutgoingCommand, signal: AbortSignal): Promise<SendResult>;
  /** One change-feed page for exactly this request (SYNC-03B). */
  readChanges(request: ChangesReadScope, signal: AbortSignal): Promise<FeedResult>;
}
