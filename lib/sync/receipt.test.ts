import { describe, expect, it } from "vitest";
import { commandAnswerBelongs, decodeCommandAnswer } from "./receipt";
import { A, B, owner, scope } from "./fixtures.test-helper";

const OP = "20000000-0000-4000-8000-000000000001";
const applied = (edits: Record<string, unknown> = {}) => ({ status: "done", operationId: OP, dataEpoch: "1", outcome: "applied", revision: "7", cursor: "7", conflictReason: null, conflictRevision: null, ...edits });
const conflict = (edits: Record<string, unknown> = {}) => ({ status: "replay", operationId: OP, dataEpoch: "1", outcome: "conflict", revision: null, cursor: null, conflictReason: "revision", conflictRevision: "6", ...edits });

describe("SYNC-03B command answer (receipt_answer of 0029)", () => {
  it("decodes applied and conflict answers, frozen", () => {
    expect(decodeCommandAnswer(applied())?.outcome).toBe("applied");
    expect(decodeCommandAnswer(conflict())?.conflictReason).toBe("revision");
    expect(decodeCommandAnswer(conflict({ conflictReason: "missing", conflictRevision: null }))).not.toBeNull();
    expect(Object.isFrozen(decodeCommandAnswer(applied()))).toBe(true);
  });
  it.each([
    applied({ cursor: "8" }), applied({ revision: 7 }), applied({ revision: "0", cursor: "0" }), applied({ conflictReason: "exists" }),
    applied({ status: "open" }), applied({ dataEpoch: "0" }), applied({ operationId: "x" }), applied({ extra: 1 }),
    conflict({ cursor: "7" }), conflict({ conflictReason: "other" }), conflict({ conflictReason: "missing" }),
    conflict({ conflictReason: "revision", conflictRevision: null }), { ...applied(), outcome: "unknown" }, null, [],
  ])("refuses a corrupted answer %j", (input) => expect(decodeCommandAnswer(input)).toBeNull());
  it("belongs only to its operation, epoch and owner", () => {
    const s = scope(owner({ dataEpoch: "1" })), header = { operationId: OP, dataEpoch: "1", project: "test-project" };
    const answer = decodeCommandAnswer(applied())!;
    expect(commandAnswerBelongs(s, header, answer, owner({ dataEpoch: "1" }))).toBe(true);
    expect(commandAnswerBelongs(s, { ...header, operationId: "20000000-0000-4000-8000-000000000002" }, answer, owner({ dataEpoch: "1" }))).toBe(false);
    expect(commandAnswerBelongs(s, { ...header, dataEpoch: "2" }, answer, owner({ dataEpoch: "1" }))).toBe(false);
    for (const now of [owner({ confirmedUserId: B, activeSpace: `account:${B}`, loadedSpace: `account:${B}`, dataEpoch: "1" }), owner({ dataEpoch: "2" }), owner({ dataEpoch: "1", lifecycle: "deleted" })])
      expect(commandAnswerBelongs(s, header, answer, now)).toBe(false);
    expect(A).not.toBe(B);
  });
});
