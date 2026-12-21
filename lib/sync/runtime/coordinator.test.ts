// @vitest-environment node
/** SYNC-05 coordinator: lifecycle, leadership between tabs, delivery, retry/recovery, no background work after stop. */
import "fake-indexeddb/auto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createSyncCoordinator } from "./coordinator";
import { op, scenario } from "./runtime.test-helper";

describe("SYNC-05 coordinator lifecycle", () => {
  it("needs an explicit transport; the runtime source never touches the network by itself", () => {
    expect(() => createSyncCoordinator({ store: {} as never, transport: undefined as never, now: () => { throw new Error(); } })).toThrow(TypeError);
    const dir = join(__dirname);
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".ts") && !n.includes(".test"))) {
      const src = readFileSync(join(dir, f), "utf8");
      expect(src).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|navigator\.sendBeacon/);
    }
  });

  it("start → LEADER after delivering; stop leaves no timer, no request and releases the lease", async () => {
    const t = await scenario();
    await t.enqueue();
    const seen: string[] = [];
    const c = t.coordinator({ onState: (s) => seen.push(s.state) });
    c.start(); c.start();
    await t.clock.advance(0);
    expect(await t.states()).toEqual([[op(1), "applied", 1]]);
    expect(c.status().state).toBe("LEADER");
    await c.stop();
    expect(c.status()).toMatchObject({ state: "STOPPED", reason: "stopped", leader: false });
    expect(t.clock.pending()).toBe(0);
    expect((await t.store.readLease("test-project", t.o.get().confirmedUserId!))?.holder).toBeNull();
    const before = t.server.sends.length + t.server.reads.length;
    await t.enqueue();
    await t.clock.advance(120_000);
    expect(t.server.sends.length + t.server.reads.length).toBe(before);
    expect(seen).toEqual(["SYNCING", "LEADER", "STOPPED"]);
  });

  it("no owner scope (guest, no epoch, not active) → BLOCKED no_scope, nothing scheduled", async () => {
    const t = await scenario();
    t.o.set({ lifecycle: "resetting" });
    const c = t.coordinator();
    c.start();
    expect(c.status()).toMatchObject({ state: "BLOCKED", reason: "no_scope" });
    expect(t.clock.pending()).toBe(0);
  });

  it("offline: no request at all; the online event resumes at once", async () => {
    let online = false;
    const listeners = new Set<() => void>();
    const t = await scenario({ network: { isOnline: () => online, subscribe: (l) => { listeners.add(l); return () => listeners.delete(l); } } });
    await t.enqueue();
    const c = t.coordinator();
    c.start();
    await t.clock.advance(30_000);
    expect(c.status().state).toBe("OFFLINE");
    expect(t.server.sends.length + t.server.reads.length).toBe(0);
    online = true; listeners.forEach((l) => l());
    await t.clock.advance(0);
    expect(await t.states()).toEqual([[op(1), "applied", 1]]);
    await c.stop();
    expect(listeners.size).toBe(0);
  });
});

describe("SYNC-05 multi-tab leadership", () => {
  it("several coordinators started together: one leader delivers, the others follow; every command is sent once", async () => {
    const t = await scenario();
    for (let i = 0; i < 6; i++) await t.enqueue();
    const tabs = [t.coordinator(), t.coordinator(), t.coordinator()];
    tabs.forEach((c) => c.start());
    await t.clock.advance(0);
    await t.clock.advance(2000);
    expect(tabs.filter((c) => c.status().state === "LEADER")).toHaveLength(1);
    expect(tabs.filter((c) => c.status().state === "FOLLOWER")).toHaveLength(2);
    expect(t.server.sends.map((s) => s.operationId)).toEqual([1, 2, 3, 4, 5, 6].map(op));
    await t.stopAll();
  });

  it("the leader's tab closes (stops beating): a follower takes over after the TTL and finishes the queue", async () => {
    const t = await scenario();
    await t.enqueue();
    const a = t.coordinator(), b = t.coordinator();
    a.start(); await t.clock.advance(0); b.start(); await t.clock.advance(0);
    expect([a.status().state, b.status().state]).toEqual(["LEADER", "FOLLOWER"]);
    // simulate a crash: a's timers vanish without release
    (a as unknown as { finish: (s: string, r: string) => void; lease: { release: () => Promise<void> } }).lease.release = async () => undefined;
    (a as unknown as { finish: (s: string, r: string) => void }).finish("STOPPED", "stopped");
    await t.enqueue();
    await t.clock.advance(2000);
    expect(b.status().state).toBe("FOLLOWER");
    await t.clock.advance(3000);
    expect(b.status().state).toBe("LEADER");
    expect((await t.states()).map((s) => s[1])).toEqual(["applied", "applied"]);
    await t.stopAll();
  });

  it("the lease expires while a request is in flight: the answer is still recorded, nothing more is claimed by the old leader", async () => {
    const t = await scenario();
    await t.enqueue(); await t.enqueue();
    let release!: () => void;
    t.server.script.push(() => new Promise((r) => { release = () => r("apply"); }));
    const a = t.coordinator({ config: { leaseRenewMs: 1000, leaseTtlMs: 3000, leaseCheckMs: 1000, requestTimeoutMs: 600_000 } });
    a.start(); await t.clock.advance(0);
    expect(t.server.sends).toHaveLength(1);
    // a's heartbeat stalls (frozen tab) → b takes over
    (a as unknown as { stopBeat: () => void }).stopBeat();
    (a as unknown as { startBeat: () => void }).startBeat = () => undefined;
    const b = t.coordinator(); b.start();
    await t.clock.advance(5000);
    expect(b.status().state).toBe("LEADER");
    release();
    await t.clock.advance(0);
    await t.clock.advance(1000);
    expect((await t.states()).map((s) => s[1])).toEqual(["applied", "applied"]);
    expect(t.server.sends.filter((s) => s.operationId === op(2))).toHaveLength(1); // sent by b only
    expect(t.server.applies).toBe(2);
    await t.stopAll();
  });
});

describe("SYNC-05 delivery and retry", () => {
  it("a lost answer after the server commit: retried with the same operationId/hash/wire, the server replays, applied once", async () => {
    const t = await scenario();
    const c0 = await t.enqueue();
    t.server.script.push(() => "apply_then_lose");
    const c = t.coordinator(); c.start();
    await t.clock.advance(0);
    expect(c.status().state).toBe("BACKOFF");
    expect(await t.states()).toEqual([[op(1), "unknown", 1]]);
    await t.clock.advance(1000);
    expect(await t.states()).toEqual([[op(1), "applied", 2]]);
    const [first, second] = t.server.sends;
    expect([second.operationId, second.requestHash, second.wire, second.expectedRevision]).toEqual([first.operationId, first.requestHash, first.wire, first.expectedRevision]);
    expect([first.requestHash, first.wire]).toEqual([c0.requestHash, c0.wire]);
    expect(t.server.applies).toBe(1);
    await c.stop();
  });

  it("exponential backoff with jitter, capped; Retry-After honoured (bounded); a success resets the failures", async () => {
    const t = await scenario();
    await t.enqueue();
    for (let i = 0; i < 5; i++) t.server.script.push(() => ({ kind: "retry", retryAfterMs: null }));
    t.server.script.push(() => ({ kind: "retry", retryAfterMs: 15_000 }));
    const c = t.coordinator(); c.start();
    await t.clock.advance(0);
    const waits: number[] = [];
    for (let i = 0; i < 6; i++) { waits.push(c.status().nextRunInMs!); await t.clock.advance(c.status().nextRunInMs!); }
    // random = 0.5: [base/2 + (cap − base/2)/2] with cap = 1000·2^(n−1) ≤ 8000; then max(computed, 15 000)
    expect(waits).toEqual([750, 1250, 2250, 4250, 4250, 15_000]);
    expect(t.server.sends).toHaveLength(7);
    expect(c.status()).toMatchObject({ state: "LEADER", consecutiveFailures: 0 });
    await c.stop();
  });

  it("a crash after the answer arrived but before it was recorded: the next leader recovers the claim and settles it by replay", async () => {
    const t = await scenario();
    await t.enqueue();
    t.server.script.push((cmd, server) => { server.apply(cmd); return new Promise(() => undefined); }); // committed; this tab dies before recording
    const a = t.coordinator(); a.start();
    await t.clock.advance(0);
    expect(await t.states()).toEqual([[op(1), "sending", 1]]);
    (a as unknown as { lease: { release: () => Promise<void> } }).lease.release = async () => undefined;
    (a as unknown as { finish: (s: string, r: string) => void }).finish("STOPPED", "stopped");
    const b = t.coordinator(); b.start();
    await t.clock.advance(6000);
    expect(await t.states()).toEqual([[op(1), "applied", 2]]);
    expect(t.server.applies).toBe(1);
    await t.stopAll();
  });

  it("commands of one entity keep their order; independent entities may run in parallel up to maxInFlight", async () => {
    const t = await scenario({ config: { maxInFlight: 2, leaseRenewMs: 1000, leaseTtlMs: 3000 } });
    await t.enqueue("same"); await t.enqueue("same"); await t.enqueue("other");
    const gates: Array<() => void> = [];
    for (let i = 0; i < 3; i++) t.server.script.push(() => new Promise((r) => gates.push(() => r("apply"))));
    const c = t.coordinator(); c.start();
    await t.clock.advance(0);
    expect(t.server.sends.map((s) => s.operationId)).toEqual([op(1), op(3)]); // op(2) waits for op(1)
    gates.shift()!(); await t.clock.advance(0);
    expect(t.server.sends.map((s) => s.operationId)).toEqual([op(1), op(3), op(2)]);
    while (gates.length) { gates.shift()!(); await t.clock.advance(0); }
    expect(t.server.maxInFlight).toBe(2);
    expect((await t.states()).map((s) => s[1])).toEqual(["applied", "applied", "applied"]);
    await c.stop();
  });

  it("terminal refusal → rejected (kept, needs a decision); account-level refusal → BLOCKED, command unknown and kept", async () => {
    const t = await scenario();
    await t.enqueue(); await t.enqueue();
    t.server.script.push(() => ({ kind: "refused", code: "invalid_request" }), () => ({ kind: "blocked", reason: "lifecycle_blocked" }));
    const c = t.coordinator(); c.start();
    await t.clock.advance(0);
    expect(await t.states()).toEqual([[op(1), "rejected", 1], [op(2), "unknown", 1]]);
    expect(c.status()).toMatchObject({ state: "BLOCKED", reason: "lifecycle_blocked" });
    expect(t.clock.pending()).toBe(0);
  });

  it("an answer for another operation is a protocol fault: BLOCKED invalid_answer, nothing applied", async () => {
    const t = await scenario();
    await t.enqueue();
    t.server.script.push((cmd) => ({ kind: "answer", answer: { status: "done", operationId: op(99), dataEpoch: cmd.dataEpoch, outcome: "applied", revision: "1", cursor: "1", conflictReason: null, conflictRevision: null } }));
    const c = t.coordinator(); c.start();
    await t.clock.advance(0);
    expect(c.status()).toMatchObject({ state: "BLOCKED", reason: "invalid_answer" });
    expect(await t.states()).toEqual([[op(1), "unknown", 1]]);
  });

  it("a request that never answers is aborted after requestTimeoutMs and retried later with the same operation", async () => {
    const t = await scenario();
    await t.enqueue();
    t.server.script.push(() => new Promise(() => undefined));
    const c = t.coordinator(); c.start();
    await t.clock.advance(4999);
    expect(await t.states()).toEqual([[op(1), "sending", 1]]);
    await t.clock.advance(1);
    expect(await t.states()).toEqual([[op(1), "unknown", 1]]);
    await t.clock.advance(1000);
    expect(await t.states()).toEqual([[op(1), "applied", 2]]);
    await c.stop();
  });
});
