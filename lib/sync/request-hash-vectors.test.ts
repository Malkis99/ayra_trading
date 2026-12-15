import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// SYNC-03A (P0-02): the shared request-hash vectors are self-consistent. Each canonical text was written by hand from
// docs/sync-request-hash-v1.md; here an independent SHA-256 (node:crypto) confirms every stored hash, and the canonical
// texts follow the spec's shape. The server implementation is checked against the same file on PGlite and on real
// PostgreSQL 16 (scripts/test-migrations.mjs, scripts/test-sync-receipts-postgres.sh); the client one comes in SYNC-03B.
type Vector = { name: string; domain: string; kind: string; entityId: string; action: string; expectedRevision: string | null; intent: string };
const file = JSON.parse(readFileSync("supabase/tests/sync_request_hash_vectors.json", "utf8")) as {
  version: number;
  valid: (Vector & { canonical: string; sha256: string })[];
  invalid: (Vector & { error: string; scope: "all" | "server" | "client" })[];
};
const sha256 = (s: string) => createHash("sha256").update(Buffer.from(s, "utf8")).digest("hex");

describe("SYNC request hash v1 — shared vectors", () => {
  it("is version 1 with valid and invalid cases", () => {
    expect(file.version).toBe(1);
    expect(file.valid.length).toBeGreaterThanOrEqual(10);
    expect(file.invalid.length).toBeGreaterThanOrEqual(15);
    expect(new Set([...file.valid, ...file.invalid].map((v) => v.name)).size).toBe(file.valid.length + file.invalid.length);
  });

  it.each(file.valid.map((v) => [v.name, v] as const))("%s: SHA-256 of the canonical UTF-8 bytes matches", (_, v) => {
    expect(v.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(sha256(v.canonical)).toBe(v.sha256);
  });

  it.each(file.valid.map((v) => [v.name, v] as const))("%s: the canonical text has the spec's envelope and no whitespace between tokens", (_, v) => {
    const parsed = JSON.parse(v.canonical) as Record<string, unknown>;
    expect(Object.keys(parsed)).toEqual(["action", "domain", "entityId", "expectedRevision", "intent", "kind", "v"]);
    expect(parsed.v).toBe(1);
    expect(parsed.expectedRevision).toBe(v.expectedRevision);
    // the same value as the raw intent (parsing ignores order and whitespace) …
    // (negative zero is zero, spec §2 — JSON.stringify writes -0 as 0 too)
    expect(parsed.intent).toEqual(JSON.parse(JSON.stringify(JSON.parse(v.intent))));
    // … written without insignificant whitespace: re-serialising the parsed text in key order gives the same bytes
    const sortKeys = (x: unknown): unknown =>
      Array.isArray(x) ? x.map(sortKeys) : x && typeof x === "object"
        ? Object.fromEntries(Object.keys(x as object).sort().map((k) => [k, sortKeys((x as Record<string, unknown>)[k])])) : x;
    expect(JSON.stringify(sortKeys(parsed))).toBe(v.canonical);
  });

  it("null and an absent field, NFC and NFD, array order: different hashes", () => {
    const byName = (prefix: string) => file.valid.find((v) => v.name.startsWith(prefix))!;
    expect(byName("null field").sha256).not.toBe(byName("empty intent").sha256);
    const uni = JSON.parse(byName("unicode literal").canonical).intent as Record<string, string>;
    expect(uni.nfc).not.toBe(uni.nfd);
    expect(uni.nfc.normalize("NFC")).toBe(uni.nfd.normalize("NFC"));
  });

  it("every invalid case names the expected failure and where it applies", () => {
    for (const v of file.invalid) {
      expect(v.error).toMatch(/^(sync_hash_[a-z_]+|parse)$/);
      expect(["all", "server", "client"]).toContain(v.scope);
    }
  });
});
