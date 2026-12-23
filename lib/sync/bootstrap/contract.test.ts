// @vitest-environment node
/** SYNC-05B step 4: only a complete, self-consistent answer is an answer. */
import { describe, expect, it } from "vitest";
import { A } from "../fixtures.test-helper";
import { coverage, envelope } from "./bootstrap.test-helper";
import { decodeBootstrapAnswer, decodeProvisionAnswer } from "./contract";

const active = { dataEpoch: "5", controlRevision: "7", lifecycle: "active" } as const;
const existing = () => envelope(A, active);

describe("bootstrap answer", () => {
  it("accepts one story per status and freezes it", () => {
    const a = decodeBootstrapAnswer(existing())!;
    expect(a).toMatchObject({ account: A, eligibility: { status: "existing", reason: "active" }, control: active, head: "0" });
    expect(a.coverage).toHaveLength(13);
    expect(Object.isFrozen(a) && Object.isFrozen(a.coverage) && Object.isFrozen(a.eligibility)).toBe(true);
    expect(decodeBootstrapAnswer(envelope(A, null))?.eligibility.status).toBe("new_eligible");
    expect(decodeBootstrapAnswer(envelope(A, null, { status: "legacy", reason: "server_trace:journal_trades" }))?.eligibility.reason).toBe("server_trace:journal_trades");
    expect(decodeBootstrapAnswer(envelope(A, null, { status: "undetermined", reason: "fence_continuity_lost" }))?.control).toBeNull();
    expect(decodeBootstrapAnswer(envelope(A, { ...active, lifecycle: "deleted" }))?.eligibility.status).toBe("blocked");
    expect(decodeBootstrapAnswer({ ...envelope(A, null), eligibility: { status: "blocked", reason: "deleted" } })?.eligibility.status).toBe("blocked");
  });

  const cases: Array<[string, () => unknown]> = [
    ["not an object", () => "ok"], ["an array", () => [existing()]],
    ["a missing key", () => { const { head: _head, ...rest } = existing(); return rest; }],
    ["an extra key", () => ({ ...existing(), hydrated: true })],
    ["a foreign protocol", () => ({ ...existing(), protocolVersion: 2 })], ["a foreign schema", () => ({ ...existing(), schemaVersion: 1 })],
    ["a numeric epoch", () => ({ ...existing(), control: { ...active, dataEpoch: 5 } })], ["epoch zero", () => ({ ...existing(), control: { ...active, dataEpoch: "0" } })],
    ["existing without control", () => ({ ...existing(), control: null })], ["existing without head", () => ({ ...existing(), head: null })],
    ["existing with a foreign lifecycle", () => ({ ...existing(), eligibility: { status: "existing", reason: "resetting" } })],
    ["existing but deleted", () => ({ ...existing(), control: { ...active, lifecycle: "deleted" }, eligibility: { status: "existing", reason: "deleted" } })],
    ["new with a control record", () => ({ ...existing(), eligibility: { status: "new_eligible", reason: null }, head: null })],
    ["new with a reason", () => ({ ...envelope(A, null), eligibility: { status: "new_eligible", reason: "policy_missing" } })],
    ["new with a head", () => ({ ...envelope(A, null), head: "0" })],
    ["legacy without a reason", () => envelope(A, null, { status: "legacy", reason: null })],
    ["legacy with a control record", () => ({ ...existing(), eligibility: { status: "legacy", reason: "writers_enabled" }, head: null })],
    ["blocked with a live control record", () => ({ ...existing(), eligibility: { status: "blocked", reason: "deleted" }, head: null })],
    ["an unknown status", () => ({ ...envelope(A, null), eligibility: { status: "new", reason: null } })],
    ["an omitted domain", () => ({ ...existing(), coverage: coverage().slice(1) })],
    ["a repeated domain", () => ({ ...existing(), coverage: [...coverage().slice(1), coverage()[1]] })],
    ["an unknown domain", () => ({ ...existing(), coverage: [...coverage().slice(1), { domain: "wallet", state: "complete" }] })],
    ["an unknown coverage state", () => ({ ...existing(), coverage: coverage("synced") })],
    ["a snapshot nobody can read yet", () => ({ ...existing(), snapshot: { coins: 0 } })],
    ["a repeated capability", () => ({ ...existing(), capabilities: ["a", "a"] })],
  ];
  it.each(cases)("refuses %s", (_name, make) => { expect(decodeBootstrapAnswer(make())).toBeNull(); });
});

describe("provisioning answer (§9.1)", () => {
  const base = { outcome: "provisioned", ...active, audit: "present", provenance: "rpc" };
  it("accepts A1–A5", () => {
    for (const v of [base, { ...base, outcome: "replay" }, { ...base, outcome: "replay", lifecycle: "migration_required" },
      { ...base, outcome: "replay", audit: "absent", provenance: "other_path" }, { ...base, outcome: "replay", audit: "absent", provenance: "concurrent_other_path" }])
      expect(decodeProvisionAnswer(v)).toEqual(v);
  });
  it("refuses contradictions", () => {
    for (const v of [null, {}, { ...base, extra: 1 }, { ...base, audit: "absent" }, { ...base, provenance: "other_path" }, { ...base, lifecycle: "resetting" },
      { ...base, outcome: "replay", lifecycle: "deleted" }, { ...base, outcome: "replay", audit: "absent" }, { ...base, dataEpoch: "0" }, { ...base, dataEpoch: 5 }, { ...base, outcome: "ok" }])
      expect(decodeProvisionAnswer(v)).toBeNull();
  });
});
