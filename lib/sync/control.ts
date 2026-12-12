/** SYNC-02 wire decoder. Metadata acceptance is not permission to apply a domain snapshot/ACK. */
import { answerBelongs, requestScopeOf, type RequestScope } from "@/lib/economy-scope";
import { isProjectKey, isServerCounter, isUserId, SYNC_PROTOCOL_VERSION, type AccountLifecycle, type SyncOwnerContext, type ServerCounter } from "./scope";
export const SYNC_SCHEMA_VERSION = 2;
export interface AccountControl {
  readonly account: string;
  readonly project: string;
  readonly dataEpoch: ServerCounter;
  readonly controlRevision: ServerCounter;
  readonly protocolVersion: typeof SYNC_PROTOCOL_VERSION;
  readonly schemaVersion: typeof SYNC_SCHEMA_VERSION;
  readonly lifecycle: Exclude<AccountLifecycle, "unknown">;
}
const lifecycle = new Set(["active", "migration_required", "clean_start_required", "resetting", "deleted"]);
const fields = ["account", "project", "dataEpoch", "controlRevision", "protocolVersion", "schemaVersion", "lifecycle"];
export function decodeAccountControl(input: unknown): Readonly<AccountControl> | null {
  if (input === null || typeof input !== "object" || Array.isArray(input)) return null;
  const c = input as Record<string, unknown>;
  if (Object.keys(c).length !== fields.length || fields.some((key) => !Object.prototype.hasOwnProperty.call(c, key))
    || !isUserId(c.account) || !isProjectKey(c.project) || !isServerCounter(c.dataEpoch) || !isServerCounter(c.controlRevision)
    || c.protocolVersion !== SYNC_PROTOCOL_VERSION || c.schemaVersion !== SYNC_SCHEMA_VERSION
    || typeof c.lifecycle !== "string" || !lifecycle.has(c.lifecycle)) return null;
  return Object.freeze({ account: c.account, project: c.project, dataEpoch: c.dataEpoch, controlRevision: c.controlRevision,
    protocolVersion: SYNC_PROTOCOL_VERSION, schemaVersion: SYNC_SCHEMA_VERSION, lifecycle: c.lifecycle as AccountControl["lifecycle"] });
}
/** Only canonical, validated bigint decimal strings reach this comparison. No Number conversion. */
const compare = (a: ServerCounter, b: ServerCounter) => a.length === b.length ? (a === b ? 0 : a > b ? 1 : -1) : a.length > b.length ? 1 : -1;
export interface ControlReadScope extends RequestScope { readonly project: string; readonly observedRevision: ServerCounter | null }
/** Epoch/revision/lifecycle must be installed atomically by the future coordinator. Unknown is not revision zero. */
export function captureControlRead(owner: SyncOwnerContext): ControlReadScope | null {
  const scope = requestScopeOf(owner);
  if (!scope || !isUserId(owner.confirmedUserId) || scope.account !== owner.confirmedUserId || !isProjectKey(owner.project)
    || !Number.isSafeInteger(scope.authGeneration) || !Number.isSafeInteger(scope.spaceGeneration)
    || scope.authGeneration < 0 || scope.spaceGeneration < 0) return null;
  if (owner.controlRevision === null) {
    if (owner.dataEpoch !== null || owner.lifecycle !== "unknown") return null;
  } else if (!isServerCounter(owner.controlRevision) || !isServerCounter(owner.dataEpoch) || !lifecycle.has(owner.lifecycle)) return null;
  return Object.freeze({ ...scope, project: owner.project, observedRevision: owner.controlRevision });
}
export function controlReplyBelongs(request: ControlReadScope, reply: AccountControl, now: SyncOwnerContext): boolean {
  const current = captureControlRead(now);
  if (!current || !decodeAccountControl(reply) || !answerBelongs(request, reply.account, now)
    || current.project !== request.project || reply.project !== request.project) return false;
  if (request.observedRevision !== null && (!isServerCounter(request.observedRevision) || current.observedRevision === null
    || compare(current.observedRevision, request.observedRevision) < 0)) return false;
  if (current.observedRevision === null) return true;
  const order = compare(reply.controlRevision, current.observedRevision);
  if (order < 0 || compare(reply.dataEpoch, now.dataEpoch!) < 0) return false;
  const identical = reply.dataEpoch === now.dataEpoch && reply.lifecycle === now.lifecycle;
  // Equal version is idempotent ONLY for identical metadata. Deleted is terminal even for a higher revision.
  if (order === 0 || now.lifecycle === "deleted") return order === 0 && identical;
  return true; // Includes newer resetting -> active at the same dataEpoch.
}
