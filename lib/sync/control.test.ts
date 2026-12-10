import { describe, expect, it } from "vitest";
import { decodeAccountControl, captureControlRead, controlReplyBelongs } from "./control";
import { owner, A, B, scope } from "./fixtures.test-helper";
import { syncAnswerBelongs } from "./scope";
const body = () => ({ account: A, project: "test-project", dataEpoch: "0", protocolVersion: 1, schemaVersion: 1, lifecycle: "active" });
describe("SYNC-02 control metadata", () => {
  it.each(["active", "migration_required", "clean_start_required", "resetting", "deleted"])("decodes %s without declaring write permission", (lifecycle) => {
    const value = decodeAccountControl({ ...body(), lifecycle });
    expect(value?.lifecycle).toBe(lifecycle); expect(Object.isFrozen(value)).toBe(true);
  });
  it.each([{ lifecycle: "unknown" }, { lifecycle: "ACTIVE" }, { schemaVersion: 2 }, { protocolVersion: 2 }, { dataEpoch: 0 }, { dataEpoch: "00" }, { dataEpoch: "9223372036854775808" }, { account: null }, { project: "" }, { extra: "unknown" }])("refuses malformed/future metadata %j", (edit) => expect(decodeAccountControl({ ...body(), ...edit })).toBeNull());
  it("does not default missing fields or round bigint", () => {
    expect(decodeAccountControl({})).toBeNull(); expect(decodeAccountControl(null)).toBeNull();
    expect(decodeAccountControl({ ...body(), dataEpoch: "9007199254740993" })?.dataEpoch).toBe("9007199254740993");
  });
  it("discovers unknown control only for verified owner", () => {
    const current = owner({ dataEpoch: null, lifecycle: "unknown" });
    const request = captureControlRead(current)!;
    expect(controlReplyBelongs(request, decodeAccountControl(body())!, current)).toBe(true);
    expect(captureControlRead(owner({ activeSpace: "guest", loadedSpace: "guest", confirmedUserId: null }))).toBeNull();
  });
  it("drops A → Guest → B → A answers, changed project and changed observed epoch", () => {
    const request = captureControlRead(owner())!, reply = decodeAccountControl(body())!;
    for (const now of [owner({ confirmedUserId: null }), owner({ confirmedUserId: B, activeSpace: `account:${B}`, loadedSpace: `account:${B}` }), owner({ authGeneration: 2 }), owner({ spaceGeneration: 2 }), owner({ project: "other-project" }), owner({ dataEpoch: "1" }), owner({ lifecycle: "deleted" }), owner({ lifecycle: "resetting" }), owner({ lifecycle: "clean_start_required" })]) expect(controlReplyBelongs(request, reply, now)).toBe(false);
    expect(controlReplyBelongs(request, { ...reply, account: B }, owner())).toBe(false);
  });
  it("does not revive terminal/resetting control with an active answer", () => {
    for (const lifecycle of ["deleted", "resetting"] as const) {
      const now = owner({ lifecycle });
      expect(controlReplyBelongs(captureControlRead(now)!, decodeAccountControl(body())!, now)).toBe(false);
    }
  });
  it("learns newer metadata but never treats it as an old domain ACK", () => {
    const reply = decodeAccountControl({ ...body(), dataEpoch: "1" })!;
    expect(controlReplyBelongs(captureControlRead(owner())!, reply, owner())).toBe(true);
    expect(syncAnswerBelongs(scope(), reply, owner())).toBe(false);
    expect(controlReplyBelongs(captureControlRead(owner({ dataEpoch: "1" }))!, decodeAccountControl(body())!, owner({ dataEpoch: "1" }))).toBe(false);
    expect(syncAnswerBelongs(scope(), decodeAccountControl(body())!, owner({ lifecycle: "deleted" }))).toBe(false);
  });
});
