import { describe, expect, it } from "vitest";
import { captureSyncScope, isServerCounter, syncAnswerBelongs } from "./scope";
import { A, B, owner, scope } from "./fixtures.test-helper";

describe("SYNC-01 scope and counters", () => {
  it.each(["0", "1", "9007199254740993", "9223372036854775807"])("keeps exact bigint wire value %s", (v) => expect(isServerCounter(v)).toBe(true));
  it.each([null, undefined, 0, Number.MAX_SAFE_INTEGER + 1, "", "00", "-1", "1.0", "1e3", " 1", "9223372036854775808", "9".repeat(200)])("rejects unknown/invalid counter %s", (v) => expect(isServerCounter(v)).toBe(false));
  it("does not fabricate a scope from Guest, cached UID, unknown epoch or mismatched loaded space", () => {
    for (const edit of [{ confirmedUserId: null }, { dataEpoch: null }, { activeSpace: "guest", loadedSpace: "guest" }, { loadedSpace: null }, { confirmedUserId: B }, { authGeneration: NaN }, { project: "" }]) expect(captureSyncScope(owner(edit))).toBeNull();
  });
  it("accepts the same owner/project/epoch/generations, including known epoch zero", () => {
    expect(syncAnswerBelongs(scope(), { account: A, project: "test-project", dataEpoch: "0" }, owner())).toBe(true);
    expect(Object.isFrozen(scope())).toBe(true);
  });
  it("drops late A after Guest, B or a fresh sign-in of A, even if active UID later matches again", () => {
    const captured = scope(); const answer = { account: A, project: "test-project", dataEpoch: "0" };
    for (const edit of [{ activeSpace: "guest", loadedSpace: "guest", confirmedUserId: null }, { activeSpace: `account:${B}`, loadedSpace: `account:${B}`, confirmedUserId: B }, { authGeneration: 2 }, { spaceGeneration: 2 }, { project: "staging" }, { dataEpoch: "1" }, { lifecycle: "resetting" as const }, { lifecycle: "deleted" as const }]) expect(syncAnswerBelongs(captured, answer, owner(edit))).toBe(false);
    expect(syncAnswerBelongs(captured, { ...answer, account: B }, owner())).toBe(false);
    expect(syncAnswerBelongs(captured, { ...answer, dataEpoch: "1" }, owner())).toBe(false);
  });
});
