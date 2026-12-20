/**
 * SYNC-04: the outbox state machine. Pure: (record, event) → a new frozen record, or a refusal. There is no implicit
 * transition: every edge is listed below, and nothing else is accepted. Identity, hash, wire, seq and createdAt are
 * copied unchanged by construction (and checked again by the store before it writes).
 *
 *   pending  ──claim──▶ sending ──send_unknown/recover──▶ unknown ──claim──▶ sending   (retry: same operationId/hash/wire)
 *   sending|unknown ──applied──▶ applied            (a valid receipt; terminal)
 *   sending|unknown ──conflict──▶ conflict          (a valid receipt; needs a domain decision)
 *   sending|unknown ──rejected──▶ rejected          (a typed non-retryable refusal; needs a decision)
 *   pending|sending|unknown|conflict|rejected ──retire──▶ retired   (the account moved to a new epoch / was deleted)
 *   conflict|rejected|retired ──abandon──▶ abandoned  (an explicit decision; never automatic)
 *
 * `pending` can never become `applied`: a command is confirmed only by a receipt of a delivery that was recorded first.
 * Only `applied` (which has a receipt) may ever be pruned, and only by an explicit call.
 */
import { IMMUTABLE_COMMAND_FIELDS, type CommandState, type OutboxRecord, type RejectionCode } from "./records";

export type CommandEvent =
  | { readonly type: "claim"; readonly claimId: string; readonly at: number }
  | { readonly type: "send_unknown"; readonly claimId: string; readonly at: number }
  | { readonly type: "recover"; readonly at: number }
  | { readonly type: "applied"; readonly at: number }
  | { readonly type: "conflict"; readonly at: number }
  | { readonly type: "rejected"; readonly claimId: string; readonly code: RejectionCode; readonly at: number }
  | { readonly type: "retire"; readonly at: number }
  | { readonly type: "abandon"; readonly at: number };
export type CommandEventType = CommandEvent["type"];

const EDGES: Readonly<Record<CommandState, Partial<Record<CommandEventType, CommandState>>>> = Object.freeze({
  pending: { claim: "sending", retire: "retired" },
  sending: { send_unknown: "unknown", recover: "unknown", applied: "applied", conflict: "conflict", rejected: "rejected", retire: "retired" },
  unknown: { claim: "sending", applied: "applied", conflict: "conflict", rejected: "rejected", retire: "retired" },
  applied: {},
  conflict: { retire: "retired", abandon: "abandoned" },
  rejected: { retire: "retired", abandon: "abandoned" },
  retired: { abandon: "abandoned" },
  abandoned: {},
});

/** Only an applied command may be pruned (its receipt keeps the operationId reserved); an abandoned one has no receipt. */
export const PRUNABLE_STATES: readonly CommandState[] = ["applied"];
/** States in which the command may still reach the server (or already has, without a known result). */
export const OPEN_STATES: readonly CommandState[] = ["pending", "sending", "unknown"];

export type Transition =
  | { readonly ok: true; readonly record: Readonly<OutboxRecord> }
  | { readonly ok: false; readonly reason: "transition" | "superseded" };

export function allowed(state: CommandState, event: CommandEventType): CommandState | null {
  return EDGES[state][event] ?? null;
}

export function transition(record: OutboxRecord, event: CommandEvent): Transition {
  const to = allowed(record.state, event.type);
  if (!to) return { ok: false, reason: "transition" };
  // the result of a delivery attempt belongs to that attempt: a superseded attempt (recovered, then claimed again by
  // another tab) cannot settle the newer one. A receipt is different: it is the server's result for the operationId.
  if ((event.type === "send_unknown" || event.type === "rejected") && record.state === "sending" && record.claimId !== event.claimId) {
    return { ok: false, reason: "superseded" };
  }
  if (event.type === "send_unknown" && record.state !== "sending") return { ok: false, reason: "superseded" };
  const claim = event.type === "claim";
  const next: OutboxRecord = {
    ...record,
    state: to,
    stateChangedAt: event.at,
    attempts: claim ? record.attempts + 1 : record.attempts,
    claimId: claim ? event.claimId : null,
    claimedAt: claim ? event.at : null,
    rejection: event.type === "rejected" ? event.code : null,
  };
  return { ok: true, record: Object.freeze(next) };
}

/** The immutable part of two versions of a command is identical. */
export function sameImmutable(a: OutboxRecord, b: OutboxRecord): boolean {
  return IMMUTABLE_COMMAND_FIELDS.every((k) => a[k] === b[k]);
}
