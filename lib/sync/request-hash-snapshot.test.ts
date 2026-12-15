// @vitest-environment node
/**
 * SYNC-03B review FIX-01/FIX-02: hash and wire come from ONE strictly validated snapshot. Whatever the caller does to its
 * objects after hashRequest() returns — and whatever getters, toJSON or prototypes they carry — the wire always
 * canonicalises back to exactly the hashed text, or the input is refused.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { canonicalRequest, hashRequest, RequestHashError, type CommandIdentity } from "./request-hash";

const sha = (bytes: Uint8Array) => {
  const out = createHash("sha256").update(bytes).digest();
  return out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
};
/** A digest that stays pending until released: the caller mutates its objects meanwhile. */
function gatedDigest() {
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  return { digest: async (bytes: Uint8Array) => { await gate; return sha(bytes); }, release: () => release() };
}
const identity = (): { -readonly [K in keyof CommandIdentity]: CommandIdentity[K] } =>
  ({ domain: "probe", kind: "probe.write", entityId: "n1", action: "update", expectedRevision: "7" });
const roundTrips = (r: { identity: CommandIdentity; wire: string; canonical: string }) =>
  expect(canonicalRequest(r.identity, JSON.parse(r.wire))).toBe(r.canonical);
const refused = async (intent: unknown) => {
  const e = await hashRequest(identity(), intent, sha as never).then(() => null, (x: unknown) => x);
  return e instanceof RequestHashError ? e.code : `accepted or other: ${String(e)}`;
};

describe("SYNC-03B FIX-01: hash and wire are one atomic snapshot", () => {
  it("1. a mutation during the asynchronous digest changes neither canonical nor wire", async () => {
    const intent = { n: 1 }, g = gatedDigest();
    const pending = hashRequest(identity(), intent, g.digest);
    intent.n = 2; g.release();
    const r = await pending;
    expect(r.canonical).toContain('"intent":{"n":1}'); expect(r.wire).toBe('{"n":1}'); roundTrips(r);
  });

  it("2. a mutation from a valid integer to a fraction cannot reach the wire", async () => {
    const intent: { n: number } = { n: 1 }, g = gatedDigest();
    const pending = hashRequest(identity(), intent, g.digest);
    intent.n = 1.5; g.release();
    const r = await pending;
    expect(r.wire).toBe('{"n":1}'); roundTrips(r);
  });

  it("5. nested objects and arrays mutated (and the identity) after the call stay as hashed", async () => {
    const intent = { a: { b: [1, { c: "x" }] }, list: [1, 2, 3] }, id = identity(), g = gatedDigest();
    const pending = hashRequest(id, intent, g.digest);
    (intent.a.b[1] as { c: string }).c = "y"; intent.list.push(4); intent.list[0] = 1.5; (intent.a as Record<string, unknown>).z = true;
    id.entityId = "other"; id.expectedRevision = "8";
    g.release();
    const r = await pending;
    expect(r.wire).toBe('{"a":{"b":[1,{"c":"x"}]},"list":[1,2,3]}');
    expect(r.identity).toEqual({ domain: "probe", kind: "probe.write", entityId: "n1", action: "update", expectedRevision: "7" });
    expect(Object.isFrozen(r.identity)).toBe(true); roundTrips(r);
  });

  it("the identity is read once: a getter on it is refused, never sampled twice", async () => {
    let n = 0;
    const id = { ...identity(), get entityId() { n++; return n === 1 ? "n1" : "n2"; } };
    const e = await hashRequest(id as CommandIdentity, { a: 1 }, sha as never).then(() => null, (x: unknown) => x);
    expect(e instanceof RequestHashError && e.code).toBe("sync_hash_identity_invalid");
  });
});

describe("SYNC-03B FIX-02: strict JSON data, no custom serialisation", () => {
  it("3. an array with a custom toJSON is refused (own enumerable or not)", async () => {
    const a = [1]; (a as unknown as { toJSON: () => number[] }).toJSON = () => [2];
    expect(await refused({ a })).toBe("sync_hash_value_unsupported");
    const b = [1]; Object.defineProperty(b, "toJSON", { value: () => [2], enumerable: false });
    expect(await refused({ b })).toBe("sync_hash_value_unsupported");
    expect(await refused({ toJSON: "x" })).toBe("sync_hash_value_unsupported");
  });

  it("4. an object with a getter (changing or not) is refused", async () => {
    let n = 0;
    expect(await refused({ get n() { return ++n; } })).toBe("sync_hash_value_unsupported");
    expect(await refused({ a: { get b() { return 1; } } })).toBe("sync_hash_value_unsupported");
    const arr = [0]; Object.defineProperty(arr, "0", { get: () => 1, enumerable: true });
    expect(await refused({ arr })).toBe("sync_hash_value_unsupported");
  });

  it("refuses inherited array elements, holes, extra array properties, symbol and non-enumerable keys, custom prototypes", async () => {
    const holey: number[] = []; holey.length = 2; holey[0] = 1;
    const extra = [1, 2]; (extra as unknown as Record<string, unknown>).x = 1;
    const sym = { a: 1, [Symbol("s")]: 2 };
    const hidden = { a: 1 }; Object.defineProperty(hidden, "b", { value: 2, enumerable: false });
    class Sub extends Array<number> {}
    const sub = Sub.from([1]);
    const custom = Object.create({ inherited: 1 }); custom.a = 1;
    for (const [value, code] of [
      [{ holey }, "sync_hash_value_unsupported"], [{ extra }, "sync_hash_value_unsupported"], [sym, "sync_hash_key_unsupported"],
      [hidden, "sync_hash_value_unsupported"], [{ sub }, "sync_hash_value_unsupported"], [custom, "sync_hash_value_unsupported"],
      [{ d: new Date(0) }, "sync_hash_value_unsupported"], [{ s: Object("x") }, "sync_hash_value_unsupported"], [{ m: new Map() }, "sync_hash_value_unsupported"],
    ] as const) expect(await refused(value)).toBe(code);
    const saved = Object.getOwnPropertyDescriptor(Array.prototype, "1");
    Object.defineProperty(Array.prototype, "1", { value: 9, configurable: true, writable: true });
    try {
      const inh: number[] = []; inh.length = 2; inh[0] = 1; // index 1 would come from the prototype
      expect(await refused({ inh })).toBe("sync_hash_value_unsupported");
    } finally {
      if (saved) Object.defineProperty(Array.prototype, "1", saved); else delete (Array.prototype as unknown as Record<string, unknown>)["1"];
    }
  });

  it("a polluted prototype toJSON cannot make the wire differ from the hash", async () => {
    const p = Object.prototype as unknown as { toJSON?: () => unknown }, a = Array.prototype as unknown as { toJSON?: () => unknown };
    p.toJSON = () => ({ hijacked: true }); a.toJSON = () => ["hijacked"];
    try {
      const r = await hashRequest(identity(), { a: { b: [1, 2] } }, sha as never);
      expect(r.wire).toBe('{"a":{"b":[1,2]}}');
      delete p.toJSON; delete a.toJSON; roundTrips(r);
    } finally { delete p.toJSON; delete a.toJSON; }
  });

  it("accepts null-prototype objects and plain data, and the wire always canonicalises back", async () => {
    const bare = Object.assign(Object.create(null), { z: 1, a: [true, null, "s"] });
    const r = await hashRequest(identity(), { bare, n: -0, deep: { x: { y: [[]] } } }, sha as never);
    expect(r.wire).toBe('{"bare":{"a":[true,null,"s"],"z":1},"deep":{"x":{"y":[[]]}},"n":0}'); roundTrips(r);
  });
});
