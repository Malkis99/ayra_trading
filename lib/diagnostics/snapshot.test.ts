import { describe, expect, it } from "vitest";
import { diagnosticSnapshot, accountFingerprint } from "./snapshot";
import type { DiagnosticKey, ReadResult } from "@/lib/storage/diagnostic-read";
import { webcrypto } from "node:crypto";

function snapshot(values: Partial<Record<DiagnosticKey, unknown>> = {}) {
  return diagnosticSnapshot((key): ReadResult => key in values ? { kind: "present", value: values[key] } : { kind: "missing" }, "fingerprint", "enabled", false, new Date("2026-12-10T10:00:00Z"));
}
describe("diagnostic allowlist", () => {
  it("does not turn missing records into confirmed zero or local economy", () => {
    const s = snapshot();
    expect(s).toMatchObject({ pending: null, failed: null, blocked: null, game: "missing", economyMark: "missing", initialSyncRecorded: null });
    expect(snapshot({ ayra_sync_outbox: [] })).toMatchObject({ pending: 0, failed: 0, blocked: 0 });
  });
  it("validates each source separately, including known zero XP/Coins", () => {
    expect(snapshot({ ayra_demo_v1: { coins: 0, xp: 0, level: 1, plan: "Free" } })).toMatchObject({ coins: "present", xp: "present", character: "missing", profile: "missing", plan: "present" });
    expect(snapshot({ ayra_demo_v1: { coins: -1, xp: null, level: 1 }, ayra_sync_outbox: {}, ayra_sync_state: { initialSyncAt: "bad" } })).toMatchObject({ coins: "error", xp: "error", outbox: "error", pending: null, syncRecord: "error" });
  });
  it("never exports journal content, account ids, email, tokens or raw errors", () => {
    const sentinel = "secret@example.com|private-trade|access-token|account-id";
    const s = snapshot({ ayra_demo_v1: { name: sentinel, coins: 12, xp: 34, level: 1, email: sentinel, profile: { appearance: {} }, equipment: {}, plan: "Pro" }, ayra_sync_outbox: [{ table: "trades", id: sentinel, version: sentinel, enqueuedAt: 1, attempts: 1, nextAttemptAt: 2, lastError: sentinel, blocked: "bad" }], ayra_sync_state: { initialSyncAt: "2026-12-10T00:00:00Z", secret: sentinel } });
    expect(JSON.stringify(s)).not.toContain(sentinel);
    expect(s).toMatchObject({ pending: 1, failed: 1, blocked: 1, initialSyncRecorded: true });
  });
  it("rejects invalid marks/modes and propagates unreadable sources without changing them", () => {
    const read = (): ReadResult => ({ kind: "unavailable" });
    expect(diagnosticSnapshot(read, "hash", "error", false, new Date())).toMatchObject({ coins: "unavailable", outbox: "unavailable", pending: null });
    expect(snapshot({ ayra_economy_mode: "cloud_active", ayra_sync_mode: "manual" })).toMatchObject({ economyMark: "cloud_active", syncMode: "manual" });
    expect(snapshot({ ayra_economy_mode: "SECRET", ayra_sync_mode: "SECRET" })).toMatchObject({ economyMark: "error", syncMode: "error" });
  });
  it("fingerprints compare same UID/project, distinguish other accounts/projects", async () => {
    Object.defineProperty(globalThis, "crypto", { configurable: true, value: webcrypto });
    const a = await accountFingerprint("https://project.example", "A");
    expect(a).toMatch(/^[a-f0-9]{64}$/);
    expect(await accountFingerprint("https://project.example", "A")).toBe(a);
    expect(await accountFingerprint("https://project.example", "B")).not.toBe(a);
    expect(await accountFingerprint("https://other.example", "A")).not.toBe(a);
  });
});
