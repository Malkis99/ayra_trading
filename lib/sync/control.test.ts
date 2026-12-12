import { describe, expect, it } from "vitest";
import { decodeAccountControl, captureControlRead, controlReplyBelongs, type AccountControl } from "./control";
import { owner, A, B, scope } from "./fixtures.test-helper";
import { syncAnswerBelongs } from "./scope";
const body = () => ({ account: A, project: "test-project", dataEpoch: "0", controlRevision: "0", protocolVersion: 1, schemaVersion: 2, lifecycle: "active" });
const reply = (edits: Partial<AccountControl> = {}) => decodeAccountControl({ ...body(), ...edits })!;
describe("SYNC-02 versioned control metadata", () => {
  it.each(["active", "migration_required", "clean_start_required", "resetting", "deleted"])("decodes %s without declaring write permission", (lifecycle) => {
    const value = decodeAccountControl({ ...body(), lifecycle });
    expect(value?.lifecycle).toBe(lifecycle); expect(Object.isFrozen(value)).toBe(true);
  });
  it.each([{ lifecycle: "unknown" }, { lifecycle: "ACTIVE" }, { schemaVersion: 1 }, { schemaVersion: 3 }, { protocolVersion: 2 }, { dataEpoch: 0 }, { dataEpoch: "00" }, { dataEpoch: "9223372036854775808" }, { controlRevision: 0 }, { controlRevision: null }, { controlRevision: "00" }, { controlRevision: "9223372036854775808" }, { account: null }, { project: "" }, { extra: "unknown" }])("refuses malformed/future metadata %j", (edit) => expect(decodeAccountControl({ ...body(), ...edit })).toBeNull());
  it("does not default missing revision or round bigint", () => {
    const v: Partial<ReturnType<typeof body>> = body(); delete v.controlRevision;
    expect(decodeAccountControl(v)).toBeNull(); expect(decodeAccountControl({})).toBeNull(); expect(decodeAccountControl(null)).toBeNull();
    expect(reply({ dataEpoch: "9007199254740993", controlRevision: "9007199254740993" }).controlRevision).toBe("9007199254740993");
  });
  it("discovers unknown control only for verified owner and accepts a newer concurrent discovery", () => {
    const unknown = owner({ dataEpoch: null, controlRevision: null, lifecycle: "unknown" });
    const request = captureControlRead(unknown)!;
    expect(controlReplyBelongs(request, reply(), unknown)).toBe(true);
    expect(controlReplyBelongs(request, reply({ controlRevision: "1", lifecycle: "migration_required" }), owner())).toBe(true);
    expect(captureControlRead(owner({ activeSpace: "guest", loadedSpace: "guest", confirmedUserId: null }))).toBeNull();
    expect(captureControlRead(owner({ controlRevision: null }))).toBeNull();
  });
  it("keeps A -> Guest -> B -> A and project generation fences", () => {
    const request = captureControlRead(owner())!;
    for (const now of [owner({ confirmedUserId: null }), owner({ confirmedUserId: B, activeSpace: `account:${B}`, loadedSpace: `account:${B}` }), owner({ authGeneration: 2 }), owner({ spaceGeneration: 2 }), owner({ project: "other-project" })]) expect(controlReplyBelongs(request, reply({ controlRevision: "9" }), now)).toBe(false);
    expect(controlReplyBelongs(request, reply({ account: B }), owner())).toBe(false);
  });
  it("accepts legitimate reset completion at the same epoch with a newer server revision", () => {
    const now = owner({ dataEpoch: "1", controlRevision: "3", lifecycle: "resetting" });
    expect(controlReplyBelongs(captureControlRead(now)!, reply({ dataEpoch: "1", controlRevision: "4", lifecycle: "active" }), now)).toBe(true);
  });
  it("rejects delayed active after newer migration_required even if lifecycle matches the request again", () => {
    const before = owner({ lifecycle: "migration_required" }), request = captureControlRead(before)!;
    expect(controlReplyBelongs(request, reply({ controlRevision: "2", lifecycle: "migration_required" }), before)).toBe(true);
    const now = owner({ controlRevision: "2", lifecycle: "migration_required" });
    expect(controlReplyBelongs(request, reply({ controlRevision: "1" }), now)).toBe(false);
  });
  it("converges for concurrent replies in either arrival order", () => {
    for (const revisions of [["1", "2"], ["2", "1"]]) {
      let now = owner(); const request = captureControlRead(now)!;
      for (const revision of revisions) {
        const value = reply({ controlRevision: revision, lifecycle: revision === "1" ? "clean_start_required" : "migration_required" });
        if (controlReplyBelongs(request, value, now)) now = { ...now, dataEpoch: value.dataEpoch, controlRevision: value.controlRevision, lifecycle: value.lifecycle };
      }
      expect(now).toMatchObject({ controlRevision: "2", lifecycle: "migration_required" });
    }
  });
  it("accepts identical replay but rejects contradictory equal-revision metadata", () => {
    const request = captureControlRead(owner())!;
    expect(controlReplyBelongs(request, reply(), owner())).toBe(true);
    for (const edits of [{ lifecycle: "migration_required" as const }, { dataEpoch: "1" }, { project: "other" }, { account: B }]) expect(controlReplyBelongs(request, reply(edits), owner())).toBe(false);
  });
  it("rejects an older epoch even with newer revision and compares bigint exactly", () => {
    const now = owner({ dataEpoch: "1", controlRevision: "9007199254740993" }), request = captureControlRead(now)!;
    expect(controlReplyBelongs(request, reply({ controlRevision: "9007199254740994" }), now)).toBe(false);
    expect(controlReplyBelongs(request, reply({ dataEpoch: "1", controlRevision: "9007199254740992" }), now)).toBe(false);
    expect(controlReplyBelongs(request, reply({ dataEpoch: "1", controlRevision: "9007199254740994" }), now)).toBe(true);
  });
  it("never revives deleted, even with a newer revision or epoch", () => {
    const now = owner({ controlRevision: "2", lifecycle: "deleted" }), request = captureControlRead(now)!;
    expect(controlReplyBelongs(request, reply({ controlRevision: "2", lifecycle: "deleted" }), now)).toBe(true);
    expect(controlReplyBelongs(request, reply({ controlRevision: "3" }), now)).toBe(false);
    expect(controlReplyBelongs(request, reply({ controlRevision: "3", dataEpoch: "1" }), now)).toBe(false);
  });
  it("never treats newly learned epoch metadata as an old domain ACK", () => {
    const value = reply({ dataEpoch: "1", controlRevision: "1" });
    expect(controlReplyBelongs(captureControlRead(owner())!, value, owner())).toBe(true);
    expect(syncAnswerBelongs(scope(), value, owner())).toBe(false);
    expect(syncAnswerBelongs(scope(), reply(), owner({ lifecycle: "deleted" }))).toBe(false);
  });
});
