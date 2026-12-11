/** Reuse the existing pure account-generation fence; do not introduce authentication here. */
import { answerBelongs, requestScopeOf, type ScopeNow, type RequestScope } from "@/lib/economy-scope";
export const SYNC_PROTOCOL_VERSION = 1;
export const MAX_SERVER_COUNTER = "9223372036854775807";
export type ServerCounter = string;
/** Decimal wire values avoid rounding PostgreSQL bigint revisions in JavaScript. Null means unknown. */
export function isServerCounter(value: unknown): value is ServerCounter {
  return typeof value === "string" && /^(0|[1-9][0-9]*)$/.test(value)
    && (value.length < MAX_SERVER_COUNTER.length || (value.length === MAX_SERVER_COUNTER.length && value <= MAX_SERVER_COUNTER));
}
export const isUserId = (value: unknown): value is string => typeof value === "string"
  && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export const isProjectKey = (value: unknown): value is string => typeof value === "string" && /^[a-z0-9][a-z0-9_-]*$/.test(value);
const generation = (value: number) => Number.isSafeInteger(value) && value >= 0;
export type AccountLifecycle = "active" | "clean_start_required" | "migration_required" | "resetting" | "deleted" | "unknown";
export interface SyncOwnerContext extends ScopeNow {
  /** Set ONLY by the existing authenticated adapter after verification, not cached payload/URL. */
  confirmedUserId: string | null;
  project: string;
  dataEpoch: ServerCounter | null;
  /** Server metadata ordering version; null until an authenticated control read. */
  controlRevision: ServerCounter | null;
  lifecycle: AccountLifecycle;
}
export interface AccountSyncScope extends RequestScope {
  readonly project: string;
  readonly dataEpoch: ServerCounter;
}
export interface ReplyIdentity {
  readonly project: string;
  readonly account: string;
  readonly dataEpoch: ServerCounter;
}
/** Shape/scope validation, NOT an auth verifier or server authorization decision. */
export function captureSyncScope(now: SyncOwnerContext): AccountSyncScope | null {
  if (!isProjectKey(now.project) || !isUserId(now.confirmedUserId) || !isServerCounter(now.dataEpoch) || !isServerCounter(now.controlRevision)
    || !generation(now.authGeneration) || !generation(now.spaceGeneration)) return null;
  const scope = requestScopeOf(now);
  if (!scope || scope.account !== now.confirmedUserId) return null;
  return Object.freeze({ ...scope, project: now.project, dataEpoch: now.dataEpoch });
}
export function syncAnswerBelongs(scope: AccountSyncScope, answer: ReplyIdentity, now: SyncOwnerContext): boolean {
  const current = captureSyncScope(now);
  return current !== null && now.lifecycle === "active" && scope.project === current.project
    && scope.project === answer.project && scope.dataEpoch === current.dataEpoch
    && scope.dataEpoch === answer.dataEpoch && answerBelongs(scope, answer.account, now);
}
