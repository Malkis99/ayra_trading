/**
 * SYNC-03B: the client view of a command answer — the shape of sync_internal.receipt_answer (0029) that future domain
 * RPCs return after begin_command → apply_change. Decoding it is not permission to apply anything; it only says what
 * the server stored for this operation. There is no public write RPC yet (JOURNAL-02 will be the first).
 */
import type { CommandHeader } from "./commands";
import { isServerCounter, syncAnswerBelongs, type AccountSyncScope, type ServerCounter, type SyncOwnerContext } from "./scope";

export type CommandStatus = "done" | "replay";
export type ConflictReason = "exists" | "missing" | "revision" | "tombstoned";
export type CommandAnswer =
  | { readonly status: CommandStatus; readonly operationId: string; readonly dataEpoch: ServerCounter; readonly outcome: "applied";
      readonly revision: ServerCounter; readonly cursor: ServerCounter; readonly conflictReason: null; readonly conflictRevision: null }
  | { readonly status: CommandStatus; readonly operationId: string; readonly dataEpoch: ServerCounter; readonly outcome: "conflict";
      readonly revision: null; readonly cursor: null; readonly conflictReason: ConflictReason; readonly conflictRevision: ServerCounter | null };

const keys = ["status", "operationId", "dataEpoch", "outcome", "revision", "cursor", "conflictReason", "conflictRevision"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const reasons = new Set(["exists", "missing", "revision", "tombstoned"]);
const positive = (v: unknown): v is ServerCounter => isServerCounter(v) && v !== "0";

/** Strict: exact keys, decimal bigint strings, and the receipt invariants (applied: revision = cursor; conflict: reason). */
export function decodeCommandAnswer(input: unknown): Readonly<CommandAnswer> | null {
  if (input === null || typeof input !== "object" || Array.isArray(input)) return null;
  const a = input as Record<string, unknown>;
  if (Object.keys(a).length !== keys.length || keys.some((k) => !Object.prototype.hasOwnProperty.call(a, k))) return null;
  if ((a.status !== "done" && a.status !== "replay") || typeof a.operationId !== "string" || !UUID.test(a.operationId)
    || !positive(a.dataEpoch)) return null;
  if (a.outcome === "applied") {
    if (!positive(a.revision) || a.cursor !== a.revision || a.conflictReason !== null || a.conflictRevision !== null) return null;
  } else if (a.outcome === "conflict") {
    if (a.revision !== null || a.cursor !== null || typeof a.conflictReason !== "string" || !reasons.has(a.conflictReason)
      || !(a.conflictRevision === null || positive(a.conflictRevision))) return null;
    // a missing entity has no revision; every other conflict reports the stored one
    if ((a.conflictReason === "missing") !== (a.conflictRevision === null)) return null;
  } else return null;
  return Object.freeze({ ...a }) as Readonly<CommandAnswer>;
}

/**
 * The answer belongs to THIS command of THIS owner and epoch: same operationId and epoch as the header, and the owner
 * fence still holds (a late answer after A → Guest → B → A, a reset or a deletion is refused).
 */
export function commandAnswerBelongs(scope: AccountSyncScope, header: Pick<CommandHeader, "operationId" | "dataEpoch" | "project">,
  answer: CommandAnswer, now: SyncOwnerContext): boolean {
  return decodeCommandAnswer(answer) !== null && answer.operationId === header.operationId && answer.dataEpoch === header.dataEpoch
    && header.project === scope.project && syncAnswerBelongs(scope, { project: scope.project, account: scope.account, dataEpoch: answer.dataEpoch }, now);
}
