/**
 * SYNC request hash v1 — the client side of docs/sync-request-hash-v1.md (server: sync_internal.request_hash, 0029).
 *
 * One SNAPSHOT drives everything: the identity and the intent are read exactly once — every property through its own
 * data descriptor — into an independent, frozen, strictly validated JSON tree. The canonical text AND the wire text are
 * both serialised from that snapshot, synchronously, before any asynchronous digest; the original objects are never read
 * again. So a later mutation, a getter, a toJSON or a polluted prototype cannot make the wire differ from what was
 * hashed: canonicalRequest(result.identity, JSON.parse(result.wire)) === result.canonical, always.
 *
 * Strict JSON data (owner decisions, hash v1):
 * - numbers: Number.isSafeInteger only (exact integer contract; nothing is rounded); money and fractions are strings;
 * - strings: primitive, well-formed UTF-16 (no lone surrogate), no U+0000; escaping = JSON for well-formed strings;
 * - objects: prototype Object.prototype or null; own string keys only, ASCII ^[A-Za-z][A-Za-z0-9_]{0,63}$, enumerable
 *   data properties only (no accessor, no symbol, no non-enumerable key); keys sorted ascending;
 * - arrays: prototype Array.prototype; own keys exactly the indices 0…length-1 plus length — no hole, no inherited
 *   element, no extra own property (a toJSON included); order kept;
 * - null ≠ absent; bigint revisions are decimal strings (scope.ts ServerCounter); depth 16, 65536 UTF-8 bytes (PLACEHOLDER).
 * Anything else (undefined, function, symbol, bigint, Date, Map, class instance, boxed primitive, NaN, Infinity) is refused.
 * The server recomputes the hash from what it receives and never trusts this one.
 */
import { isServerCounter, type ServerCounter } from "./scope";

export const REQUEST_HASH_VERSION = 1;
/** PLACEHOLDER limits, the same as the server's (spec §9); owner to confirm by measurement. */
export const REQUEST_HASH_MAX_DEPTH = 16;
export const REQUEST_HASH_MAX_BYTES = 65536;

export type RequestHashFailure =
  | "sync_hash_identity_invalid" | "sync_hash_intent_not_object" | "sync_hash_number_unsupported" | "sync_hash_key_unsupported"
  | "sync_hash_string_unsupported" | "sync_hash_value_unsupported" | "sync_hash_too_deep" | "sync_hash_too_large";

export class RequestHashError extends Error {
  constructor(readonly code: RequestHashFailure) { super(code); this.name = "RequestHashError"; }
}

export type CommandAction = "create" | "update" | "delete";
/** The identity fields covered by the hash (operationId, UID, project and epoch are not; see the spec). */
export interface CommandIdentity {
  readonly domain: string;
  readonly kind: string;
  readonly entityId: string;
  readonly action: CommandAction;
  /** null for create; the decimal bigint revision the update/delete expects. */
  readonly expectedRevision: ServerCounter | null;
}

const DOMAIN = /^[a-z][a-z0-9_]{1,31}$/;
const KIND = /^[a-z][a-z0-9_.]{1,63}$/;
const ENTITY = /^[A-Za-z0-9][A-Za-z0-9:_.-]{0,159}$/;
const KEY = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const INDEX = /^(0|[1-9][0-9]*)$/;
const fail = (code: RequestHashFailure): never => { throw new RequestHashError(code); };

/** The value of an own enumerable DATA property, read once; anything else (accessor, missing) is refused. */
function dataValue(target: object, key: string, code: RequestHashFailure): unknown {
  const d = Object.getOwnPropertyDescriptor(target, key);
  if (!d || !("value" in d) || !d.enumerable) return fail(code);
  return d.value;
}

/** Identity read once into a frozen copy (each field through its descriptor), then validated. */
function snapshotIdentity(identity: unknown): Readonly<CommandIdentity> {
  if (identity === null || typeof identity !== "object") return fail("sync_hash_identity_invalid");
  const read = (k: string) => {
    const d = Object.getOwnPropertyDescriptor(identity, k);
    return d && "value" in d ? d.value : fail("sync_hash_identity_invalid");
  };
  const id = { domain: read("domain"), kind: read("kind"), entityId: read("entityId"), action: read("action"), expectedRevision: read("expectedRevision") };
  if (typeof id.domain !== "string" || !DOMAIN.test(id.domain) || typeof id.kind !== "string" || !KIND.test(id.kind)
    || typeof id.entityId !== "string" || !ENTITY.test(id.entityId)) fail("sync_hash_identity_invalid");
  if (id.action === "create") { if (id.expectedRevision !== null) fail("sync_hash_identity_invalid"); }
  else if (id.action !== "update" && id.action !== "delete") fail("sync_hash_identity_invalid");
  else if (!isServerCounter(id.expectedRevision) || id.expectedRevision === "0") fail("sync_hash_identity_invalid");
  return Object.freeze(id as CommandIdentity);
}

/** No U+0000, no lone surrogate (String.prototype.isWellFormed is ES2024; checked by code units). */
function wellFormed(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 0) return false;
    if (c >= 0xd800 && c <= 0xdbff) {
      const d = s.charCodeAt(i + 1);
      if (!(d >= 0xdc00 && d <= 0xdfff)) return false;
      i++;
    } else if (c >= 0xdc00 && c <= 0xdfff) return false;
  }
  return true;
}

type Json = null | boolean | number | string | readonly Json[] | { readonly [k: string]: Json };

/** An independent, frozen, validated copy of `value`; the source is read once per property and never again. */
function snapshot(value: unknown, depth: number): Json {
  if (value === null) return null;
  switch (typeof value) {
    case "boolean": return value;
    case "number": return Number.isSafeInteger(value) ? (value === 0 ? 0 : value) : fail("sync_hash_number_unsupported");
    case "string": return wellFormed(value) ? value : fail("sync_hash_string_unsupported");
    case "object": break;
    default: return fail("sync_hash_value_unsupported"); // undefined, function, symbol, bigint
  }
  if (depth > REQUEST_HASH_MAX_DEPTH) fail("sync_hash_too_deep");
  const source = value as object;
  const keys = Reflect.ownKeys(source);
  if (Array.isArray(source)) {
    if (Object.getPrototypeOf(source) !== Array.prototype) fail("sync_hash_value_unsupported"); // subclass, custom prototype
    const len = Object.getOwnPropertyDescriptor(source, "length");
    if (!len || !("value" in len) || typeof len.value !== "number") fail("sync_hash_value_unsupported");
    const length = len!.value as number;
    // own keys: exactly 0…length-1 and "length" — no hole (so no inherited element), no toJSON or any other own key
    if (keys.length !== length + 1) fail("sync_hash_value_unsupported");
    for (const k of keys) if (typeof k !== "string" || (k !== "length" && !(INDEX.test(k) && Number(k) < length))) fail("sync_hash_value_unsupported");
    const out: Json[] = [];
    for (let i = 0; i < length; i++) out.push(snapshot(dataValue(source, String(i), "sync_hash_value_unsupported"), depth + 1));
    return Object.freeze(out);
  }
  const proto = Object.getPrototypeOf(source);
  if (proto !== Object.prototype && proto !== null) fail("sync_hash_value_unsupported"); // Date, Map, class, boxed primitive
  const out: Record<string, Json> = Object.create(null);
  for (const k of keys) {
    if (typeof k !== "string" || !KEY.test(k)) fail("sync_hash_key_unsupported"); // a symbol or non-ASCII key
    // an own "toJSON" is custom serialisation, refused whatever its value (a function would be refused below anyway)
    if (k === "toJSON") fail("sync_hash_value_unsupported");
    out[k as string] = snapshot(dataValue(source, k as string, "sync_hash_value_unsupported"), depth + 1);
  }
  return Object.freeze(out);
}

/** JSON text of a snapshot: keys ascending, no whitespace (the canonical form; also the wire form of the intent). */
function serialise(v: Json): string {
  if (v === null) return "null";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") return String(v);
  if (typeof v === "string") return JSON.stringify(v); // a primitive well-formed string: spec §3 escaping
  if (Array.isArray(v)) return `[${(v as readonly Json[]).map(serialise).join(",")}]`;
  const o = v as { readonly [k: string]: Json };
  // ASCII-only keys: code-unit order = byte order = the server's COLLATE "C"
  return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${serialise(o[k])}`).join(",")}}`;
}

function canonicalOf(id: Readonly<CommandIdentity>, intentText: string): string {
  const text = `{"action":${JSON.stringify(id.action)},"domain":${JSON.stringify(id.domain)},"entityId":${JSON.stringify(id.entityId)},`
    + `"expectedRevision":${id.expectedRevision === null ? "null" : JSON.stringify(id.expectedRevision)},`
    + `"intent":${intentText},"kind":${JSON.stringify(id.kind)},"v":${REQUEST_HASH_VERSION}}`;
  if (new TextEncoder().encode(text).length > REQUEST_HASH_MAX_BYTES) fail("sync_hash_too_large");
  return text;
}

/** Snapshot of a command: frozen identity, frozen intent tree, its JSON text (throws RequestHashError). */
function snapshotRequest(identity: unknown, intent: unknown) {
  const id = snapshotIdentity(identity);
  if (intent === null || typeof intent !== "object" || Array.isArray(intent)) fail("sync_hash_intent_not_object");
  const tree = snapshot(intent, 1);
  const intentText = serialise(tree);
  return { id, intentText, canonical: canonicalOf(id, intentText) };
}

/** The canonical text of a command (throws RequestHashError). */
export function canonicalRequest(identity: CommandIdentity, intent: unknown): string {
  return snapshotRequest(identity, intent).canonical;
}

export interface HashedRequest {
  readonly version: typeof REQUEST_HASH_VERSION;
  /** The identity exactly as hashed (a frozen copy). */
  readonly identity: Readonly<CommandIdentity>;
  readonly canonical: string;
  /** lowercase hex SHA-256 of the canonical UTF-8 bytes */
  readonly hash: string;
  /** The JSON text of the validated intent snapshot: the ONLY text to send for this hash. */
  readonly wire: string;
}
type Digest = (bytes: Uint8Array) => Promise<ArrayBuffer>;
const webDigest: Digest = (bytes) => {
  const subtle = (globalThis as { crypto?: { subtle?: { digest(a: string, b: Uint8Array): Promise<ArrayBuffer> } } }).crypto?.subtle;
  if (!subtle) throw new Error("sync_hash_digest_unavailable");
  return subtle.digest("SHA-256", bytes);
};

/** Validates, snapshots, canonicalises and hashes a command; `wire` is what goes to the server. */
export async function hashRequest(identity: CommandIdentity, intent: unknown, digest: Digest = webDigest): Promise<HashedRequest> {
  // everything from the caller's objects is captured synchronously, before the first await
  const { id, intentText, canonical } = snapshotRequest(identity, intent);
  const bytes = new TextEncoder().encode(canonical);
  const sum = new Uint8Array(await digest(bytes));
  const hash = Array.from(sum, (b) => b.toString(16).padStart(2, "0")).join("");
  return Object.freeze({ version: REQUEST_HASH_VERSION, identity: id, canonical, hash, wire: intentText });
}
