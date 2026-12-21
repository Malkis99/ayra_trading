/**
 * SYNC-04: record shapes of the local sync store and their STRICT decoders. Every read goes through a decoder: a record
 * that does not decode is corrupt — never coerced, never defaulted, never treated as empty — and is reported (fail
 * closed) until it is explicitly moved to quarantine.
 */
import type { CommandAnswer } from "../receipt";
import { decodeCommandAnswer } from "../receipt";
import { canonicalRequest, REQUEST_HASH_VERSION, type CommandAction } from "../request-hash";
import { isProjectKey, isServerCounter, isUserId, type ServerCounter } from "../scope";

export const RECORD_VERSION = 1;

/** Outbox lifecycle (see machine.ts for the only allowed transitions). */
export type CommandState = "pending" | "sending" | "unknown" | "applied" | "conflict" | "rejected" | "retired" | "abandoned";
export const COMMAND_STATES: readonly CommandState[] = ["pending", "sending", "unknown", "applied", "conflict", "rejected", "retired", "abandoned"];
/** Non-retryable server refusals (typed machine errors of the protocol); everything else stays retryable/unknown. */
export type RejectionCode = "epoch_mismatch" | "lifecycle_blocked" | "account_deleted" | "invalid_request" | "incompatible_client" | "hash_mismatch";
export const REJECTION_CODES: readonly RejectionCode[] = ["epoch_mismatch", "lifecycle_blocked", "account_deleted", "invalid_request", "incompatible_client", "hash_mismatch"];

export interface AccountRecord {
  readonly v: 1;
  readonly project: string;
  readonly account: string;
  /** The epoch this device holds for the account; only ever moves up (switchEpoch). null only on a deletion mark of an
   *  account this device never bound (no epoch is invented). */
  readonly dataEpoch: ServerCounter | null;
  /** Next local ordering number; never reused, never reset (also across epochs). */
  readonly nextSeq: number;
  /** Server-confirmed deletion: added once, never cleared; every write of the account is refused. */
  readonly deleted: boolean;
  readonly updatedAt: number;
}

export interface OutboxRecord {
  readonly v: 1;
  readonly operationId: string;
  readonly project: string;
  readonly account: string;
  readonly dataEpoch: ServerCounter;
  readonly domain: string;
  readonly kind: string;
  readonly entityId: string;
  readonly action: CommandAction;
  readonly expectedRevision: ServerCounter | null;
  readonly hashVersion: typeof REQUEST_HASH_VERSION;
  readonly requestHash: string;
  /** canonical text of hash v1: re-derivable from identity + wire, so a damaged wire/identity is detected on read */
  readonly canonical: string;
  /** the immutable JSON text sent for this hash (SYNC-03B snapshot); never rebuilt from an object */
  readonly wire: string;
  readonly seq: number;
  readonly createdAt: number;
  readonly state: CommandState;
  readonly stateChangedAt: number;
  readonly attempts: number;
  /** the delivery attempt that holds `sending` (null otherwise) */
  readonly claimId: string | null;
  readonly claimedAt: number | null;
  readonly rejection: RejectionCode | null;
}
/** Fields fixed at enqueue: no transition, retry or recovery may change them. */
export const IMMUTABLE_COMMAND_FIELDS = ["v", "operationId", "project", "account", "dataEpoch", "domain", "kind", "entityId", "action",
  "expectedRevision", "hashVersion", "requestHash", "canonical", "wire", "seq", "createdAt"] as const;

export interface LocalOverlay {
  /** the command that produced the latest local value of this entity */
  readonly operationId: string;
  readonly action: CommandAction;
  /** the command's wire: the local intent, never a fabricated server payload */
  readonly wire: string;
  readonly seq: number;
  /** server revision of an applied receipt/feed entry for exactly this operation (null until then) */
  readonly acknowledgedRevision: ServerCounter | null;
}
export interface EntityRecord {
  readonly v: 1;
  readonly project: string;
  readonly account: string;
  readonly dataEpoch: ServerCounter;
  readonly domain: string;
  readonly entityId: string;
  /** last validated server revision (null = unknown); only ever moves up */
  readonly serverRevision: ServerCounter | null;
  /** server tombstone at serverRevision; a lower revision can never clear it */
  readonly tombstone: boolean;
  /** the server changed this entity since a domain snapshot was read (the feed carries metadata only) */
  readonly stale: boolean;
  readonly serverOperationId: string | null;
  readonly local: LocalOverlay | null;
}

export interface CursorRecord {
  readonly v: 1;
  readonly project: string;
  readonly account: string;
  readonly dataEpoch: ServerCounter;
  /** every change ≤ cursor of this epoch is recorded in `entities` */
  readonly cursor: ServerCounter;
  /** the highest server head seen (never decreases) */
  readonly head: ServerCounter;
  readonly updatedAt: number;
}

export interface ReceiptRecord {
  readonly v: 1;
  readonly operationId: string;
  readonly project: string;
  readonly account: string;
  readonly dataEpoch: ServerCounter;
  readonly requestHash: string;
  readonly answer: CommandAnswer;
  readonly receivedAt: number;
}

export type QuarantineReason = "corrupt" | "receipt_mismatch" | "epoch_retired";
export interface QuarantineRecord {
  readonly id?: number;
  readonly v: 1;
  /** null when the damaged record cannot be attributed to an owner */
  readonly project: string | null;
  readonly account: string | null;
  readonly dataEpoch: ServerCounter | null;
  readonly source: string;
  /** the record's primary key in `source` (for outbox/receipts: its operationId, which stays reserved) */
  readonly key: IDBValidKey | null;
  readonly reason: QuarantineReason;
  /** the original value exactly as found (structured clone) */
  readonly raw: unknown;
  readonly at: number;
}

const record = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const exact = (v: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(v).length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(v, k));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const isOperationId = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const positive = (v: unknown): v is ServerCounter => isServerCounter(v) && v !== "0";
const time = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const seqOk = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 1;
const owner = (v: Record<string, unknown>) => isProjectKey(v.project) && isUserId(v.account) && v.account === (v.account as string).toLowerCase();
const DOMAIN = /^[a-z][a-z0-9_]{1,31}$/;
const ENTITY = /^[A-Za-z0-9][A-Za-z0-9:_.-]{0,159}$/;

const accountKeys = ["v", "project", "account", "dataEpoch", "nextSeq", "deleted", "updatedAt"];
export function decodeAccount(v: unknown): AccountRecord | null {
  if (!record(v) || !exact(v, accountKeys) || v.v !== RECORD_VERSION || !owner(v) || !seqOk(v.nextSeq)
    || typeof v.deleted !== "boolean" || !time(v.updatedAt)) return null;
  if (!(positive(v.dataEpoch) || (v.dataEpoch === null && v.deleted))) return null;
  return v as unknown as AccountRecord;
}

const outboxKeys = ["v", "operationId", "project", "account", "dataEpoch", "domain", "kind", "entityId", "action", "expectedRevision",
  "hashVersion", "requestHash", "canonical", "wire", "seq", "createdAt", "state", "stateChangedAt", "attempts", "claimId", "claimedAt", "rejection"];
export function decodeOutbox(v: unknown): OutboxRecord | null {
  if (!record(v) || !exact(v, outboxKeys) || v.v !== RECORD_VERSION || !isOperationId(v.operationId) || !owner(v) || !positive(v.dataEpoch)
    || v.hashVersion !== REQUEST_HASH_VERSION || typeof v.requestHash !== "string" || !/^[0-9a-f]{64}$/.test(v.requestHash)
    || typeof v.canonical !== "string" || typeof v.wire !== "string" || !seqOk(v.seq) || !time(v.createdAt)
    || typeof v.state !== "string" || !COMMAND_STATES.includes(v.state as CommandState) || !time(v.stateChangedAt)
    || !Number.isSafeInteger(v.attempts) || (v.attempts as number) < 0) return null;
  const sending = v.state === "sending";
  if (sending ? !(typeof v.claimId === "string" && v.claimId.length > 0 && time(v.claimedAt)) : v.claimId !== null || v.claimedAt !== null) return null;
  if (v.state === "rejected" ? !REJECTION_CODES.includes(v.rejection as RejectionCode) : v.rejection !== null) return null;
  if (v.state === "pending" && v.attempts !== 0) return null;
  // identity + wire must still produce the stored canonical text (a damaged wire or identity is corrupt, not "fixed")
  try {
    const identity = { domain: v.domain, kind: v.kind, entityId: v.entityId, action: v.action, expectedRevision: v.expectedRevision };
    if (canonicalRequest(identity as never, JSON.parse(v.wire as string)) !== v.canonical) return null;
  } catch { return null; }
  return v as unknown as OutboxRecord;
}

const overlayKeys = ["operationId", "action", "wire", "seq", "acknowledgedRevision"];
const entityKeys = ["v", "project", "account", "dataEpoch", "domain", "entityId", "serverRevision", "tombstone", "stale", "serverOperationId", "local"];
export function decodeEntity(v: unknown): EntityRecord | null {
  if (!record(v) || !exact(v, entityKeys) || v.v !== RECORD_VERSION || !owner(v) || !positive(v.dataEpoch)
    || typeof v.domain !== "string" || !DOMAIN.test(v.domain) || typeof v.entityId !== "string" || !ENTITY.test(v.entityId)
    || !(v.serverRevision === null || positive(v.serverRevision)) || typeof v.tombstone !== "boolean" || typeof v.stale !== "boolean"
    || !(v.serverOperationId === null || isOperationId(v.serverOperationId))) return null;
  if (v.tombstone && v.serverRevision === null) return null;
  if (v.local !== null) {
    const l = v.local;
    if (!record(l) || !exact(l, overlayKeys) || !isOperationId(l.operationId) || !["create", "update", "delete"].includes(l.action as string)
      || typeof l.wire !== "string" || !seqOk(l.seq) || !(l.acknowledgedRevision === null || positive(l.acknowledgedRevision))) return null;
    try { JSON.parse(l.wire); } catch { return null; }
  }
  return v as unknown as EntityRecord;
}

const cursorKeys = ["v", "project", "account", "dataEpoch", "cursor", "head", "updatedAt"];
export function decodeCursor(v: unknown): CursorRecord | null {
  if (!record(v) || !exact(v, cursorKeys) || v.v !== RECORD_VERSION || !owner(v) || !positive(v.dataEpoch)
    || !isServerCounter(v.cursor) || !isServerCounter(v.head) || BigInt(v.cursor) > BigInt(v.head) || !time(v.updatedAt)) return null;
  return v as unknown as CursorRecord;
}

const receiptKeys = ["v", "operationId", "project", "account", "dataEpoch", "requestHash", "answer", "receivedAt"];
export function decodeReceipt(v: unknown): ReceiptRecord | null {
  if (!record(v) || !exact(v, receiptKeys) || v.v !== RECORD_VERSION || !isOperationId(v.operationId) || !owner(v) || !positive(v.dataEpoch)
    || typeof v.requestHash !== "string" || !/^[0-9a-f]{64}$/.test(v.requestHash) || !time(v.receivedAt)) return null;
  const answer = decodeCommandAnswer(v.answer);
  if (!answer || answer.operationId !== v.operationId || answer.dataEpoch !== v.dataEpoch) return null;
  return v as unknown as ReceiptRecord;
}

/** Same server result (status done/replay is transport detail: a replay repeats the stored result). */
export function sameResult(a: CommandAnswer, b: CommandAnswer): boolean {
  return a.operationId === b.operationId && a.dataEpoch === b.dataEpoch && a.outcome === b.outcome && a.revision === b.revision
    && a.cursor === b.cursor && a.conflictReason === b.conflictReason && a.conflictRevision === b.conflictRevision;
}

/** Owner fields of a possibly damaged record, if they can still be read. */
export function attribution(v: unknown): { project: string | null; account: string | null; dataEpoch: ServerCounter | null } {
  if (!record(v)) return { project: null, account: null, dataEpoch: null };
  return {
    project: isProjectKey(v.project) ? v.project : null,
    account: isUserId(v.account) ? (v.account as string).toLowerCase() : null,
    dataEpoch: positive(v.dataEpoch) ? v.dataEpoch : null,
  };
}

/**
 * SYNC-05: the delivery lease of one owner on this device. `token` is the fencing token: it only ever grows (every new
 * holder gets token + 1) and every fenced write re-checks holder + token inside its transaction. `beat` is the holder's
 * heartbeat counter: other tabs judge liveness by how long (on their OWN monotonic clock) it has not moved — no wall
 * clock is compared across tabs. `holder: null` = released (the token stays).
 */
export interface LeaseRecord {
  readonly v: 1;
  readonly project: string;
  readonly account: string;
  readonly holder: string | null;
  readonly token: number;
  readonly beat: number;
  /** wall clock of the last change: diagnostics only, never used for decisions */
  readonly updatedAt: number;
}
/** What a fenced write proves it still holds. */
export interface LeaseFence {
  readonly project: string;
  readonly account: string;
  readonly holder: string;
  readonly token: number;
}
const leaseKeys = ["v", "project", "account", "holder", "token", "beat", "updatedAt"];
const HOLDER = /^[A-Za-z0-9_-]{8,64}$/;
export const isLeaseHolder = (v: unknown): v is string => typeof v === "string" && HOLDER.test(v);
export function decodeLease(v: unknown): LeaseRecord | null {
  if (!record(v) || !exact(v, leaseKeys) || v.v !== RECORD_VERSION || !owner(v) || !(v.holder === null || isLeaseHolder(v.holder))
    || !Number.isSafeInteger(v.token) || (v.token as number) < 0 || !Number.isSafeInteger(v.beat) || (v.beat as number) < 0 || !time(v.updatedAt)) return null;
  if (v.holder !== null && v.token === 0) return null; // a held lease always has a token ≥ 1
  return v as unknown as LeaseRecord;
}
