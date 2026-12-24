/**
 * SYNC-06: the manifest of everything this device keeps for ONE space (an account or the guest): each source with its size
 * and content hash, what is absent, what is damaged, and what could not be read. READ-ONLY: it never writes, repairs,
 * migrates, creates or deletes anything, sends nothing, and holds no content — names, sizes and hashes only. Those are still
 * private data of the person: a manifest never goes to telemetry, logs or a diagnostics screen. NOT connected to the product.
 *
 * Consistency without a lock: everything is read twice in a row. If both passes are identical, every source had the listed
 * content at the moment between them (each was the same before and after it), so the list is one real state of the device.
 * If something keeps changing, the result says so (`stable: false`) and is not complete. (A value changed and changed back
 * between the passes is not seen; the moment between them is still real.)
 */
import type { ServerCounter } from "../scope";
import { encodeRecord, encodeText, sha256Hex, wellFormed, type Digest } from "./encode";
import { classifyDatabase, classifyLocalKey, DATABASES, JSON_KEYS, parseSpace, physicalName, ownerByKey, ownerByValue, recordContract, recordDamaged, recordName,
  SCHEMA_VERSIONS, type DatabaseSource, type Ownership, type RecordOwner, type Space } from "./sources";
import { STORAGE_CONTRACTS, type StorageContract } from "../storage-registry";

export const MANIFEST_VERSION = 1;

/** `corrupt` and `newer` were read and hashed as they are; `unreadable` and `unclassified` were not. */
export type SourceState = "ok" | "corrupt" | "newer" | "unreadable" | "unclassified";
export interface ManifestSource {
  /** "local" or `<database>/<store>` */
  readonly store: string;
  readonly name: string;
  readonly domain: StorageContract["domain"] | null;
  readonly handling: StorageContract["handling"] | null;
  readonly state: SourceState;
  readonly bytes: number | null;
  readonly hash: string | null;
}
export type IssueCode =
  | "storage_unavailable" | "database_unavailable" | "database_listing_unavailable" | "store_unreadable"
  /** a store or database of this app that no contract describes yet: it was not read */
  | "unclassified_store" | "unclassified_database"
  /** records whose owner cannot be told: neither listed as this space's nor ignored as another's */
  | "unattributed_records";
export interface ManifestIssue { readonly code: IssueCode; readonly where: string; readonly count: number }

export interface DeviceManifest {
  readonly v: typeof MANIFEST_VERSION;
  /**
   * hash of the binding and all sources: a repeated capture of unchanged data has the same id. Two devices are compared
   * source by source, not by id: transport records carry the time this device wrote them.
   */
  readonly id: string;
  readonly space: string;
  readonly project: string | null;
  readonly dataEpoch: ServerCounter | null;
  readonly build: string | null;
  /** device clock; informational, not part of the id and never used to choose between copies */
  readonly capturedAt: string;
  readonly stable: boolean;
  /** stable, and every source this build knows was read. It says nothing about other devices or older builds' data. */
  readonly complete: boolean;
  readonly sources: readonly ManifestSource[];
  /** known places with nothing in them (absent is not the same as unreadable) */
  readonly absent: readonly string[];
  readonly issues: readonly ManifestIssue[];
  /** keys that were seen by name and deliberately not read */
  readonly skipped: { readonly device: number; readonly otherSpace: number; readonly foreign: number };
}

/** Who the device belongs to right now. Any change during the capture ends it. */
export interface CaptureOwner { readonly space: string; readonly authGeneration: number; readonly project: string | null; readonly dataEpoch: ServerCounter | null }
export type CaptureResult =
  | { readonly kind: "manifest"; readonly manifest: DeviceManifest }
  | { readonly kind: "refused"; readonly reason: "invalid_space" | "owner_changed" | "aborted" | "digest_unavailable" };

export interface CaptureOptions {
  readonly owner: () => CaptureOwner;
  /** a function: asking the browser for its storage can itself throw. Typed without any way to write; the caller takes it from lib/storage. */
  readonly storage: () => Pick<Storage, "length" | "key" | "getItem">;
  readonly idb: () => IDBFactory | null | undefined;
  readonly build?: string | null;
  readonly signal?: AbortSignal;
  readonly digest?: Digest;
  readonly wallClock?: () => number;
  /** technical bounds, not product rules */
  readonly maxPasses?: number;
  readonly openTimeoutMs?: number;
}

class Halt extends Error { constructor(readonly reason: "owner_changed" | "aborted") { super(reason); } }
interface Pass { sources: ManifestSource[]; absent: string[]; issues: ManifestIssue[]; skipped: { device: number; otherSpace: number; foreign: number } }
interface Context { readonly space: Space; readonly digest: Digest; readonly check: () => void; readonly options: CaptureOptions }

const webDigest = (): Digest | null => {
  const subtle = globalThis.crypto?.subtle;
  return subtle ? (bytes) => subtle.digest("SHA-256", bytes as BufferSource) : null;
};
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const at = (s: ManifestSource) => `${s.store}\u0000${s.name}`;

function textState(name: string, text: string): SourceState {
  if (!wellFormed(text)) return "corrupt";
  if (!Object.prototype.hasOwnProperty.call(JSON_KEYS, name)) return "ok";
  let value: unknown;
  try { value = JSON.parse(text); } catch { return "corrupt"; }
  if (value === null || typeof value !== "object" || (JSON_KEYS[name] !== "either" && Array.isArray(value) !== (JSON_KEYS[name] === "array"))) return "corrupt";
  const version = (value as { schemaVersion?: unknown }).schemaVersion, known = SCHEMA_VERSIONS[name];
  return known !== undefined && typeof version === "number" && version > known ? "newer" : "ok";
}

async function readLocal(ctx: Context, pass: Pass): Promise<void> {
  const found: Array<{ name: string; contract: StorageContract | null; text: string | null }> = [];
  try { // one synchronous run: nothing of this tab can write in between
    const storage = ctx.options.storage();
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (key === null) continue;
      const own = classifyLocalKey(key, ctx.space);
      if (own.kind === "own") found.push({ name: own.name, contract: own.contract, text: own.contract ? storage.getItem(key) : null });
      else pass.skipped[own.kind === "other_space" ? "otherSpace" : own.kind]++;
    }
  } catch { pass.issues.push({ code: "storage_unavailable", where: "local", count: 1 }); return; }
  for (const { name, contract, text } of found) {
    if (!contract) { pass.sources.push({ store: "local", name, domain: null, handling: null, state: "unclassified", bytes: null, hash: null }); continue; }
    const base = { store: "local", name, domain: contract.domain, handling: contract.handling };
    if (text === null) { pass.sources.push({ ...base, state: "unreadable", bytes: null, hash: null }); continue; } // removed by another tab just now
    pass.sources.push({ ...base, state: textState(name, text), ...(await encodeText(text, ctx.digest)) });
    ctx.check();
  }
  const names = new Set(found.map((f) => f.name));
  for (const [name, contract] of Object.entries(STORAGE_CONTRACTS)) if (contract.owner === "space" && !names.has(name)) pass.absent.push(`local/${name}`);
}

/** Opens an EXISTING database at whatever version it has; null when there is none (nothing is created). */
function openExisting(idb: IDBFactory, name: string, timeoutMs: number): Promise<IDBDatabase | null> {
  return new Promise((resolve, reject) => {
    let settled = false, absent = false;
    const settle = (run: () => void) => { if (!settled) { settled = true; clearTimeout(timer); run(); } };
    const timer = setTimeout(() => settle(() => reject(new Error("timeout"))), timeoutMs);
    let request: IDBOpenDBRequest;
    try { request = idb.open(name); } catch (e) { settle(() => reject(e)); return; }
    request.onupgradeneeded = () => { absent = true; request.transaction!.abort(); };
    request.onerror = (event) => { event.preventDefault?.(); settle(() => (absent ? resolve(null) : reject(request.error))); };
    request.onsuccess = () => {
      const db = request.result;
      if (settled) { db.close(); return; }
      db.onversionchange = () => db.close(); // never hold up another tab's upgrade or erase
      settle(() => resolve(db));
    };
  });
}

function read<T>(db: IDBDatabase, store: string, ask: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, "readonly"), request = ask(tx.objectStore(store));
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = tx.onerror = () => reject(tx.error ?? request.error ?? new Error("read failed"));
  });
}

/** Every record of a store with its owner; "open": only the record itself can tell. Opens no record. */
async function listRecords(db: IDBDatabase, store: string, own: Ownership, space: Space): Promise<Array<{ key: IDBValidKey; owner: RecordOwner | "open" }>> {
  const keys = await read(db, store, (s) => s.getAllKeys());
  if (own.by === "all") return keys.map((key) => ({ key, owner: "mine" }));
  if (own.by === "value") return keys.map((key) => ({ key, owner: "open" }));
  if (own.by === "key") return keys.map((key) => ({ key, owner: ownerByKey(own, key, space) }));
  // a record without the indexed fields is absent from the index: comparing with all keys keeps it visible as "unknown"
  const indexed = new Map<string, IDBValidKey>(), id = (key: IDBValidKey) => recordName([key], { id: "", account: null });
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, "readonly"), cursor = tx.objectStore(store).index(own.index).openKeyCursor(); // throws when there is no such index
    cursor.onsuccess = () => { const row = cursor.result; if (row) { indexed.set(id(row.primaryKey), row.key); row.continue(); } };
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("read failed"));
  });
  return keys.map((key) => ({ key, owner: ownerByKey(own, indexed.get(id(key)), space) }));
}

async function readDatabase(ctx: Context, pass: Pass, db: IDBDatabase, source: DatabaseSource): Promise<void> {
  for (const store of Object.keys(source.stores)) if (!db.objectStoreNames.contains(store)) pass.absent.push(`${source.name}/${store}`);
  for (const store of Array.from(db.objectStoreNames)) {
    const where = `${source.name}/${store}`, own = source.stores[store];
    if (!own) { pass.issues.push({ code: "unclassified_store", where, count: 1 }); continue; }
    let records: Awaited<ReturnType<typeof listRecords>>;
    try { records = await listRecords(db, store, own, ctx.space); } catch { ctx.check(); pass.issues.push({ code: "store_unreadable", where, count: 1 }); continue; }
    ctx.check();
    let unattributed = 0, mine = 0;
    for (const { key, owner } of records) {
      if (owner === "unknown") unattributed++;
      if (owner === "unknown" || owner === "other") continue; // left unread
      const name = recordName(key, ctx.space), contract = recordContract(source.name, store, name);
      const base = { store: where, name, domain: contract?.domain ?? null, handling: contract?.handling ?? null };
      let value: unknown, failed = false;
      try { value = await read(db, store, (s) => s.get(key)); } catch { failed = true; }
      ctx.check();
      if (own.by === "value") {
        const inside = failed ? "unknown" : ownerByValue(own, value, ctx.space); // its owner is inside a record that may not open
        if (inside === "unknown") unattributed++;
        if (inside !== "mine") continue;
      }
      mine++;
      if (!contract) { pass.sources.push({ ...base, state: "unclassified", bytes: null, hash: null }); continue; }
      if (failed || value === undefined) { pass.sources.push({ ...base, state: "unreadable", bytes: null, hash: null }); continue; }
      try {
        const encoded = await encodeRecord(value, ctx.digest);
        pass.sources.push({ ...base, state: db.version > source.version ? "newer" : recordDamaged(source.name, store, value) ? "corrupt" : "ok", ...encoded });
      } catch { pass.sources.push({ ...base, state: "unreadable", bytes: null, hash: null }); } // e.g. WebKit cannot open a stored Blob
      ctx.check();
    }
    if (unattributed) pass.issues.push({ code: "unattributed_records", where, count: unattributed });
    else if (!mine) pass.absent.push(where);
  }
}

async function readDatabases(ctx: Context, pass: Pass): Promise<void> {
  let idb: IDBFactory | null | undefined;
  try { idb = ctx.options.idb(); } catch { idb = null; }
  if (!idb) { pass.issues.push({ code: "database_unavailable", where: "databases", count: 1 }); return; }
  const wanted = DATABASES.filter((d) => !(d.accountOnly && ctx.space.account === null));
  let listed: Set<string> | null = null;
  try {
    const names = (await idb.databases()).flatMap((d) => (d.name === undefined ? [] : [d.name]));
    listed = new Set(names);
    for (const name of names) if (classifyDatabase(name, ctx.space) === "unclassified") pass.issues.push({ code: "unclassified_database", where: name, count: 1 });
  } catch { pass.issues.push({ code: "database_listing_unavailable", where: "databases", count: 1 }); } // unknown databases cannot be ruled out
  ctx.check();
  for (const source of wanted) {
    const name = physicalName(source, ctx.space);
    let db: IDBDatabase | null = null;
    try {
      if (!listed || listed.has(name)) db = await openExisting(idb, name, ctx.options.openTimeoutMs ?? 5000);
      ctx.check();
      if (db) await readDatabase(ctx, pass, db, source);
      else for (const store of Object.keys(source.stores)) pass.absent.push(`${source.name}/${store}`);
    } catch (e) {
      if (e instanceof Halt) throw e;
      pass.issues.push({ code: "database_unavailable", where: source.name, count: 1 });
    } finally { db?.close(); }
  }
}

async function onePass(ctx: Context): Promise<Pass> {
  const pass: Pass = { sources: [], absent: [], issues: [], skipped: { device: 0, otherSpace: 0, foreign: 0 } };
  await readLocal(ctx, pass);
  await readDatabases(ctx, pass);
  ctx.check();
  pass.sources.sort((a, b) => byText(at(a), at(b)));
  pass.absent.sort(byText);
  pass.issues.sort((a, b) => byText(`${a.code} ${a.where}`, `${b.code} ${b.where}`));
  return pass;
}
const printOf = (p: Pass) => JSON.stringify([p.sources, p.absent, p.issues]);

export async function captureDeviceManifest(options: CaptureOptions): Promise<CaptureResult> {
  const read = (): CaptureOwner | null => { try { return options.owner(); } catch { return null; } };
  const first = read(), space = first && parseSpace(first.space);
  if (!first || !space) return { kind: "refused", reason: "invalid_space" };
  const digest = options.digest ?? webDigest();
  if (!digest) return { kind: "refused", reason: "digest_unavailable" }; // e.g. a page without HTTPS
  const check = () => {
    if (options.signal?.aborted) throw new Halt("aborted");
    const now = read();
    if (!now || now.space !== first.space || now.authGeneration !== first.authGeneration || now.project !== first.project || now.dataEpoch !== first.dataEpoch) throw new Halt("owner_changed");
  };
  const ctx: Context = { space, digest, check, options };
  try {
    check();
    let pass = await onePass(ctx), stable = false;
    for (let i = 1; i < Math.max(2, options.maxPasses ?? 4) && !stable; i++) {
      const next = await onePass(ctx);
      stable = printOf(next) === printOf(pass);
      pass = next;
    }
    const binding = { space: first.space, project: first.project, dataEpoch: first.dataEpoch };
    const id = await sha256Hex(new TextEncoder().encode(JSON.stringify([MANIFEST_VERSION, binding, pass.sources, pass.absent, pass.issues])), digest);
    check();
    const unread = pass.sources.some((s) => s.hash === null);
    return { kind: "manifest", manifest: { v: MANIFEST_VERSION, id, ...binding, build: options.build ?? null,
      capturedAt: new Date((options.wallClock ?? Date.now)()).toISOString(), stable, complete: stable && !unread && pass.issues.length === 0,
      sources: pass.sources, absent: pass.absent, issues: pass.issues, skipped: pass.skipped } };
  } catch (e) {
    if (e instanceof Halt) return { kind: "refused", reason: e.reason };
    throw e;
  }
}
