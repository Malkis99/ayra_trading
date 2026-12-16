// @vitest-environment node
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { canonicalRequest, hashRequest, RequestHashError, REQUEST_HASH_VERSION, type CommandIdentity } from "./request-hash";

const create: CommandIdentity = { domain: "probe", kind: "probe.write", entityId: "n1", action: "create", expectedRevision: null };
const sha = (s: string) => createHash("sha256").update(Buffer.from(s, "utf8")).digest("hex");
const code = (f: () => unknown) => { try { f(); return "ok"; } catch (e) { return e instanceof RequestHashError ? e.code : `other: ${String(e)}`; } };

describe("SYNC-03B client request hash v1", () => {
  it("hashes with Web Crypto by default and sends exactly the hashed intent snapshot", async () => {
    const intent = { b: [3, 1, 2], a: { y: null, x: "Привет 🚀" }, n: -0 };
    const r = await hashRequest(create, intent);
    expect(r.version).toBe(REQUEST_HASH_VERSION);
    expect(r.canonical).toBe('{"action":"create","domain":"probe","entityId":"n1","expectedRevision":null,"intent":{"a":{"x":"Привет 🚀","y":null},"b":[3,1,2],"n":0},"kind":"probe.write","v":1}');
    expect(r.hash).toBe(sha(r.canonical));
    expect(r.wire).toBe('{"a":{"x":"Привет 🚀","y":null},"b":[3,1,2],"n":0}'); // the snapshot's text = the intent of canonical
    expect(JSON.parse(r.wire)).toEqual({ ...intent, n: 0 });
    // the wire parses back to the very value hashed: the server canonicalises it to the same text
    expect(canonicalRequest(create, JSON.parse(r.wire))).toBe(r.canonical);
    expect(Object.isFrozen(r)).toBe(true);
  });

  it("agrees with the shared 5000-value parity set the server checks on PGlite and PostgreSQL 16", () => {
    const pairs = JSON.parse(execFileSync(process.execPath, ["scripts/sync-number-parity.mjs", "5000"], { encoding: "utf8" })) as [string, string][];
    expect(pairs).toHaveLength(5000);
    let agree = 0;
    for (const [wire, expected] of pairs) {
      let got: string;
      try { got = JSON.parse(canonicalRequest(create, { n: JSON.parse(wire) })).intent.n.toString(); } catch (e) { got = e instanceof RequestHashError && e.code === "sync_hash_number_unsupported" ? "REJECT" : "ERROR"; }
      if (got === expected) agree++;
    }
    expect(agree).toBe(5000);
  });

  it.each([
    ["undefined", { a: undefined }], ["a function", { a: () => 1 }], ["a symbol", { a: Symbol("s") }], ["a bigint", { a: BigInt(1) }],
    ["a Date", { a: new Date(0) }], ["a Map", { a: new Map() }], ["a class instance", { a: new (class X { v = 1; })() }],
    ["a toJSON object", { a: { toJSON: () => 1 } }], ["a sparse array", { a: [1, , 3] }], ["NaN", { a: NaN }], ["Infinity", { a: Infinity }],
    ["a fraction", { a: 0.1 }], ["2^53", { a: 2 ** 53 }],
  ])("refuses %s — JSON.stringify would drop or transform it", (_, intent) => {
    expect(code(() => canonicalRequest(create, intent))).toMatch(/^sync_hash_(value|number)_unsupported$/);
  });

  it("refuses strings with U+0000 or a lone surrogate, non-ASCII or malformed keys, too deep or too large intents", () => {
    expect(code(() => canonicalRequest(create, { s: "a\u0000b" }))).toBe("sync_hash_string_unsupported");
    expect(code(() => canonicalRequest(create, { s: "\ud800" }))).toBe("sync_hash_string_unsupported");
    expect(code(() => canonicalRequest(create, { s: "\udc00x" }))).toBe("sync_hash_string_unsupported");
    expect(code(() => canonicalRequest(create, { s: "🚀" }))).toBe("ok");
    expect(code(() => canonicalRequest(create, { "ключ": 1 }))).toBe("sync_hash_key_unsupported");
    expect(code(() => canonicalRequest(create, { "a-b": 1 }))).toBe("sync_hash_key_unsupported");
    let deep: Record<string, unknown> = {}; for (let i = 0; i < 16; i++) deep = { a: deep };
    expect(code(() => canonicalRequest(create, deep))).toBe("sync_hash_too_deep");
    expect(code(() => canonicalRequest(create, (deep.a as Record<string, unknown>)))).toBe("ok");
    expect(code(() => canonicalRequest(create, { s: "x".repeat(65536) }))).toBe("sync_hash_too_large");
    expect(code(() => canonicalRequest(create, []))).toBe("sync_hash_intent_not_object");
    expect(code(() => canonicalRequest(create, null))).toBe("sync_hash_intent_not_object");
  });

  it("keeps null distinct from an absent field and the array order significant", () => {
    expect(canonicalRequest(create, { a: null })).not.toBe(canonicalRequest(create, {}));
    expect(canonicalRequest(create, { a: [1, 2] })).not.toBe(canonicalRequest(create, { a: [2, 1] }));
    expect(canonicalRequest(create, { b: 1, a: 2 })).toBe(canonicalRequest(create, { a: 2, b: 1 }));
  });

  it("checks the identity: decimal bigint revisions only for update/delete, never 0, leading zeros or above bigint", () => {
    const upd = (expectedRevision: string | null): CommandIdentity => ({ ...create, action: "update", expectedRevision });
    expect(code(() => canonicalRequest(upd("9223372036854775807"), {}))).toBe("ok");
    for (const bad of ["0", "01", "9223372036854775808", "-1", "1.0", null]) expect(code(() => canonicalRequest(upd(bad), {}))).toBe("sync_hash_identity_invalid");
    expect(code(() => canonicalRequest({ ...create, expectedRevision: "1" }, {}))).toBe("sync_hash_identity_invalid");
    expect(code(() => canonicalRequest({ ...create, domain: "Bad" }, {}))).toBe("sync_hash_identity_invalid");
    expect(code(() => canonicalRequest({ ...create, entityId: " x" }, {}))).toBe("sync_hash_identity_invalid");
    expect(code(() => canonicalRequest({ ...create, action: "upsert" as never }, {}))).toBe("sync_hash_identity_invalid");
  });
});
