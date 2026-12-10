/** SYNC-02 wire decoder. Valid control metadata is not permission to apply a domain snapshot/ACK. */
import { answerBelongs, requestScopeOf, type RequestScope } from "@/lib/economy-scope";
import { isProjectKey, isServerCounter, isUserId, SYNC_PROTOCOL_VERSION, type AccountLifecycle, type SyncOwnerContext, type ServerCounter } from "./scope";
export const SYNC_SCHEMA_VERSION = 1;
export interface AccountControl {
  readonly account: string;
  readonly project: string;
  readonly dataEpoch: ServerCounter;
  readonly protocolVersion: typeof SYNC_PROTOCOL_VERSION;
  readonly schemaVersion: typeof SYNC_SCHEMA_VERSION;
  readonly lifecycle: Exclude<AccountLifecycle, "unknown">;
}
const lifecycle = new Set(["active", "migration_required", "clean_start_required", "resetting", "deleted"]);
const fields = ["account", "project", "dataEpoch", "protocolVersion", "schemaVersion", "lifecycle"];
export function decodeAccountControl(input: unknown): Readonly<AccountControl> | null {
  if (input === null || typeof input !== "object" || Array.isArray(input)) return null;
  const c = input as Record<string, unknown>;
  if (Object.keys(c).length !== fields.length || fields.some((key) => !Object.prototype.hasOwnProperty.call(c, key))
    || !isUserId(c.account) || !isProjectKey(c.project) || !isServerCounter(c.dataEpoch)
    || c.protocolVersion !== SYNC_PROTOCOL_VERSION || c.schemaVersion !== SYNC_SCHEMA_VERSION
    || typeof c.lifecycle !== "string" || !lifecycle.has(c.lifecycle)) return null;
  return Object.freeze({ account: c.account, project: c.project, dataEpoch: c.dataEpoch,
    protocolVersion: SYNC_PROTOCOL_VERSION, schemaVersion: SYNC_SCHEMA_VERSION, lifecycle: c.lifecycle as AccountControl["lifecycle"] });
}
export interface ControlReadScope extends RequestScope { readonly project: string; readonly observedEpoch: ServerCounter | null; readonly observedLifecycle: AccountLifecycle }
/** Unknown epoch/lifecycle may be discovered, but only for an already verified current owner. */
export function captureControlRead(owner: SyncOwnerContext): ControlReadScope | null {
  const scope = requestScopeOf(owner);
  if (!scope || !isUserId(owner.confirmedUserId) || scope.account !== owner.confirmedUserId || !isProjectKey(owner.project)
    || !Number.isSafeInteger(scope.authGeneration) || !Number.isSafeInteger(scope.spaceGeneration)
    || scope.authGeneration < 0 || scope.spaceGeneration < 0 || (owner.dataEpoch !== null && !isServerCounter(owner.dataEpoch))) return null;
  return Object.freeze({ ...scope, project: owner.project, observedEpoch: owner.dataEpoch, observedLifecycle: owner.lifecycle });
}
export function controlReplyBelongs(request: ControlReadScope, reply: AccountControl, now: SyncOwnerContext): boolean {
  const current = captureControlRead(now);
  if (!current || !answerBelongs(request, reply.account, now) || current.project !== request.project || reply.project !== request.project
    || current.observedEpoch !== request.observedEpoch || current.observedLifecycle !== request.observedLifecycle) return false;
  if ((now.lifecycle === "deleted" && reply.lifecycle !== "deleted") || (now.lifecycle === "resetting" && reply.lifecycle === "active")) return false;
  // A newly learned epoch invalidates old domain caches. An older epoch must never be installed.
  const epoch = current.observedEpoch;
  return epoch === null || reply.dataEpoch.length > epoch.length || (reply.dataEpoch.length === epoch.length && reply.dataEpoch >= epoch);
}
