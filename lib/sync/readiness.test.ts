import { describe, expect, it } from "vitest";
import { assessAccountSync } from "./readiness";
import { checkpoint, observations, owner, scope } from "./fixtures.test-helper";
const ready = () => ({ owner: owner(), checkpoint: checkpoint(), domains: observations(), online: true, now: 1100, maxAgeMs: 1000 });
describe("SYNC-01 global readiness", () => {
  it("accepts fully confirmed empty domains with known zero counters", () => expect(assessAccountSync(ready())).toEqual({ status: "synced", verifiedAt: 1000 }));
  it("does not infer global success from an empty queue or a Journal-only observation", () => {
    expect(assessAccountSync({ ...ready(), domains: [] }).status).toBe("syncing");
    expect(assessAccountSync({ ...ready(), domains: observations().filter((d) => d.domain === "journal") }).status).toBe("syncing");
    for (const changes of [{ revision: null }, { pending: null }, { pending: 1 }, { state: "loading" as const }]) {
      const domains = observations(); domains[0] = { ...domains[0], ...changes };
      expect(assessAccountSync({ ...ready(), domains }).status).toBe("syncing");
    }
  });
  it.each(["error", "unsupported", "legacy", "conflict"] as const)("does not hide required %s behind other ready domains", (state) => {
    const domains = observations(); domains[0] = { ...domains[0], state };
    expect(assessAccountSync({ ...ready(), domains })).toEqual({ status: "error", reason: "domain", domains: [domains[0].domain] });
  });
  it("refuses future, absent, stale, unmatched or unknown checkpoints", () => {
    expect(assessAccountSync({ ...ready(), checkpoint: null }).status).toBe("syncing");
    for (const changes of [{ appliedCursor: null }, { serverCursor: null }, { serverCursor: "1" }, { verifiedAt: null }]) expect(assessAccountSync({ ...ready(), checkpoint: { ...checkpoint(), ...changes } }).status).toBe("syncing");
    expect(assessAccountSync({ ...ready(), now: 3000 })).toMatchObject({ status: "syncing", reason: "freshness" });
    expect(assessAccountSync({ ...ready(), checkpoint: { ...checkpoint(), verifiedAt: 1200 } }).status).toBe("error");
    expect(assessAccountSync({ ...ready(), maxAgeMs: Infinity }).status).toBe("error");
  });
  it.each(["unknown", "future"] as const)("does not call a ready-looking %s schema synced", (schema) => {
    const domains = observations(); domains[0] = { ...domains[0], schema };
    expect(assessAccountSync({ ...ready(), domains })).toMatchObject({ status: "error", reason: "domain" });
  });
  it("keeps Offline and unknown network distinct from success", () => {
    expect(assessAccountSync({ ...ready(), online: false })).toEqual({ status: "offline", reason: "network" });
    expect(assessAccountSync({ ...ready(), online: null })).toMatchObject({ status: "syncing", reason: "network" });
  });
  it("drops stale observations after A → B → A or reset, regardless of zero pending", () => {
    for (const changes of [{ authGeneration: 2 }, { spaceGeneration: 2 }, { dataEpoch: "1" }, { project: "staging" }]) expect(assessAccountSync({ ...ready(), owner: owner(changes) }).status).toBe("error");
    const domains = observations(); domains[0] = { ...domains[0], scope: scope(owner({ authGeneration: 2 })) };
    expect(assessAccountSync({ ...ready(), domains })).toMatchObject({ status: "error", reason: "scope" });
    expect(assessAccountSync({ ...ready(), owner: owner({ confirmedUserId: null }) }).status).toBe("unavailable");
    expect(assessAccountSync({ ...ready(), owner: owner({ lifecycle: "resetting" }) }).status).toBe("unavailable");
  });
  it("rejects duplicate domains, invalid counters and malformed counts", () => {
    expect(assessAccountSync({ ...ready(), domains: [...observations(), observations()[0]] }).status).toBe("error");
    for (const changes of [{ pending: -1 }, { pending: 1.5 }, { pending: Infinity }, { revision: "00" }]) {
      const domains = observations(); domains[0] = { ...domains[0], ...changes };
      expect(assessAccountSync({ ...ready(), domains }).status).toBe("error");
    }
  });
});
