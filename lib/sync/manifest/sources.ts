/**
 * SYNC-06: where this app keeps data in a browser and whose each record is. WHAT a store means stays in
 * storage-registry.ts; this adds how to read it: the database's physical name and version, and the owner of a record.
 * Importing it touches no storage (AppStorage is deliberately not used here: its constructor writes the schema key).
 */
import { isDeviceKey } from "@/lib/storage/device-keys";
import { databaseStoreContract, localKeyContract, DATABASE_CONTRACTS, STORAGE_CONTRACTS, type StorageContract } from "../storage-registry";
import { isUserId } from "../scope";

export interface Space { readonly id: string; /** null for the guest space */ readonly account: string | null }
export function parseSpace(id: string): Space | null {
  if (id === "guest") return { id, account: null };
  const account = id.startsWith("account:") ? id.slice("account:".length) : "";
  return isUserId(account) ? { id, account } : null;
}

/* ------------------------------------------------------------------------------------------------ key-value storage */

export type LocalKey =
  | { readonly kind: "own"; readonly name: string; readonly contract: StorageContract | null }
  /** never read: auth, device-wide and private keys; other spaces; keys of anything that is not this app */
  | { readonly kind: "device" | "other_space" | "foreign" };

export function classifyLocalKey(key: string, space: Space): LocalKey {
  if (isDeviceKey(key)) return { kind: "device" };
  let name = key;
  if (key.startsWith("ayra:")) {
    const prefix = `ayra:${space.account}:`;
    if (space.account === null || !key.startsWith(prefix)) return { kind: "other_space" };
    name = key.slice(prefix.length);
  } else if (!key.startsWith("ayra")) return { kind: "foreign" };
  else if (space.account !== null) return { kind: "other_space" }; // an unprefixed key is the guest's
  const contract = localKeyContract(name);
  // described by a prefix, not by its name: view state whose name itself carries an owner (ayra.profile.…:<space>)
  if (contract && !Object.prototype.hasOwnProperty.call(STORAGE_CONTRACTS, name)) return { kind: "device" };
  return contract && (contract.owner === "device" || contract.handling === "private-never-upload") ? { kind: "device" } : { kind: "own", name, contract };
}

/** Values the app itself always writes as JSON of this shape: anything else in them is damage. Other keys are plain texts. */
export const JSON_KEYS: Readonly<Record<string, "object" | "array" | "either">> = Object.freeze({
  ayra_demo_v1: "object", ayra_demo_v1_backup_q1: "object", ayra_journal_v1: "object", ayra_trade_draft: "object",
  ayra_import_batches: "array", ayra_import_mappings: "object", ayra_social_v1: "object",
  ayra_sync_state: "object", ayra_sync_outbox: "array", ayra_sync_base: "object", ayra_sync_revisions: "object", ayra_sync_conflicts: "either", ayra_journal_cloud_cursor: "object",
  ayra_attachments_in_cloud: "array", ayra_migration_snapshot: "object", ayra_migration_upload: "object",
  ayra_market_watchlist: "either", ayra_market_chart: "object", ayra_market_chart_view: "object", ayra_market_notes: "either",
  ayra_market_calendar: "object", ayra_market_sessions: "object",
  ayra_companion_v1: "object", ayra_companion_state_v1: "object", ayra_companion_desk_v1: "object", ayra_companion_sync_v1: "object",
});
/** `schemaVersion` this build writes; a higher one was saved by a newer build (a test keeps them equal to the code). */
export const SCHEMA_VERSIONS: Readonly<Record<string, number>> = Object.freeze({ ayra_journal_v1: 6, ayra_social_v1: 1 });

/* --------------------------------------------------------------------------------------------------- IndexedDB */

/**
 * How the owner of a record is known. `all`: the database is the space's own. `key`: the record key names it (alone, or at
 * `at`). `index`: an index key does, at `at`. Neither opens other owners' records. `value`: only a field of the record
 * does, so each record has to be opened to tell.
 */
export type Ownership =
  | { readonly by: "all" }
  | { readonly by: "key"; readonly owner: "space" | "account"; readonly at: number }
  | { readonly by: "index"; readonly index: string; readonly owner: "account"; readonly at: number }
  | { readonly by: "value"; readonly field: string; readonly owner: "space" | "account" };
export interface DatabaseSource {
  readonly name: keyof typeof DATABASE_CONTRACTS;
  /** the version this build opens it with; a higher one was made by a newer build */
  readonly version: number;
  readonly stores: Readonly<Record<string, Ownership>>;
  /** the database exists for accounts only */
  readonly accountOnly?: true;
}
const bySpace: Ownership = { by: "key", owner: "space", at: 0 };
// ayra_sync_v1 (lib/sync/local/schema.ts): keys and the byOwner index start with [project, account]
const syncKey: Ownership = { by: "key", owner: "account", at: 1 };
const syncIndex: Ownership = { by: "index", index: "byOwner", owner: "account", at: 1 };
export const DATABASES: readonly DatabaseSource[] = Object.freeze<DatabaseSource[]>([
  { name: "ayra-plan-drafts", version: 1, stores: { drafts: { by: "value", field: "scope", owner: "space" } } },
  { name: "ayra_attachments_v1", version: 1, stores: { attachments: { by: "all" } } },
  { name: "ayra_market_focus_v1", version: 2, stores: { entries: bySpace, preferences: bySpace, spaces: bySpace } },
  { name: "ayra_watchlist_priorities_v1", version: 1, stores: { accounts: { by: "key", owner: "account", at: 0 } }, accountOnly: true },
  { name: "ayra-journal-risk-v1", version: 1, stores: { spaces: bySpace } },
  { name: "ayra_game_sync", version: 2, stores: { commits: bySpace } },
  { name: "ayra_space_fence", version: 1, stores: { spaces: bySpace, records: bySpace } },
  { name: "ayra_sync_v1", version: 2, accountOnly: true, stores: { accounts: syncKey, entities: syncKey, outbox: syncIndex,
    receipts: syncIndex, cursors: syncKey, quarantine: syncIndex, leases: syncKey } },
]);

const ATTACHMENTS = "ayra_attachments_v1";
/** Attachments are the only database per space; the others are shared and hold records of every space. */
export const physicalName = (source: DatabaseSource, space: Space): string =>
  source.name === ATTACHMENTS && space.account !== null ? `ayra:${space.account}:${ATTACHMENTS}` : source.name;

/** A database name found in this browser: expected, another space's own, not ours, or one nobody has classified. */
export function classifyDatabase(name: string, space: Space): "known" | "other_space" | "foreign" | "unclassified" {
  if (DATABASES.some((d) => physicalName(d, space) === name)) return "known";
  if (name === ATTACHMENTS) return "other_space";
  const owned = /^ayra:([^:]+):(.+)$/.exec(name);
  if (owned) return owned[1] !== space.account ? "other_space" : "unclassified";
  return name.startsWith("ayra") ? "unclassified" : "foreign";
}

export type RecordOwner = "mine" | "other" | "unknown";
/** Whose record is it? "unknown" is reported, never guessed and never taken as another space's. */
const ownerIs = (named: unknown, own: Exclude<Ownership, { by: "all" }>, space: Space): RecordOwner =>
  typeof named !== "string" || !named ? "unknown" : named === (own.owner === "space" ? space.id : space.account) ? "mine" : "other";
/** From the record key or the index key (`undefined`: the record is not in the index). */
export const ownerByKey = (own: Extract<Ownership, { by: "key" | "index" }>, key: IDBValidKey | undefined, space: Space): RecordOwner =>
  ownerIs(Array.isArray(key) ? key[own.at] : own.at === 0 ? key : undefined, own, space);
export const ownerByValue = (own: Extract<Ownership, { by: "value" }>, value: unknown, space: Space): RecordOwner =>
  ownerIs(value && typeof value === "object" ? (value as Record<string, unknown>)[own.field] : undefined, own, space);

/** JSON for a record key without losing what JSON cannot say (keys are never objects, so the tagged forms are free). */
function keyPart(part: unknown): unknown {
  if (Array.isArray(part)) return part.map(keyPart);
  if (typeof part === "number" && !Number.isFinite(part)) return { number: String(part) };
  if (typeof part !== "object" || part === null) return part;
  if (Object.prototype.toString.call(part) === "[object Date]") return { date: (part as Date).getTime() };
  const bytes = ArrayBuffer.isView(part) ? new Uint8Array(part.buffer, part.byteOffset, part.byteLength) : new Uint8Array(part as ArrayBuffer);
  return { bytes: Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("") };
}
/** The record's name without its owner (alone, first or second in every key): the same on every device of the account. */
export function recordName(key: IDBValidKey, space: Space): string {
  const parts: unknown[] = Array.isArray(key) ? [...key] : [key];
  const owner = parts.slice(0, 2).findIndex((p) => p === space.id || p === space.account);
  if (owner >= 0) parts.splice(owner, 1);
  const [only] = parts;
  if (parts.length === 1 && typeof only === "string" && only && !only.startsWith("[")) return only;
  return parts.length || owner < 0 ? JSON.stringify(parts.map(keyPart)) : "";
}

/** Fenced records are JSON texts of an object or an array. */
export function recordDamaged(database: string, store: string, value: unknown): boolean {
  if (database !== "ayra_space_fence" || store !== "records") return false;
  try { const v: unknown = typeof value === "string" ? JSON.parse(value) : null; return v === null || typeof v !== "object"; } catch { return true; }
}

/** A fenced record is classified by its own name, every other record by its store. */
export const recordContract = (database: string, store: string, name: string): StorageContract | null =>
  databaseStoreContract(database, store, database === "ayra_space_fence" && store === "records" ? name : undefined);
