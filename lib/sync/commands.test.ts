import { describe, expect, it } from "vitest";
import { readCommandHeader, receiptMatches } from "./commands";
import { A, B, owner, scope } from "./fixtures.test-helper";
const op = "00000000-0000-4000-8000-000000000099";
const body = (edits: Record<string, unknown> = {}) => ({ protocolVersion: 1, operationId: op, project: "test-project", dataEpoch: "0", domain: "profile", kind: "profile.edit", entityId: "profile", expectedRevision: "0", payload: { bio: "test" }, ...edits });
describe("SYNC-01 command headers are not executable payload validation", () => {
  it("preserves unvalidated payload explicitly and never emits a caller UID", () => {
    const payload = { coins: 999, arbitrary: true };
    const read = readCommandHeader(body({ payload }), owner());
    expect(read.ok).toBe(true);
    if (!read.ok) throw new Error("header failed");
    expect(read.unvalidatedPayload).toBe(payload);
    expect(read.header).not.toHaveProperty("payload");
    expect(read.header).not.toHaveProperty("userId");
    expect(Object.isFrozen(read.header)).toBe(true);
  });
  it("canonicalizes UUID operation ids before receipt matching", () => {
    const read = readCommandHeader(body({ operationId: "a0000000-0000-4000-8000-000000000099".toUpperCase() }), owner());
    expect(read.ok).toBe(true);
    if (read.ok) expect(read.header.operationId).toBe("a0000000-0000-4000-8000-000000000099");
  });
  it.each([{ userId: B }, { protocolVersion: 2 }, { expectedRevision: undefined }, { expectedRevision: 0 }, { dataEpoch: null }, { dataEpoch: "1" }, { project: "staging" }, { operationId: "" }, { entityId: " " }, { kind: "game.replace" }, { kind: "economy.setBalance" }, { kind: "__proto__" }, { kind: "economy.claim", domain: "profile" }])("rejects malformed/future/bulk/foreign metadata %j", (edit) => expect(readCommandHeader(body(edit), owner()).ok).toBe(false));
  it("requires explicit create-vs-update revision and a complete envelope", () => {
    expect(readCommandHeader(body({ expectedRevision: null }), owner()).ok).toBe(true);
    const v = body(); delete (v as Partial<typeof v>).expectedRevision;
    expect(readCommandHeader(v, owner()).ok).toBe(false);
    expect(readCommandHeader(null, owner()).ok).toBe(false);
  });
  it.each(["resetting", "deleted", "clean_start_required", "migration_required", "unknown"] as const)("blocks lifecycle %s", (lifecycle) => expect(readCommandHeader(body(), owner({ lifecycle })).ok).toBe(false));
  it("does not acknowledge another payload/epoch/project/account or old owner generation", () => {
    const read = readCommandHeader(body(), owner()); if (!read.ok) throw new Error("header failed");
    const hash = "a".repeat(64);
    const receipt = { account: A, project: "test-project", dataEpoch: "0", operationId: op, requestHash: hash };
    expect(receiptMatches(scope(), read.header, hash, receipt, owner())).toBe(true);
    for (const edit of [{ account: B }, { project: "staging" }, { dataEpoch: "1" }, { operationId: A }, { requestHash: "b".repeat(64) }]) expect(receiptMatches(scope(), read.header, hash, { ...receipt, ...edit }, owner())).toBe(false);
    expect(receiptMatches(scope(), read.header, hash, receipt, owner({ authGeneration: 2 }))).toBe(false);
    expect(receiptMatches(scope(), read.header, hash, receipt, owner({ dataEpoch: "1" }))).toBe(false);
    expect(receiptMatches(scope(), read.header, "invalid", receipt, owner())).toBe(false);
  });
});
