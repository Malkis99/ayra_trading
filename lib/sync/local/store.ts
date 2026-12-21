/**
 * SYNC-04: the durable local sync store — entity cache, outbox, receipts and cursors in ONE IndexedDB database.
 * NOT connected to the product runtime; there is no automatic delivery here (SYNC-05 owns the coordinator/lease).
 *
 * Transaction boundaries (each is ONE IndexedDB readwrite transaction; any failure aborts all of it):
 *   commitLocalChange  — local overlay of the entity + the outbox command + the next local seq;
 *   recordAnswer       — the receipt + the command state + the entity's validated server metadata;
 *   applyChangesPage   — every entry's server metadata + the cursor (the cursor never moves alone);
 *   switchEpoch        — retire the old epoch's commands + drop its derivable cache/cursor + move the account's epoch;
 *   markAccountDeleted / eraseAccount / quarantineCorrupt / claimNext / recover… — state changes of their own records.
 * Lease fence (SYNC-05): claimNext, recoverInterrupted and applyChangesPage take an optional LeaseFence and re-check it in
 * the SAME transaction as their write, so a superseded delivery leader can never claim or move the cursor (`lease_lost`).
 * No transaction awaits the network, a timer or a digest: hashing (prepareCommand) and every hash check (commitLocalChange,
 * claimNext, readQueue, quarantineCorrupt) happen before the transaction that relies on them.
 *
 * Owner fence: every owner-scoped write is given a SYNCHRONOUS `now()` (the live owner context) and re-checks it INSIDE
 * its transaction, right before writing: after A → Guest → B → A, a reset or a deletion, a late call or a late server
 * answer of the previous context is refused (`owner_changed`) and writes nothing.
 *
 * Fail closed: a record that does not decode is corrupt. It is never coerced or treated as empty; the operations that
 * would depend on it refuse (`corrupt`) until quarantineCorrupt moves it, with its raw value, to the quarantine store.
 */
import { changesReplyBelongs, decodeChangesPage, nextAfter, type ChangesPage, type ChangesReadScope } from "../changes";
import { commandAnswerBelongs, decodeCommandAnswer, type CommandAnswer } from "../receipt";
import { hashRequest, REQUEST_HASH_VERSION, type CommandIdentity } from "../request-hash";
import { isProjectKey, isServerCounter, isUserId, syncAnswerBelongs, type AccountSyncScope, type ServerCounter, type SyncOwnerContext } from "../scope";
import { OPEN_STATES, PRUNABLE_STATES, transition, sameImmutable, type CommandEvent } from "./machine";
import {
  attribution, decodeAccount, decodeCursor, decodeEntity, decodeLease, decodeOutbox, decodeReceipt, isLeaseHolder, isOperationId, RECORD_VERSION, sameResult,
  type AccountRecord, type LeaseFence, type LeaseRecord, type CursorRecord, type EntityRecord, type OutboxRecord, type QuarantineRecord, type ReceiptRecord, type RejectionCode, REJECTION_CODES,
} from "./records";
import {
  ALL_STORES, idbAdd, idbDelete, idbEntries, idbGet, idbGetAll, idbPut, openSyncDatabase, STORE, SyncStoreError, transact,
  type OpenOptions, type StoreName,
} from "./schema";
import { acquireLeaseTx, claimFloor, claimTerm, fencedClaimId, rawLeaseToken, readLeaseTx, releaseLeaseTx, renewLeaseTx, requireFence, type LeaseObservation } from "./lease";

export type OwnerNow = () => SyncOwnerContext;

export interface SyncLocalOptions extends Omit<OpenOptions, "onClosed"> {
  /** wall clock in ms (tests inject a fake one) */
  readonly clock?: () => number;
  /** random id source for delivery claims */
  readonly newId?: () => string;
  /** SHA-256 (Web Crypto by default); tests inject one to act during the asynchronous hash */
  readonly digest?: (bytes: Uint8Array) => Promise<ArrayBuffer>;
}

/** A command hashed OUTSIDE any transaction: identity, hash and the immutable wire, frozen. */
export interface PreparedCommand {
  readonly project: string;
  readonly account: string;
  readonly dataEpoch: ServerCounter;
  readonly operationId: string;
  readonly identity: Readonly<CommandIdentity>;
  readonly hashVersion: typeof REQUEST_HASH_VERSION;
  readonly requestHash: string;
  readonly canonical: string;
  readonly wire: string;
}

export interface QueueView {
  /** commands of the scope's epoch, by seq */
  readonly commands: readonly OutboxRecord[];
  /** commands of the owner from other (older) epochs: never sent in this epoch */
  readonly otherEpochs: readonly OutboxRecord[];
  /** undecodable outbox records of this owner, or that cannot be attributed to any owner */
  readonly corrupt: number;
}

export type AnswerResult =
  | { readonly kind: "recorded"; readonly command: OutboxRecord }
  | { readonly kind: "duplicate"; readonly command: OutboxRecord }
  /** the same answer again for a command already pruned: its receipt is the record, nothing changes */
  | { readonly kind: "settled"; readonly receipt: ReceiptRecord };

/** RFC 4122 v4 from getRandomValues (also in insecure contexts, unlike randomUUID). */
export function newOperationId(): string {
  const b = new Uint8Array(16);
  globalThis.crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

const big = (v: ServerCounter) => BigInt(v);
const webDigest = (bytes: Uint8Array): Promise<ArrayBuffer> => {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return Promise.reject(new SyncStoreError("unavailable", "Web Crypto is not available"));
  return subtle.digest("SHA-256", new Uint8Array(bytes));
};
/** The next deliverable command: pending/unknown, lowest seq, no earlier unsettled command on its entity. */
function deliverable(mine: readonly OutboxRecord[], dataEpoch: ServerCounter): OutboxRecord | null {
  const blockedEntities = new Set<string>();
  for (const c of mine) {
    if (c.dataEpoch !== dataEpoch) continue;
    const entity = JSON.stringify([c.domain, c.entityId]);
    if ((c.state === "pending" || c.state === "unknown") && !blockedEntities.has(entity)) return c;
    if (c.state !== "applied" && c.state !== "abandoned" && c.state !== "retired") blockedEntities.add(entity);
  }
  return null;
}
/** How many times claimNext re-verifies when a command it has not verified yet appeared between its two steps. */
const CLAIM_ATTEMPTS = 5;
const ownerKey = (project: string, account: string) => IDBKeyRange.only([project, account]);
const err = (reason: ConstructorParameters<typeof SyncStoreError>[0], message?: string) => new SyncStoreError(reason, message);

/**
 * Validates the scope and returns an independent frozen copy, captured ONCE at the call: every later step of the call
 * (after awaits, in later transactions) uses this snapshot, so mutating the caller's object cannot re-attribute it.
 */
function validScope<S extends AccountSyncScope>(input: S): S {
  const scope = Object.freeze({ ...input });
  if (!isProjectKey(scope.project) || !isUserId(scope.account) || scope.account !== scope.account.toLowerCase()
    || !isServerCounter(scope.dataEpoch) || scope.dataEpoch === "0") throw err("invalid", "Invalid sync scope");
  return scope;
}
/** A fence of exactly this scope's owner (frozen copy), or undefined. */
function validFence(scope: AccountSyncScope, fence: LeaseFence | undefined): LeaseFence | undefined {
  if (fence === undefined) return undefined;
  const f = Object.freeze({ project: fence.project, account: fence.account, holder: fence.holder, token: fence.token });
  if (f.project !== scope.project || f.account !== scope.account || !isLeaseHolder(f.holder) || !Number.isSafeInteger(f.token) || f.token < 1) throw err("invalid", "Invalid lease fence");
  return f;
}
/** Is this operationId held by a record moved to quarantine (a damaged command or receipt)? */
async function quarantinedOperation(tx: IDBTransaction, operationId: string): Promise<boolean> {
  const held = await idbGetAll<QuarantineRecord>(tx.objectStore(STORE.quarantine).index("byKey"), IDBKeyRange.only(operationId));
  return held.some((q) => q.source === STORE.outbox || q.source === STORE.receipts);
}
/** A decoded receipt that is exactly this command's (owner, epoch, request hash, operationId). */
function receiptOf(raw: unknown, c: OutboxRecord): ReceiptRecord | null {
  const r = raw === undefined ? null : decodeReceipt(raw);
  return r && r.operationId === c.operationId && r.project === c.project && r.account === c.account && r.dataEpoch === c.dataEpoch
    && r.requestHash === c.requestHash ? r : null;
}
/** The live owner context still is exactly this scope (account, project, epoch, generations, lifecycle active). */
function ownerHolds(scope: AccountSyncScope, now: OwnerNow): void {
  let ctx: SyncOwnerContext;
  try { ctx = now(); } catch { throw err("owner_changed"); }
  if (!syncAnswerBelongs(scope, { project: scope.project, account: scope.account, dataEpoch: scope.dataEpoch }, ctx)) throw err("owner_changed");
}
const notMine = (v: unknown, project: string, account: string) => {
  const a = attribution(v);
  return a.project !== null && a.account !== null && (a.project !== project || a.account !== account);
};
/** A contradiction with a stored receipt: both answers go to quarantine (the caller then refuses with receipt_mismatch). */
function quarantineMismatch(tx: IDBTransaction, stored: ReceiptRecord, received: CommandAnswer, at: number) {
  const q: QuarantineRecord = { v: RECORD_VERSION, project: stored.project, account: stored.account, dataEpoch: stored.dataEpoch, source: STORE.receipts,
    key: stored.operationId, reason: "receipt_mismatch", raw: { stored: stored.answer, received }, at };
  return idbAdd(tx.objectStore(STORE.quarantine), q);
}
/**
 * An answer for an operationId whose command was pruned: only its receipt is left. The same answer is `settled` (nothing
 * is applied again); a contradicting one is quarantined; a receipt of another owner/epoch is not this scope's (`not_found`).
 */
async function answerForPruned(tx: IDBTransaction, scope: AccountSyncScope, operationId: string, plain: CommandAnswer, now: OwnerNow, at: () => number) {
  const raw = await idbGet(tx.objectStore(STORE.receipts), operationId);
  if (raw === undefined || notMine(raw, scope.project, scope.account)) throw err("not_found");
  const stored = decodeReceipt(raw);
  if (!stored) throw err("corrupt", "The stored receipt is damaged");
  if (stored.project !== scope.project || stored.account !== scope.account || stored.dataEpoch !== scope.dataEpoch) throw err("not_found");
  let ctx: SyncOwnerContext;
  try { ctx = now(); } catch { throw err("owner_changed"); }
  if (!commandAnswerBelongs(scope, { operationId, dataEpoch: stored.dataEpoch, project: stored.project }, plain, ctx)) throw err("owner_changed");
  if (sameResult(stored.answer, plain)) return { kind: "settled" as const, receipt: stored };
  await quarantineMismatch(tx, stored, plain, at());
  return { kind: "mismatch" as const };
}

async function readAccount(tx: IDBTransaction, project: string, account: string): Promise<AccountRecord | null> {
  const raw = await idbGet(tx.objectStore(STORE.accounts), [project, account]);
  if (raw === undefined) return null;
  const row = decodeAccount(raw);
  if (!row) throw err("corrupt", "Corrupt account record");
  return row;
}
/** The account is bound on this device at exactly the scope's epoch and not deleted. */
function requireBound(row: AccountRecord | null, scope: AccountSyncScope): AccountRecord {
  if (!row) throw err("not_bound");
  if (row.deleted) throw err("deleted");
  if (row.dataEpoch !== scope.dataEpoch) throw err(row.dataEpoch !== null && big(scope.dataEpoch) < big(row.dataEpoch) ? "epoch_stale" : "epoch_mismatch");
  return row;
}
async function readEntityTx(tx: IDBTransaction, key: [string, string, string, string, string]): Promise<EntityRecord | null> {
  const raw = await idbGet(tx.objectStore(STORE.entities), key);
  if (raw === undefined) return null;
  const row = decodeEntity(raw);
  if (!row) throw err("corrupt", "Corrupt entity record");
  return row;
}
const freshEntity = (project: string, account: string, dataEpoch: ServerCounter, domain: string, entityId: string): EntityRecord =>
  ({ v: RECORD_VERSION, project, account, dataEpoch, domain, entityId, serverRevision: null, tombstone: false, stale: false, serverOperationId: null, local: null });
/** Server metadata only moves up: an equal or lower revision never overwrites (a tombstone is never cleared by it). */
function withServerRevision(e: EntityRecord, revision: ServerCounter, tombstone: boolean, operationId: string | null): EntityRecord {
  if (e.serverRevision !== null && big(revision) <= big(e.serverRevision)) return e;
  return { ...e, serverRevision: revision, tombstone, stale: true, serverOperationId: operationId };
}
function acknowledge(e: EntityRecord, operationId: string, revision: ServerCounter): EntityRecord {
  return e.local && e.local.operationId === operationId && e.local.acknowledgedRevision === null ? { ...e, local: { ...e.local, acknowledgedRevision: revision } } : e;
}

/** Every outbox record, decoded or counted corrupt (for this owner, or unattributable). */
async function scanOutbox(tx: IDBTransaction, project: string, account: string) {
  const mine: OutboxRecord[] = [];
  let corrupt = 0;
  for (const [, raw] of await idbEntries(tx.objectStore(STORE.outbox))) {
    const row = decodeOutbox(raw);
    if (!row) { if (!notMine(raw, project, account)) corrupt++; continue; }
    if (row.project === project && row.account === account) mine.push(row);
  }
  mine.sort((a, b) => a.seq - b.seq);
  return { mine, corrupt };
}

export class SyncLocalStore {
  private connection: Promise<IDBDatabase> | null = null;
  private readonly clock: () => number;
  private readonly newId: () => string;
  private readonly digest: (bytes: Uint8Array) => Promise<ArrayBuffer>;
  constructor(private readonly options: SyncLocalOptions) {
    this.clock = options.clock ?? (() => Date.now());
    this.newId = options.newId ?? newOperationId;
    this.digest = options.digest ?? webDigest;
  }

  /** SHA-256 of the stored canonical text equals the stored requestHash (async: never inside a transaction). */
  private async hashHolds(c: Pick<OutboxRecord, "canonical" | "requestHash">): Promise<boolean> {
    const sum = new Uint8Array(await this.digest(new TextEncoder().encode(c.canonical)));
    return Array.from(sum, (b) => b.toString(16).padStart(2, "0")).join("") === c.requestHash;
  }

  private database(): Promise<IDBDatabase> {
    if (!this.connection) {
      const pending = openSyncDatabase({ ...this.options, onClosed: () => { if (this.connection === pending) this.connection = null; } });
      pending.catch(() => { if (this.connection === pending) this.connection = null; });
      this.connection = pending;
    }
    return this.connection;
  }
  private async run<T>(stores: readonly StoreName[], mode: IDBTransactionMode, body: (tx: IDBTransaction) => Promise<T>): Promise<T> {
    return transact(await this.database(), stores, mode, body);
  }
  /** Closes this connection (the next call reopens). */
  async close(): Promise<void> {
    const c = this.connection;
    this.connection = null;
    if (c) (await c.catch(() => null))?.close();
  }

  /** Records the account at the scope's epoch, or confirms it. A different epoch is never adopted implicitly. */
  async bindAccount(scope: AccountSyncScope, now: OwnerNow): Promise<AccountRecord> {
    scope = validScope(scope);
    return this.run([STORE.accounts], "readwrite", async (tx) => {
      const row = await readAccount(tx, scope.project, scope.account);
      ownerHolds(scope, now);
      if (row) return requireBound(row, scope);
      const created: AccountRecord = { v: RECORD_VERSION, project: scope.project, account: scope.account, dataEpoch: scope.dataEpoch, nextSeq: 1, deleted: false, updatedAt: this.clock() };
      await idbPut(tx.objectStore(STORE.accounts), created);
      return created;
    });
  }

  /**
   * The server moved the account to a newer epoch (reset/clean start). One transaction: every non-terminal command of
   * older epochs becomes `retired` (kept, never sent, never re-bound to the new epoch), the older epochs' entity cache
   * and cursors are dropped (derivable server data; local intents stay in the retired commands), the epoch moves up.
   * A lower epoch is a late/stale context and is refused; the same epoch changes nothing.
   */
  async switchEpoch(scope: AccountSyncScope, now: OwnerNow): Promise<{ readonly retired: number }> {
    scope = validScope(scope);
    return this.run([STORE.accounts, STORE.outbox, STORE.entities, STORE.cursors], "readwrite", async (tx) => {
      const row = await readAccount(tx, scope.project, scope.account);
      const { mine, corrupt } = await scanOutbox(tx, scope.project, scope.account);
      const entities = await idbEntries(tx.objectStore(STORE.entities).index("byOwner"), ownerKey(scope.project, scope.account));
      const cursors = await idbEntries(tx.objectStore(STORE.cursors).index("byOwner"), ownerKey(scope.project, scope.account));
      ownerHolds(scope, now);
      if (row?.deleted) throw err("deleted");
      if (row && row.dataEpoch !== null && big(scope.dataEpoch) < big(row.dataEpoch)) throw err("epoch_stale");
      if (row && row.dataEpoch === scope.dataEpoch) return { retired: 0 };
      const damaged = corrupt + entities.filter(([, v]) => !decodeEntity(v)).length + cursors.filter(([, v]) => !decodeCursor(v)).length;
      if (damaged) throw err("corrupt", "Corrupt records must be quarantined before an epoch switch");
      let retired = 0;
      const at = this.clock();
      for (const c of mine) {
        if (c.dataEpoch === scope.dataEpoch) continue;
        const t = transition(c, { type: "retire", at });
        if (t.ok) { await idbPut(tx.objectStore(STORE.outbox), t.record); retired++; }
      }
      for (const [key, raw] of entities) if (decodeEntity(raw)!.dataEpoch !== scope.dataEpoch) await idbDelete(tx.objectStore(STORE.entities), key);
      for (const [key, raw] of cursors) if (decodeCursor(raw)!.dataEpoch !== scope.dataEpoch) await idbDelete(tx.objectStore(STORE.cursors), key);
      const next: AccountRecord = row
        ? { ...row, dataEpoch: scope.dataEpoch, updatedAt: at }
        : { v: RECORD_VERSION, project: scope.project, account: scope.account, dataEpoch: scope.dataEpoch, nextSeq: 1, deleted: false, updatedAt: at };
      await idbPut(tx.objectStore(STORE.accounts), next);
      return { retired };
    });
  }

  /** Hash v1 of the command (SYNC-03B snapshot): async, OUTSIDE any transaction. The wire is fixed from here on. */
  async prepareCommand(scope: AccountSyncScope, operationId: string, identity: CommandIdentity, intent: unknown, now: OwnerNow): Promise<PreparedCommand> {
    scope = validScope(scope);
    if (!isOperationId(operationId)) throw err("invalid", "operationId must be a lowercase UUID");
    ownerHolds(scope, now);
    const hashed = await hashRequest(identity, intent, this.digest);
    ownerHolds(scope, now); // the owner may have changed during the asynchronous hash
    return Object.freeze({ project: scope.project, account: scope.account, dataEpoch: scope.dataEpoch, operationId, identity: hashed.identity,
      hashVersion: hashed.version, requestHash: hashed.hash, canonical: hashed.canonical, wire: hashed.wire });
  }

  /**
   * ONE transaction: the outbox command (state pending, next seq) and the entity's local overlay. A duplicate
   * operationId (outbox or an existing receipt) aborts everything. "Saved on this device" is true only after this resolves.
   * The prepared command is not trusted: its SHA-256 is checked against its canonical text before the transaction (and
   * identity + wire against the canonical text inside it), so a forged or damaged one is refused (`invalid`), never stored.
   */
  async commitLocalChange(scope: AccountSyncScope, prepared: PreparedCommand, now: OwnerNow): Promise<OutboxRecord> {
    scope = validScope(scope);
    prepared = Object.freeze({ ...prepared, identity: Object.freeze({ ...prepared.identity }) }); // captured once, like the scope
    if (prepared.project !== scope.project || prepared.account !== scope.account || prepared.dataEpoch !== scope.dataEpoch) throw err("invalid", "The command was prepared for another scope");
    if (!(await this.hashHolds(prepared))) throw err("invalid", "The prepared requestHash is not the SHA-256 of its canonical text");
    ownerHolds(scope, now); // the owner may have changed during the asynchronous check (re-checked again inside the transaction)
    const id = prepared.identity;
    return this.run([STORE.accounts, STORE.outbox, STORE.receipts, STORE.entities, STORE.quarantine], "readwrite", async (tx) => {
      const row = requireBound(await readAccount(tx, scope.project, scope.account), scope);
      // an operationId is reserved by its command (outbox: every state), its receipt, or its quarantined command/receipt
      if (await idbGet(tx.objectStore(STORE.receipts), prepared.operationId) !== undefined) throw err("duplicate", "operationId already has a receipt");
      if (await quarantinedOperation(tx, prepared.operationId)) throw err("duplicate", "operationId is held by a quarantined record");
      const key: [string, string, string, string, string] = [scope.project, scope.account, scope.dataEpoch, id.domain, id.entityId];
      const entity = (await readEntityTx(tx, key)) ?? freshEntity(scope.project, scope.account, scope.dataEpoch, id.domain, id.entityId);
      ownerHolds(scope, now);
      const at = this.clock(), seq = row.nextSeq;
      const command: OutboxRecord = {
        v: RECORD_VERSION, operationId: prepared.operationId, project: scope.project, account: scope.account, dataEpoch: scope.dataEpoch,
        domain: id.domain, kind: id.kind, entityId: id.entityId, action: id.action, expectedRevision: id.expectedRevision,
        hashVersion: prepared.hashVersion, requestHash: prepared.requestHash, canonical: prepared.canonical, wire: prepared.wire,
        seq, createdAt: at, state: "pending", stateChangedAt: at, attempts: 0, claimId: null, claimedAt: null, rejection: null,
      };
      if (!decodeOutbox(command)) throw err("invalid", "The prepared command does not form a valid outbox record");
      await idbAdd(tx.objectStore(STORE.outbox), command);
      await idbPut(tx.objectStore(STORE.entities), { ...entity, local: { operationId: prepared.operationId, action: id.action, wire: prepared.wire, seq, acknowledgedRevision: null } });
      await idbPut(tx.objectStore(STORE.accounts), { ...row, nextSeq: seq + 1, updatedAt: at });
      return command;
    });
  }

  /**
   * Claims the next deliverable command of the scope (pending or unknown, lowest seq, and no earlier unsettled command
   * on the same entity) for one delivery attempt. Does not send anything. Null = nothing deliverable now.
   */
  async claimNext(scope: AccountSyncScope, now: OwnerNow, fence?: LeaseFence): Promise<OutboxRecord | null> {
    scope = validScope(scope);
    fence = validFence(scope, fence);
    const writeStores: StoreName[] = fence ? [STORE.accounts, STORE.outbox, STORE.leases] : [STORE.accounts, STORE.outbox];
    const read = async (tx: IDBTransaction) => {
      requireBound(await readAccount(tx, scope.project, scope.account), scope);
      const { mine, corrupt } = await scanOutbox(tx, scope.project, scope.account);
      ownerHolds(scope, now);
      if (corrupt) throw err("corrupt", "Corrupt outbox records: delivery is stopped until they are quarantined");
      return mine;
    };
    for (let attempt = 0; attempt < CLAIM_ATTEMPTS; attempt++) {
      // 1. SHA-256 of every open command of the epoch, outside any transaction (other tabs may claim meanwhile)
      const verified = new Map<string, { readonly record: OutboxRecord; readonly ok: boolean }>();
      for (const c of await this.run([STORE.accounts, STORE.outbox], "readonly", read)) {
        if (c.dataEpoch === scope.dataEpoch && (c.state === "pending" || c.state === "unknown")) verified.set(c.operationId, { record: c, ok: await this.hashHolds(c) });
      }
      // 2. one transaction: the next deliverable command must be exactly a record verified in step 1
      const result = await this.run(writeStores, "readwrite", async (tx) => {
        const current = deliverable(await read(tx), scope.dataEpoch);
        if (fence) await requireFence(tx, fence);
        if (!current) return { claimed: null, retry: false };
        const check = verified.get(current.operationId);
        if (!check || !sameImmutable(check.record, current)) return { claimed: null, retry: true }; // new or changed since step 1
        if (!check.ok) throw err("corrupt", "The stored requestHash does not match the canonical text");
        const t = transition(current, { type: "claim", claimId: fence ? fencedClaimId(fence, this.newId()) : this.newId(), at: this.clock() });
        if (!t.ok) throw err("transition");
        await this.putCommand(tx, current, t.record);
        return { claimed: t.record, retry: false };
      });
      if (!result.retry) return result.claimed;
    }
    return null;
  }

  /**
   * Read-only, ONE transaction: may this claim still be sent? The owner still is exactly this scope, the account is still
   * bound at the claim's epoch (not switched, not deleted), `fence` still names the lease, and the command still is
   * `sending` with this claimId. false = superseded (another leader's recovery took it back). Throws like the writes do.
   */
  async confirmSendable(scope: AccountSyncScope, now: OwnerNow, fence: LeaseFence, operationId: string, claimId: string): Promise<boolean> {
    scope = validScope(scope);
    const checked = validFence(scope, fence)!;
    return this.run([STORE.accounts, STORE.outbox, STORE.leases], "readonly", async (tx) => {
      requireBound(await readAccount(tx, scope.project, scope.account), scope);
      const c = await this.readCommand(tx, scope, operationId);
      ownerHolds(scope, now);
      await requireFence(tx, checked);
      return c.state === "sending" && c.claimId === claimId;
    });
  }

  /** The delivery attempt ended without a known result (network error, timeout): `unknown`, retried with the same id. */
  async markSendUnknown(scope: AccountSyncScope, operationId: string, claimId: string, now: OwnerNow): Promise<{ readonly superseded: boolean }> {
    scope = validScope(scope);
    return this.run([STORE.accounts, STORE.outbox], "readwrite", async (tx) => {
      requireBound(await readAccount(tx, scope.project, scope.account), scope);
      const c = await this.readCommand(tx, scope, operationId);
      ownerHolds(scope, now);
      const t = transition(c, { type: "send_unknown", claimId, at: this.clock() });
      if (!t.ok) { if (t.reason === "superseded") return { superseded: true }; throw err("transition"); }
      await this.putCommand(tx, c, t.record);
      return { superseded: false };
    });
  }

  /**
   * A server answer for a command. ONE transaction: receipt + command state + the entity's validated server metadata.
   * Refused when it is not this owner's/epoch's answer for this operation any more (late answer), when the command was
   * never delivered (pending: there can be no receipt), or when it contradicts a stored receipt — the contradiction is
   * kept in quarantine and reported as `receipt_mismatch`; the command stays as it was.
   */
  async recordAnswer(scope: AccountSyncScope, operationId: string, answer: unknown, now: OwnerNow): Promise<AnswerResult> {
    scope = validScope(scope);
    const decoded = decodeCommandAnswer(answer);
    if (!decoded) throw err("invalid", "Invalid command answer");
    const plain: CommandAnswer = { ...decoded };
    const outcome = await this.run([STORE.accounts, STORE.outbox, STORE.receipts, STORE.entities, STORE.quarantine], "readwrite", async (tx) => {
      requireBound(await readAccount(tx, scope.project, scope.account), scope);
      if (!isOperationId(operationId)) throw err("invalid");
      if (await idbGet(tx.objectStore(STORE.outbox), operationId) === undefined) return answerForPruned(tx, scope, operationId, plain, now, this.clock);
      const c = await this.readCommand(tx, scope, operationId);
      const storedRaw = await idbGet(tx.objectStore(STORE.receipts), operationId);
      const key: [string, string, string, string, string] = [c.project, c.account, c.dataEpoch, c.domain, c.entityId];
      const entity = (await readEntityTx(tx, key)) ?? freshEntity(c.project, c.account, c.dataEpoch, c.domain, c.entityId);
      let ctx: SyncOwnerContext;
      try { ctx = now(); } catch { throw err("owner_changed"); }
      if (c.dataEpoch !== scope.dataEpoch || !commandAnswerBelongs(scope, { operationId, dataEpoch: c.dataEpoch, project: c.project }, plain, ctx)) throw err("owner_changed");
      if (storedRaw !== undefined) {
        const stored = receiptOf(storedRaw, c);
        if (!stored) throw err("corrupt", "The stored receipt is damaged or not this command's");
        if (sameResult(stored.answer, plain)) return { kind: "duplicate" as const, command: c };
        await quarantineMismatch(tx, stored, plain, this.clock());
        return { kind: "mismatch" as const };
      }
      const at = this.clock();
      const t = transition(c, { type: plain.outcome === "applied" ? "applied" : "conflict", at });
      if (!t.ok) throw err("transition", `A ${c.state} command cannot take a receipt`);
      await this.putCommand(tx, c, t.record);
      await idbAdd(tx.objectStore(STORE.receipts), { v: RECORD_VERSION, operationId, project: c.project, account: c.account, dataEpoch: c.dataEpoch, requestHash: c.requestHash, answer: plain, receivedAt: at });
      let next = entity;
      if (plain.outcome === "applied") next = acknowledge(withServerRevision(next, plain.revision, c.action === "delete", operationId), operationId, plain.revision);
      else if (plain.conflictRevision !== null) next = withServerRevision(next, plain.conflictRevision, plain.conflictReason === "tombstoned", null);
      await idbPut(tx.objectStore(STORE.entities), next);
      return { kind: "recorded" as const, command: t.record };
    });
    if (outcome.kind === "mismatch") throw err("receipt_mismatch", "The answer contradicts the stored receipt (kept in quarantine)");
    return outcome;
  }

  /** A typed, non-retryable refusal of the server for this delivery (the command keeps its data; decision required). */
  async recordRejection(scope: AccountSyncScope, operationId: string, claimId: string, code: RejectionCode, now: OwnerNow): Promise<OutboxRecord> {
    scope = validScope(scope);
    if (!REJECTION_CODES.includes(code)) throw err("invalid", "Unknown rejection code");
    return this.run([STORE.accounts, STORE.outbox], "readwrite", async (tx) => {
      requireBound(await readAccount(tx, scope.project, scope.account), scope);
      const c = await this.readCommand(tx, scope, operationId);
      ownerHolds(scope, now);
      const t = transition(c, { type: "rejected", claimId, code, at: this.clock() });
      if (!t.ok) throw err("transition", t.reason);
      await this.putCommand(tx, c, t.record);
      return t.record;
    });
  }

  /**
   * Crash recovery: a `sending` claim older than `olderThanMs` (its tab closed, crashed or lost the answer) becomes
   * `unknown` — never `applied` — and is delivered again later with the SAME operationId, hash and wire.
   */
  async recoverInterrupted(scope: AccountSyncScope, olderThanMs: number, now: OwnerNow, fence?: LeaseFence, inFlight?: ReadonlySet<string>): Promise<number> {
    scope = validScope(scope);
    fence = validFence(scope, fence);
    if (!Number.isSafeInteger(olderThanMs) || olderThanMs < 0) throw err("invalid");
    return this.run(fence ? [STORE.accounts, STORE.outbox, STORE.leases] : [STORE.accounts, STORE.outbox], "readwrite", async (tx) => {
      requireBound(await readAccount(tx, scope.project, scope.account), scope);
      const { mine } = await scanOutbox(tx, scope.project, scope.account);
      if (fence) await requireFence(tx, fence);
      ownerHolds(scope, now);
      const at = this.clock();
      let n = 0;
      for (const c of mine) {
        if (c.dataEpoch !== scope.dataEpoch || c.state !== "sending" || c.claimedAt === null) continue;
        if (fence !== undefined && inFlight !== undefined) {
          // the lease holder knows exactly which requests it has in flight: every other `sending` claim is orphaned
          // (a dead or fenced-out leader, or a settle write that failed) whatever its term number or age says
          if (inFlight.has(c.claimId ?? "")) continue;
        } else {
          // a claim of an earlier lease term is over (that leader is fenced out), whatever the wall clock says
          const term = claimTerm(c.claimId);
          const earlierTerm = fence !== undefined && term !== null && term < fence.token;
          if (!earlierTerm && at - c.claimedAt < olderThanMs) continue;
        }
        const t = transition(c, { type: "recover", at });
        if (t.ok) { await this.putCommand(tx, c, t.record); n++; }
      }
      return n;
    });
  }

  /** An explicit decision to give up a conflicted, rejected or retired command (never automatic). */
  async abandon(scope: AccountSyncScope, operationId: string, now: OwnerNow): Promise<OutboxRecord> {
    scope = validScope(scope);
    return this.run([STORE.accounts, STORE.outbox], "readwrite", async (tx) => {
      requireBound(await readAccount(tx, scope.project, scope.account), scope);
      const c = await this.readCommand(tx, scope, operationId, true);
      ownerHolds(scope, now);
      const t = transition(c, { type: "abandon", at: this.clock() });
      if (!t.ok) throw err("transition");
      await this.putCommand(tx, c, t.record);
      return t.record;
    });
  }

  /**
   * Explicitly removes applied commands whose receipt is stored: the receipt keeps the operationId reserved. Abandoned
   * (and every other) command stays in the outbox, since nothing else would reserve its operationId. No automatic GC.
   */
  async pruneSettled(scope: AccountSyncScope, now: OwnerNow): Promise<number> {
    scope = validScope(scope);
    return this.run([STORE.accounts, STORE.outbox, STORE.receipts], "readwrite", async (tx) => {
      requireBound(await readAccount(tx, scope.project, scope.account), scope);
      const { mine } = await scanOutbox(tx, scope.project, scope.account);
      ownerHolds(scope, now);
      let n = 0;
      for (const c of mine) {
        if (!PRUNABLE_STATES.includes(c.state)) continue;
        const receipt = receiptOf(await idbGet(tx.objectStore(STORE.receipts), c.operationId), c);
        if (!receipt || receipt.answer.outcome !== "applied") continue; // only a valid applied receipt keeps the id reserved
        await idbDelete(tx.objectStore(STORE.outbox), c.operationId);
        n++;
      }
      return n;
    });
  }

  /**
   * A validated change-feed page (SYNC-03B, metadata only). ONE transaction: each entry's server revision/tombstone
   * (marking the entity stale: the payload is NOT in the feed and nothing is applied from it) and the cursor. The page
   * must continue exactly at the stored cursor: a lower `after` (regression) or a higher one (gap) is refused, and so
   * is a lower head. The cursor never advances without the entries' metadata being stored in the same commit.
   */
  async applyChangesPage(request: ChangesReadScope, input: ChangesPage, now: OwnerNow, fence?: LeaseFence): Promise<CursorRecord> {
    request = validScope(request);
    fence = validFence(request, fence);
    const page = decodeChangesPage(input, request); // a frozen copy: the caller's object is not read again
    if (!page) throw err("owner_changed", "The page is not the answer to this request"); // same refusal as changesReplyBelongs
    return this.run(fence ? [STORE.accounts, STORE.cursors, STORE.entities, STORE.leases] : [STORE.accounts, STORE.cursors, STORE.entities], "readwrite", async (tx) => {
      requireBound(await readAccount(tx, request.project, request.account), request);
      if (fence) await requireFence(tx, fence);
      const cursorKey = [request.project, request.account, request.dataEpoch];
      const rawCursor = await idbGet(tx.objectStore(STORE.cursors), cursorKey);
      const stored = rawCursor === undefined ? null : decodeCursor(rawCursor);
      if (rawCursor !== undefined && !stored) throw err("corrupt", "Corrupt cursor record");
      const entities: Array<[[string, string, string, string, string], EntityRecord | null]> = [];
      for (const e of page.changes) {
        const key: [string, string, string, string, string] = [request.project, request.account, request.dataEpoch, e.domain, e.entityId];
        entities.push([key, await readEntityTx(tx, key)]);
      }
      let ctx: SyncOwnerContext;
      try { ctx = now(); } catch { throw err("owner_changed"); }
      if (!changesReplyBelongs(request, page, ctx)) throw err("owner_changed");
      if (page.after !== (stored?.cursor ?? "0") || big(page.head) < big(stored?.head ?? "0")) throw err("cursor_mismatch");
      // several entries of one page may touch one entity: apply in cursor order over the latest version
      const latest = new Map<string, EntityRecord>();
      page.changes.forEach((e, i) => {
        const [key, existing] = entities[i];
        const id = key.join("\u0000");
        const base = latest.get(id) ?? existing ?? freshEntity(request.project, request.account, request.dataEpoch, e.domain, e.entityId);
        latest.set(id, acknowledge(withServerRevision(base, e.revision, e.tombstone, e.operationId), e.operationId, e.revision));
      });
      for (const value of latest.values()) await idbPut(tx.objectStore(STORE.entities), value);
      const next: CursorRecord = { v: RECORD_VERSION, project: request.project, account: request.account, dataEpoch: request.dataEpoch,
        cursor: nextAfter(page), head: page.head, updatedAt: this.clock() };
      await idbPut(tx.objectStore(STORE.cursors), next);
      return next;
    });
  }

  async readAccount(project: string, account: string): Promise<AccountRecord | null> {
    return this.run([STORE.accounts], "readonly", (tx) => readAccount(tx, project, account));
  }
  async readCursor(scope: AccountSyncScope): Promise<CursorRecord | null> {
    scope = validScope(scope);
    return this.run([STORE.cursors], "readonly", async (tx) => {
      const raw = await idbGet(tx.objectStore(STORE.cursors), [scope.project, scope.account, scope.dataEpoch]);
      if (raw === undefined) return null;
      const row = decodeCursor(raw);
      if (!row) throw err("corrupt", "Corrupt cursor record");
      return row;
    });
  }
  async readEntity(scope: AccountSyncScope, domain: string, entityId: string): Promise<EntityRecord | null> {
    scope = validScope(scope);
    return this.run([STORE.entities], "readonly", (tx) => readEntityTx(tx, [scope.project, scope.account, scope.dataEpoch, domain, entityId]));
  }
  async readReceipt(scope: AccountSyncScope, operationId: string) {
    scope = validScope(scope);
    return this.run([STORE.receipts], "readonly", async (tx) => {
      const raw = await idbGet(tx.objectStore(STORE.receipts), operationId);
      if (raw === undefined) return null;
      const row = decodeReceipt(raw);
      if (!row) throw err("corrupt", "Corrupt receipt record");
      return row.project === scope.project && row.account === scope.account && row.dataEpoch === scope.dataEpoch ? row : null;
    });
  }
  async readQueue(scope: AccountSyncScope): Promise<QueueView> {
    scope = validScope(scope);
    return this.run([STORE.outbox], "readonly", (tx) => scanOutbox(tx, scope.project, scope.account)).then(async ({ mine, corrupt }) => {
      const valid: OutboxRecord[] = [];
      let damaged = corrupt;
      for (const c of mine) { if (await this.hashHolds(c)) valid.push(c); else damaged++; }
      return Object.freeze({ commands: valid.filter((c) => c.dataEpoch === scope.dataEpoch), otherEpochs: valid.filter((c) => c.dataEpoch !== scope.dataEpoch), corrupt: damaged });
    });
  }
  async readQuarantine(project: string, account: string): Promise<QuarantineRecord[]> {
    return this.run([STORE.quarantine], "readonly", async (tx) =>
      (await idbEntries(tx.objectStore(STORE.quarantine).index("byOwner"), ownerKey(project, account))).map(([, v]) => v as QuarantineRecord));
  }

  /**
   * Moves every undecodable record of this owner (or of no attributable owner) from every store to quarantine, with its
   * raw value, in one transaction. Nothing is repaired or guessed; delivery resumes only over valid records.
   */
  async quarantineCorrupt(scope: AccountSyncScope, now: OwnerNow): Promise<number> {
    scope = validScope(scope);
    // NOT accounts: an unreadable account row may be a deletion mark and is never removed (only markAccountDeleted, a
    // server-confirmed deletion, may replace it); it keeps failing closed (`corrupt`)
    const decoders: Partial<Record<StoreName, (v: unknown) => unknown>> = {
      entities: decodeEntity, outbox: decodeOutbox, receipts: decodeReceipt, cursors: decodeCursor, leases: decodeLease,
    };
    // decodable commands whose stored hash is wrong: SHA-256 outside the transaction, re-checked inside it
    const { mine } = await this.run([STORE.outbox], "readonly", (tx) => scanOutbox(tx, scope.project, scope.account));
    const wrongHash: OutboxRecord[] = [];
    for (const c of mine) if (!(await this.hashHolds(c))) wrongHash.push(c);
    return this.run(ALL_STORES, "readwrite", async (tx) => {
      const rawAccount = await idbGet(tx.objectStore(STORE.accounts), [scope.project, scope.account]);
      const account = rawAccount === undefined ? null : decodeAccount(rawAccount);
      // a readable account row must be live at this epoch; an unreadable one is exactly what may need quarantine
      if (rawAccount === undefined || account) requireBound(account, scope);
      const found: Array<[StoreName, IDBValidKey, unknown]> = [];
      for (const [name, decode] of Object.entries(decoders) as Array<[StoreName, (v: unknown) => unknown]>) {
        for (const [key, raw] of await idbEntries(tx.objectStore(name))) if (!decode(raw) && !notMine(raw, scope.project, scope.account)) found.push([name, key, raw]);
      }
      for (const bad of wrongHash) {
        const raw = await idbGet(tx.objectStore(STORE.outbox), bad.operationId);
        const current = raw === undefined ? null : decodeOutbox(raw);
        if (current && sameImmutable(current, bad)) found.push([STORE.outbox, bad.operationId, raw]); // still the verified-wrong record
      }
      ownerHolds(scope, now);
      const at = this.clock();
      const evidence = found.some(([name]) => name === STORE.leases) ? claimFloor((await scanOutbox(tx, scope.project, scope.account)).mine) : 0;
      for (const [name, key, raw] of found) {
        const a = attribution(raw);
        await idbAdd(tx.objectStore(STORE.quarantine), { v: RECORD_VERSION, ...a, source: name, key, reason: "corrupt", raw, at } satisfies QuarantineRecord);
        await idbDelete(tx.objectStore(name), key);
        // a damaged lease is replaced by a FREE one that keeps the term counter (never silently back to 1): the readable
        // token of the damaged record, or the highest term evidenced by open claims; the next holder starts above it
        if (name === STORE.leases && Array.isArray(key) && key[0] === scope.project && key[1] === scope.account) {
          await idbPut(tx.objectStore(STORE.leases), { v: RECORD_VERSION, project: scope.project, account: scope.account, holder: null,
            token: Math.max(rawLeaseToken(raw), evidence), beat: 0, updatedAt: at } satisfies LeaseRecord);
        }
      }
      return found.length;
    });
  }

  /**
   * The server confirmed the account's deletion: an add-only mark (never cleared) that refuses every later write of the
   * account on this device, and every non-terminal command of the account is retired in the same transaction.
   */
  async markAccountDeleted(project: string, account: string): Promise<{ readonly retired: number }> {
    if (!isProjectKey(project) || !isUserId(account) || account !== account.toLowerCase()) throw err("invalid");
    return this.run([STORE.accounts, STORE.outbox, STORE.quarantine], "readwrite", async (tx) => {
      const raw = await idbGet(tx.objectStore(STORE.accounts), [project, account]);
      const row = raw === undefined ? null : decodeAccount(raw);
      const { mine } = await scanOutbox(tx, project, account);
      const at = this.clock();
      let retired = 0;
      for (const c of mine) {
        const t = transition(c, { type: "retire", at });
        if (t.ok) { await this.putCommand(tx, c, t.record); retired++; }
      }
      // a damaged account row cannot hold the mark: replace it by the mark (the damaged value goes to quarantine)
      if (raw !== undefined && !row) await idbAdd(tx.objectStore(STORE.quarantine), { v: RECORD_VERSION, ...attribution(raw), source: STORE.accounts, key: [project, account], reason: "corrupt", raw, at } satisfies QuarantineRecord);
      await idbPut(tx.objectStore(STORE.accounts), row
        ? { ...row, deleted: true, updatedAt: at }
        : { v: RECORD_VERSION, project, account, dataEpoch: null, nextSeq: 1, deleted: true, updatedAt: at } satisfies AccountRecord);
      return { retired };
    });
  }

  /**
   * Purges everything of one account whose deletion is confirmed (markAccountDeleted) from this device's sync store in
   * one transaction (cache, outbox, receipts, cursors, quarantine); the account row stays as the deletion mark. Without
   * a readable mark nothing is erased (`not_deleted`; unreadable row: `corrupt`): unsent commands are never lost and the
   * account is never left in a state a late call could bind again. NOT wired into the account erase flow in this stage
   * (lib/storage/account-erase.ts is a protected contract): that wiring comes with runtime integration.
   */
  async eraseAccount(project: string, account: string): Promise<void> {
    if (!isProjectKey(project) || !isUserId(account) || account !== account.toLowerCase()) throw err("invalid");
    return this.run(ALL_STORES, "readwrite", async (tx) => {
      const raw = await idbGet(tx.objectStore(STORE.accounts), [project, account]);
      const row = raw === undefined ? null : decodeAccount(raw);
      // an unreadable row could be a deletion mark: never erase it (or the account) blindly; fail closed
      if (raw !== undefined && !row) throw err("corrupt", "Corrupt account record: record the confirmed deletion first");
      if (!row?.deleted) throw err("not_deleted", "Only an account whose deletion is confirmed (markAccountDeleted) is erased");
      for (const name of [STORE.entities, STORE.outbox, STORE.receipts, STORE.cursors, STORE.quarantine] as const) {
        for (const [key] of await idbEntries(tx.objectStore(name).index("byOwner"), ownerKey(project, account))) await idbDelete(tx.objectStore(name), key);
      }
      await idbDelete(tx.objectStore(STORE.leases), [project, account]);
    });
  }

  /**
   * SYNC-05: takes this owner's delivery lease for `holder` when it is free, or takes over a lease exactly as the caller
   * observed it while judging it stale. Bound account + owner fence are checked in the same transaction.
   */
  async acquireLease(scope: AccountSyncScope, holder: string, expected: LeaseObservation | null, now: OwnerNow): Promise<LeaseFence> {
    scope = validScope(scope);
    if (!isLeaseHolder(holder)) throw err("invalid", "Invalid lease holder id");
    const seen = expected === null ? null : Object.freeze({ token: expected.token, beat: expected.beat });
    return this.run([STORE.accounts, STORE.leases, STORE.outbox], "readwrite", async (tx) => {
      requireBound(await readAccount(tx, scope.project, scope.account), scope);
      // no lease record at all (never taken, or lost): the counter starts above every term the open claims still show
      const floor = (await readLeaseTx(tx, scope.project, scope.account)) ? 0 : claimFloor((await scanOutbox(tx, scope.project, scope.account)).mine);
      const fence = await acquireLeaseTx(tx, scope.project, scope.account, holder, seen, this.clock(), floor);
      ownerHolds(scope, now);
      return fence;
    });
  }
  /** Heartbeat; `lease_lost` when another holder took over (the caller must stop delivering at once). */
  async renewLease(fence: LeaseFence): Promise<LeaseRecord> {
    const f = Object.freeze({ ...fence });
    return this.run([STORE.leases], "readwrite", (tx) => renewLeaseTx(tx, f, this.clock()));
  }
  /** Releases the lease if still held by this fence (false otherwise). */
  async releaseLease(fence: LeaseFence): Promise<boolean> {
    const f = Object.freeze({ ...fence });
    return this.run([STORE.leases], "readwrite", (tx) => releaseLeaseTx(tx, f, this.clock()));
  }
  async readLease(project: string, account: string): Promise<LeaseRecord | null> {
    return this.run([STORE.leases], "readonly", (tx) => readLeaseTx(tx, project, account));
  }

  private async readCommand(tx: IDBTransaction, scope: AccountSyncScope, operationId: string, anyEpochIfRetired = false): Promise<OutboxRecord> {
    if (!isOperationId(operationId)) throw err("invalid");
    const raw = await idbGet(tx.objectStore(STORE.outbox), operationId);
    if (raw === undefined) throw err("not_found");
    const c = decodeOutbox(raw);
    if (!c) throw err("corrupt", "Corrupt outbox record");
    if (c.project !== scope.project || c.account !== scope.account) throw err("not_found");
    if (c.dataEpoch !== scope.dataEpoch && !(anyEpochIfRetired && c.state === "retired")) throw err("not_found");
    return c;
  }
  private async putCommand(tx: IDBTransaction, before: OutboxRecord, after: OutboxRecord): Promise<void> {
    if (!sameImmutable(before, after) || !decodeOutbox(after)) throw err("immutable", "A transition must not change the command's identity, hash or wire");
    await idbPut(tx.objectStore(STORE.outbox), after);
  }
}

export function createSyncLocalStore(options: SyncLocalOptions): SyncLocalStore {
  return new SyncLocalStore(options);
}

export { OPEN_STATES, PRUNABLE_STATES, type CommandEvent };
