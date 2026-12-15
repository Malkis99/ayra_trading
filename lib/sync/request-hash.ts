/**
 * SYNC request hash v1 — the client side of docs/sync-request-hash-v1.md (server: sync_internal.request_hash, 0029).
 *
 * The client validates its intent, builds the canonical text, hashes it, and sends `wire` — JSON.stringify of exactly
 * that validated intent. The server recomputes the hash from what it receives and never trusts this one; the client
 * hash only lets the client recognise its own receipt (commands.ts receiptMatches). Rules (owner decisions):
 * - numbers: Number.isSafeInteger only (strict integer contract; no rounding happens because nothing is converted —
 *   the value IS the safe integer the wire carries); money and fractions travel as strings validated by domain schemas;
 * - strings: well-formed UTF-16 (no lone surrogate) and no U+0000; escaping = JSON.stringify for well-formed strings;
 * - object keys: ASCII ^[A-Za-z][A-Za-z0-9_]{0,63}$, sorted ascending; arrays keep their order; null ≠ absent;
 * - only plain JSON data: no undefined, function, symbol, bigint, Date/Map/class instance, toJSON, sparse array —
 *   anything JSON.stringify would drop or transform is refused, so `wire` parses back to the very value hashed;
 * - bigint revisions are decimal strings (scope.ts ServerCounter); limits: depth 16, 65536 UTF-8 bytes (PLACEHOLDER).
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
const fail = (code: RequestHashFailure): never => { throw new RequestHashError(code); };

function identityValid(id: CommandIdentity): boolean {
  if (!id || typeof id !== "object") return false;
  const { domain, kind, entityId, action, expectedRevision } = id;
  if (typeof domain !== "string" || !DOMAIN.test(domain) || typeof kind !== "string" || !KIND.test(kind)
    || typeof entityId !== "string" || !ENTITY.test(entityId)) return false;
  if (action === "create") return expectedRevision === null;
  if (action !== "update" && action !== "delete") return false;
  return isServerCounter(expectedRevision) && expectedRevision !== "0";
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

const str = (s: string) => (wellFormed(s) ? JSON.stringify(s) : fail("sync_hash_string_unsupported"));

function canon(value: unknown, depth: number): string {
  if (value === null) return "null";
  switch (typeof value) {
    case "boolean": return value ? "true" : "false";
    case "number": return Number.isSafeInteger(value) ? String(value === 0 ? 0 : value) : fail("sync_hash_number_unsupported");
    case "string": return str(value);
    case "object": break;
    default: return fail("sync_hash_value_unsupported"); // undefined, function, symbol, bigint
  }
  if (depth > REQUEST_HASH_MAX_DEPTH) fail("sync_hash_too_deep");
  if (Array.isArray(value)) {
    const parts: string[] = [];
    for (let i = 0; i < value.length; i++) {
      if (!(i in value)) fail("sync_hash_value_unsupported"); // a hole would become null on the wire
      parts.push(canon(value[i], depth + 1));
    }
    return `[${parts.join(",")}]`;
  }
  const proto = Object.getPrototypeOf(value);
  if ((proto !== Object.prototype && proto !== null) || typeof (value as { toJSON?: unknown }).toJSON === "function") {
    fail("sync_hash_value_unsupported"); // Date, Map, class instances: JSON.stringify would transform them
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record);
  for (const k of keys) if (!KEY.test(k)) fail("sync_hash_key_unsupported");
  // ASCII-only keys: code-unit order = byte order = the server's COLLATE "C"
  return `{${keys.sort().map((k) => `${str(k)}:${canon(record[k], depth + 1)}`).join(",")}}`;
}

/** The canonical text of a command (throws RequestHashError). */
export function canonicalRequest(identity: CommandIdentity, intent: unknown): string {
  if (!identityValid(identity)) fail("sync_hash_identity_invalid");
  if (intent === null || typeof intent !== "object" || Array.isArray(intent)) fail("sync_hash_intent_not_object");
  const text = `{"action":${str(identity.action)},"domain":${str(identity.domain)},"entityId":${str(identity.entityId)},`
    + `"expectedRevision":${identity.expectedRevision === null ? "null" : str(identity.expectedRevision)},`
    + `"intent":${canon(intent, 1)},"kind":${str(identity.kind)},"v":${REQUEST_HASH_VERSION}}`;
  if (new TextEncoder().encode(text).length > REQUEST_HASH_MAX_BYTES) fail("sync_hash_too_large");
  return text;
}

export interface HashedRequest {
  readonly version: typeof REQUEST_HASH_VERSION;
  readonly canonical: string;
  /** lowercase hex SHA-256 of the canonical UTF-8 bytes */
  readonly hash: string;
  /** JSON.stringify of the validated intent: the ONLY text to send for this hash. */
  readonly wire: string;
}
type Digest = (bytes: Uint8Array) => Promise<ArrayBuffer>;
const webDigest: Digest = (bytes) => {
  const subtle = (globalThis as { crypto?: { subtle?: { digest(a: string, b: Uint8Array): Promise<ArrayBuffer> } } }).crypto?.subtle;
  if (!subtle) throw new Error("sync_hash_digest_unavailable");
  return subtle.digest("SHA-256", bytes);
};

/** Validates, canonicalises and hashes a command; `wire` is what goes to the server. */
export async function hashRequest(identity: CommandIdentity, intent: unknown, digest: Digest = webDigest): Promise<HashedRequest> {
  const canonical = canonicalRequest(identity, intent);
  const sum = new Uint8Array(await digest(new TextEncoder().encode(canonical)));
  const hash = Array.from(sum, (b) => b.toString(16).padStart(2, "0")).join("");
  return Object.freeze({ version: REQUEST_HASH_VERSION, canonical, hash, wire: JSON.stringify(intent) });
}
