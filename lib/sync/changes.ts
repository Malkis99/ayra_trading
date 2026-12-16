/**
 * SYNC-03B change feed: wire types, a strict decoder and the late-answer fence for GET /api/sync/changes.
 * Accepting a page is NOT permission to apply anything: entries are metadata (what changed, at which revision); a future
 * coordinator reads the domain snapshot itself. Nothing here applies domain changes.
 */
import { isProjectKey, isServerCounter, isUserId, captureSyncScope, syncAnswerBelongs, type AccountSyncScope, type ServerCounter, type SyncOwnerContext } from "./scope";

/** PLACEHOLDER page limit, the same as public.sync_changes (owner to confirm by measurement). */
export const CHANGES_PAGE_MAX = 500;

export interface ChangeEntry {
  readonly cursor: ServerCounter;
  readonly operationId: string;
  readonly domain: string;
  readonly entityId: string;
  /** Always equal to `cursor`: the entity revision is the cursor of its change (SYNC-03A). */
  readonly revision: ServerCounter;
  readonly tombstone: boolean;
}
export interface ChangesPage {
  readonly account: string;
  readonly project: string;
  readonly dataEpoch: ServerCounter;
  readonly after: ServerCounter;
  readonly head: ServerCounter;
  readonly changes: readonly ChangeEntry[];
}
/** The request a page must answer: the cursor it was asked from and the page size. */
export interface ChangesRequest { readonly after: ServerCounter; readonly limit: number }

const DOMAIN = /^[a-z][a-z0-9_]{1,31}$/;
const ENTITY = /^[A-Za-z0-9][A-Za-z0-9:_.-]{0,159}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const pageKeys = ["account", "project", "dataEpoch", "after", "head", "changes"];
const entryKeys = ["cursor", "operationId", "domain", "entityId", "revision", "tombstone"];
const record = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const exactKeys = (v: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(v).length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(v, k));

export const isPageLimit = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 1 && (n as number) <= CHANGES_PAGE_MAX;

function decodeEntry(v: unknown): ChangeEntry | null {
  if (!record(v) || !exactKeys(v, entryKeys) || !isServerCounter(v.cursor) || v.cursor === "0" || typeof v.operationId !== "string"
    || !UUID.test(v.operationId) || typeof v.domain !== "string" || !DOMAIN.test(v.domain) || typeof v.entityId !== "string"
    || !ENTITY.test(v.entityId) || v.revision !== v.cursor || typeof v.tombstone !== "boolean") return null;
  return Object.freeze({ cursor: v.cursor, operationId: v.operationId, domain: v.domain, entityId: v.entityId, revision: v.revision, tombstone: v.tombstone });
}

/**
 * Strict decoder. A page is accepted only when it is exactly the answer to `request`: cursors after+1, after+2, … with
 * no gap, none above head, at most `limit` of them, and — when fewer than `limit` came back — reaching head (a short page
 * that stops before head would hide changes). Anything else (foreign shape, bigint as a number, extra keys) is null.
 */
export function decodeChangesPage(input: unknown, request: ChangesRequest): Readonly<ChangesPage> | null {
  if (!isServerCounter(request.after) || !isPageLimit(request.limit)) return null;
  if (!record(input) || !exactKeys(input, pageKeys) || !isUserId(input.account) || !isProjectKey(input.project)
    || !isServerCounter(input.dataEpoch) || input.dataEpoch === "0" || input.after !== request.after || !isServerCounter(input.head)
    || !Array.isArray(input.changes) || input.changes.length > request.limit) return null;
  const after = BigInt(input.after), head = BigInt(input.head);
  if (after > head) return null;
  const changes: ChangeEntry[] = [];
  for (let i = 0; i < input.changes.length; i++) {
    const entry = decodeEntry(input.changes[i]);
    if (!entry || BigInt(entry.cursor) !== after + BigInt(i + 1) || BigInt(entry.cursor) > head) return null;
    changes.push(entry);
  }
  const last = changes.length ? BigInt(changes[changes.length - 1].cursor) : after;
  if (changes.length < request.limit && last !== head) return null;
  return Object.freeze({ account: input.account, project: input.project, dataEpoch: input.dataEpoch, after: input.after,
    head: input.head, changes: Object.freeze(changes) });
}

/** The cursor to ask from next (the last received cursor, or `after` for an empty page). */
export const nextAfter = (page: ChangesPage): ServerCounter => (page.changes.length ? page.changes[page.changes.length - 1].cursor : page.after);
/** More committed changes exist after this page (at the snapshot the page was read at). */
export const hasMore = (page: ChangesPage): boolean => BigInt(nextAfter(page)) < BigInt(page.head);

export interface ChangesReadScope extends AccountSyncScope { readonly after: ServerCounter; readonly limit: number }
/** Captured before the request: the verified owner, project, epoch and generations, plus what was asked. */
export function captureChangesRead(owner: SyncOwnerContext, after: ServerCounter, limit: number): ChangesReadScope | null {
  const scope = captureSyncScope(owner);
  if (!scope || owner.lifecycle !== "active" || !isServerCounter(after) || !isPageLimit(limit)) return null;
  return Object.freeze({ ...scope, after, limit });
}
/**
 * A page may be used only if the owner, project and epoch are still the ones it was asked for (A → Guest → B → A, a
 * reset or a deletion in between make it a late answer of another context) and it answers exactly that request.
 */
export function changesReplyBelongs(request: ChangesReadScope, page: ChangesPage, now: SyncOwnerContext): boolean {
  return decodeChangesPage(page, request) !== null && syncAnswerBelongs(request, page, now);
}
