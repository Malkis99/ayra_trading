// @vitest-environment node
/** SYNC-06: equal content ⇒ equal hash; different content or type ⇒ different hash; unknown values are errors. */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { encodeRecord, encodeText, UnsupportedValue, wellFormed, type Digest } from "./encode";

const digest: Digest = (bytes) => crypto.subtle.digest("SHA-256", bytes as BufferSource);
const hash = async (v: unknown) => (await encodeRecord(v, digest)).hash;

describe("texts", () => {
  it("are hashed as their exact UTF-8, like the Q4 snapshot upload", async () => {
    const text = '{"имя":"Гиви"}';
    expect(await encodeText(text, digest)).toEqual({ hash: createHash("sha256").update(text, "utf8").digest("hex"), bytes: Buffer.byteLength(text) });
  });
  it("two different ill-formed texts do not share a hash", async () => {
    expect([wellFormed("😀"), wellFormed("a\uD800"), wellFormed("\uDC00a"), wellFormed("\uD800\uD800\uDC00")]).toEqual([true, false, false, false]);
    expect((await encodeText("\uD800", digest)).hash).not.toBe((await encodeText("\uD801", digest)).hash);
  });
  it("SM-002: an ill-formed text never shares its hash with a well-formed one, not even with its own JSON form", async () => {
    const lone = "\uD800";
    expect((await encodeText(lone, digest)).hash).not.toBe((await encodeText(JSON.stringify(lone), digest)).hash);
    // the mark must be a byte no UTF-8 text can contain, or some other well-formed text would still meet it
    expect((await encodeText(lone, digest)).hash).toBe(createHash("sha256").update(Buffer.from([0xff])).update(JSON.stringify(lone)).digest("hex"));
  });
});

describe("records", () => {
  it("do not depend on the order of keys, Blob vs. re-created Blob, or a view's offset", async () => {
    expect(await hash({ a: 1, b: { c: 2, d: 3 } })).toBe(await hash({ b: { d: 3, c: 2 }, a: 1 }));
    expect(await hash(new Blob(["xy"], { type: "image/png" }))).toBe(await hash(new Blob(["x", "y"], { type: "image/png" })));
    expect(await hash(new Uint8Array([0, 7, 8]).subarray(1))).toBe(await hash(new Uint8Array([7, 8])));
  });
  it("SM-003: a file's modification time is not content (a downloaded copy is the same file); its name and type are", async () => {
    const file = (name: string, type: string, lastModified: number) => new File(["x"], name, { type, lastModified });
    expect(await hash(file("a.png", "image/png", 1))).toBe(await hash(file("a.png", "image/png", 2)));
    expect(new Set([await hash(file("a.png", "image/png", 1)), await hash(file("b.png", "image/png", 1)), await hash(file("a.png", "image/gif", 1))]).size).toBe(3);
  });
  it("every pair of different values differs", async () => {
    const values: unknown[] = [null, undefined, false, 0, -0, NaN, "", "0", BigInt(0), "null", [], {}, [undefined], [null], new Array(1), { a: undefined }, { a: null }, new Date(0), new Date(NaN), "1970",
      /a/, /a/i, new Map(), new Map([[1, 2]]), new Set(), new Set([1]), [[1], 2], [1, [2]], new ArrayBuffer(1), new Uint8Array(1), new Int8Array(1), new Uint8Array(2), new Uint8Array([1]),
      new Blob([new Uint8Array(1)]), new Blob([new Uint8Array(1)], { type: "image/png" }), ["s", ""], { s: "" }, "\uD800", "\uD801"];
    const hashes = await Promise.all(values.map(hash));
    expect(new Set(hashes).size).toBe(values.length);
  });
  it("counts binary size", async () => { expect((await encodeRecord({ bytes: new ArrayBuffer(1000) }, digest)).bytes).toBeGreaterThan(1000); });
  it("refuses what it cannot represent; a repeated (not cyclic) reference is fine", async () => {
    const cycle: Record<string, unknown> = {}; cycle.self = cycle;
    let deep: unknown = 1; for (let i = 0; i < 300; i++) deep = [deep];
    for (const v of [cycle, deep, () => 1, Symbol("x"), new Error("x"), Promise.resolve()]) await expect(encodeRecord(v, digest)).rejects.toBeInstanceOf(UnsupportedValue);
    const shared = { x: 1 };
    expect(await hash([shared, shared])).toBe(await hash([{ x: 1 }, { x: 1 }]));
  });
});
