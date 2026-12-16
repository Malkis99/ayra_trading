import { captureSyncScope, syncAnswerBelongs, isProjectKey, isServerCounter, isUserId, SYNC_PROTOCOL_VERSION, type AccountSyncScope, type ServerCounter, type SyncOwnerContext } from "./scope";
import { type SyncDomain } from "./registry";

/** Categories with separate domain validators; there is deliberately no GameState replace/balance setter. */
export const INTENT_DOMAINS = Object.freeze({
  "profile.edit": "profile", "preferences.edit": "preferences", "character.select": "character",
  "economy.claim": "economy", "quests.transition": "quests", "personal.transition": "personal",
  "journal.mutate": "journal", "market.mutate": "market", "academy.transition": "academy",
  "notifications.preferences": "notifications",
} as const satisfies Record<string, SyncDomain>);
export type IntentKind = keyof typeof INTENT_DOMAINS;
export interface CommandHeader {
  readonly protocolVersion: typeof SYNC_PROTOCOL_VERSION;
  readonly operationId: string;
  readonly project: string;
  readonly dataEpoch: ServerCounter;
  readonly domain: SyncDomain;
  readonly kind: IntentKind;
  readonly entityId: string;
  /** null = create expecting absence; "0" = a known revision, never a missing value fallback. */
  readonly expectedRevision: ServerCounter | null;
}
export type HeaderReading =
  | { readonly ok: true; readonly header: Readonly<CommandHeader>; readonly unvalidatedPayload: unknown }
  | { readonly ok: false; readonly reason: "shape" | "protocol" | "identity" | "intent" | "revision" | "scope" | "lifecycle" };
const record = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const keys = ["protocolVersion", "operationId", "project", "dataEpoch", "domain", "kind", "entityId", "expectedRevision", "payload"];
/** Only decodes transport metadata. Success MUST NOT be executed without domain validation and DB checks. */
export function readCommandHeader(input: unknown, owner: SyncOwnerContext): HeaderReading {
  if (!record(input) || Object.keys(input).length !== keys.length || keys.some((k) => !Object.prototype.hasOwnProperty.call(input, k))) return { ok: false, reason: "shape" };
  if (input.protocolVersion !== SYNC_PROTOCOL_VERSION) return { ok: false, reason: "protocol" };
  if (!isUserId(input.operationId) || !isProjectKey(input.project) || !isServerCounter(input.dataEpoch)
    || typeof input.entityId !== "string" || input.entityId.length === 0 || input.entityId !== input.entityId.trim()) return { ok: false, reason: "identity" };
  if (typeof input.kind !== "string" || !Object.prototype.hasOwnProperty.call(INTENT_DOMAINS, input.kind)) return { ok: false, reason: "intent" };
  const kind = input.kind as IntentKind;
  if (input.domain !== INTENT_DOMAINS[kind]) return { ok: false, reason: "intent" };
  if (input.expectedRevision !== null && !isServerCounter(input.expectedRevision)) return { ok: false, reason: "revision" };
  const scope = captureSyncScope(owner);
  if (!scope || scope.project !== input.project || scope.dataEpoch !== input.dataEpoch) return { ok: false, reason: "scope" };
  if (owner.lifecycle !== "active") return { ok: false, reason: "lifecycle" };
  return { ok: true, header: Object.freeze({ protocolVersion: SYNC_PROTOCOL_VERSION, operationId: input.operationId.toLowerCase(),
    project: input.project, dataEpoch: input.dataEpoch, domain: INTENT_DOMAINS[kind], kind,
    entityId: input.entityId, expectedRevision: input.expectedRevision }), unvalidatedPayload: input.payload };
}
export interface ReceiptIdentity {
  readonly account: string;
  readonly project: string;
  readonly dataEpoch: ServerCounter;
  readonly operationId: string;
  readonly requestHash: string;
}
/** A receipt of another owner/epoch/body cannot acknowledge this operation. No ACK parsing writes data. */
export function receiptMatches(scope: AccountSyncScope, header: CommandHeader, requestHash: string, receipt: ReceiptIdentity, now: SyncOwnerContext): boolean {
  return syncAnswerBelongs(scope, receipt, now) && /^[0-9a-f]{64}$/.test(requestHash) && receipt.requestHash === requestHash
    && receipt.account === scope.account && receipt.project === scope.project && receipt.project === header.project
    && receipt.dataEpoch === scope.dataEpoch && receipt.dataEpoch === header.dataEpoch
    && receipt.operationId === header.operationId;
}
