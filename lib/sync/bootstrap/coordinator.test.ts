// @vitest-environment node
/** SYNC-05B step 4: the client matrix of docs/sync-05b-eligibility-proposal.md §10 over a fake server and a fake IndexedDB. */
import "fake-indexeddb/auto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { A, B, scope } from "../fixtures.test-helper";
import { guest, identity, op } from "../local/store.test-helper";
import { createSyncCoordinator } from "../runtime/coordinator";
import { barrier, failOnce, FakeServer, gated } from "../runtime/runtime.test-helper";
import { envelope, scenario } from "./bootstrap.test-helper";
import { createSyncBootstrap } from "./coordinator";

const active = (n: string) => ({ dataEpoch: n, controlRevision: n, lifecycle: "active" as const });
const provisions = (log: string[]) => log.filter((l) => l === "provision").length;

describe("what the account is", () => {
  it("new: read → provision → read; exactly one control record; READY is not 'hydrated'", async () => {
    const t = scenario(), seen: string[] = [];
    const c = t.tab({ onState: (s) => seen.push(s.state) });
    expect(c.status()).toMatchObject({ state: "IDLE", eligibility: null });
    c.start(); c.start();
    await t.clock.advance(0);
    expect(t.server.log).toEqual(["read", "provision", "read"]);
    expect(c.status()).toMatchObject({ state: "READY", reason: null, eligibility: "existing", detail: "active", head: "0" });
    expect(c.status().coverage!.every((d) => d.state === "not_implemented")).toBe(true);
    expect(t.installed).toHaveLength(1);
    expect(await t.account()).toMatchObject({ dataEpoch: "5", deleted: false });
    expect(t.server.audits.get(A)).toBe(1);
    expect(seen).toEqual(["READING", "READING", "PROVISIONING", "READING", "READY"]);
    expect(t.clock.pending()).toBe(0);
    expect(t.network.counts().live).toBe(0);
  });

  it("existing: no provisioning; the epoch stays; the SYNC-05A coordinator can start on the result", async () => {
    const t = scenario();
    t.server.controls.set(A, active("9"));
    const c = t.tab();
    c.start();
    await t.clock.advance(0);
    expect(t.server.log).toEqual(["read"]);
    expect(c.status().state).toBe("READY");
    const runtime = createSyncCoordinator({ store: t.another(), transport: new FakeServer("test-project", A, "9"), now: t.o.now, timers: t.clock.timers, monotonic: t.clock.monotonic });
    runtime.start();
    for (let i = 0; i < 20 && runtime.status().state !== "LEADER"; i++) await t.clock.advance(0);
    expect(runtime.status().state).toBe("LEADER");
    await runtime.stop();
  });

  it("legacy: no provisioning, nothing installed, nothing bound, no polling", async () => {
    const t = scenario();
    t.server.verdicts.set(A, { status: "legacy", reason: "pre_fence_epoch" });
    const c = t.tab();
    c.start();
    await t.clock.advance(600_000);
    expect(c.status()).toMatchObject({ state: "LEGACY", eligibility: "legacy", detail: "pre_fence_epoch", coverage: null });
    expect(t.server.log).toEqual(["read"]);
    expect(t.installed).toEqual([]);
    expect(await t.account()).toBeNull();
  });

  it("undetermined is never new: it waits, asks again, and provisions only after the server says new_eligible", async () => {
    const t = scenario();
    t.server.verdicts.set(A, { status: "undetermined", reason: "fence_continuity_lost" });
    const c = t.tab();
    c.start();
    await t.clock.advance(0);
    expect(c.status()).toMatchObject({ state: "WAITING", reason: "undetermined", eligibility: "undetermined", detail: "fence_continuity_lost", nextRunInMs: 60_000 });
    await t.clock.advance(180_000);
    expect(t.server.log).toEqual(["read", "read", "read", "read"]);
    t.server.verdicts.delete(A);
    await t.clock.advance(60_000);
    expect(c.status().state).toBe("READY");
    expect(provisions(t.server.log)).toBe(1);
  });

  it.each(["migration_required", "clean_start_required", "resetting"] as const)("existing(%s): control is installed, the store is not bound", async (lifecycle) => {
    const t = scenario();
    t.server.controls.set(A, { ...active("5"), lifecycle });
    const c = t.tab();
    c.start();
    await t.clock.advance(0);
    expect(c.status()).toMatchObject({ state: "INACTIVE", detail: lifecycle });
    expect(t.o.get().lifecycle).toBe(lifecycle);
    expect(await t.account()).toBeNull();
  });

  it("deleted (by the server's word, or already known here): BLOCKED, no provisioning, local data is not marked", async () => {
    const t = scenario();
    t.server.controls.set(A, { ...active("5"), lifecycle: "deleted" });
    const c = t.tab();
    c.start();
    await t.clock.advance(0);
    expect(c.status()).toMatchObject({ state: "BLOCKED", reason: "account_deleted" });
    expect([t.server.log, t.installed]).toEqual([["read"], []]);
    expect(await t.account()).toBeNull();
    t.o.set({ dataEpoch: "5", controlRevision: "5", lifecycle: "deleted" });
    const again = t.tab();
    again.start();
    await t.clock.advance(0);
    expect(again.status()).toMatchObject({ state: "BLOCKED", reason: "account_deleted" });
    expect(t.server.log).toEqual(["read"]);
  });
});

describe("owner changes", () => {
  it("a guest asks nothing; after sign-in the request names no local data", async () => {
    const t = scenario();
    t.o.set(guest());
    const g = t.tab();
    g.start();
    await t.clock.advance(60_000);
    expect(g.status()).toMatchObject({ state: "BLOCKED", reason: "no_scope" });
    expect(t.server.log).toEqual([]);
    t.signIn(A, 2);
    t.tab().start();
    await t.clock.advance(0);
    for (const r of t.server.requests) expect(r).toEqual({ project: "test-project", protocol: 1, schema: 2 });
  });

  it.each(["read", "provision"] as const)("A → Guest → B while the %s of A is in flight: the late answer changes nothing for B", async (at) => {
    const t = scenario(), gate = barrier();
    const park = async <T>(perform: () => T) => { const r = perform(); await gate.wait(); return r; };
    if (at === "read") t.server.readScript.push(park); else t.server.provisionScript.push(park);
    const a = t.tab();
    a.start();
    await t.clock.advance(0);
    await gate.arrived;
    t.o.set(guest());
    a.kick();
    expect(a.status()).toMatchObject({ state: "STOPPED", reason: "owner_changed" });
    t.signIn(B, 3);
    gate.open();
    const b = t.tab();
    b.start();
    await t.clock.advance(0);
    expect(b.status().state).toBe("READY");
    expect(t.installed.map((c) => c.account)).toEqual([B]);
    expect(await t.account(A)).toBeNull();
    expect(await t.account(B)).not.toBeNull();
  });

  it("A → B → A without a hint: the same account under a new generation does not accept the old answer", async () => {
    const t = scenario(), gate = barrier();
    t.server.controls.set(A, active("5"));
    t.server.readScript.push(async (perform) => { const r = perform(); await gate.wait(); return r; });
    const c = t.tab();
    c.start();
    await t.clock.advance(0);
    t.signIn(B, 2); t.signIn(A, 3);
    gate.open();
    await t.clock.advance(0);
    expect(c.status()).toMatchObject({ state: "STOPPED", reason: "owner_changed" });
    expect(t.installed).toEqual([]);
  });

  it("the browser session already belongs to B: B's answer is not applied to A", async () => {
    const t = scenario();
    t.server.session = () => B;
    t.server.controls.set(B, active("5"));
    const c = t.tab();
    c.start();
    await t.clock.advance(0);
    expect(c.status()).toMatchObject({ state: "BLOCKED", reason: "invalid_answer" });
    expect(t.installed).toEqual([]);
  });

  it.each(["new_eligible", "legacy", "undetermined"] as const)("B's verdict %s is not taken for A's: no provisioning, no waiting", async (status) => {
    const t = scenario();
    t.server.session = () => B;
    t.server.verdicts.set(B, { status, reason: status === "new_eligible" ? null : "writers_enabled" });
    const c = t.tab();
    c.start();
    await t.clock.advance(600_000);
    expect(c.status()).toMatchObject({ state: "BLOCKED", reason: "invalid_answer", eligibility: null });
    expect(t.server.log).toEqual(["read"]);
  });

  it("a newer control record arrived while an older read was in flight: the old one is not installed over it", async () => {
    const t = scenario(), gate = barrier();
    t.server.controls.set(A, active("5"));
    t.server.readScript.push(async (perform) => { const r = perform(); await gate.wait(); return r; });
    const c = t.tab();
    c.start();
    await t.clock.advance(0);
    t.server.controls.set(A, active("8"));
    t.o.set(active("8"));
    gate.open();
    await t.clock.advance(0);
    expect(c.status()).toMatchObject({ state: "WAITING", reason: "stale_answer" });
    expect(t.installed).toEqual([]);
    await t.clock.advance(1000);
    expect(c.status().state).toBe("READY");
    expect(t.o.get().dataEpoch).toBe("8");
  });
});

describe("network", () => {
  it("first sign-in offline: no request, the status is unknown (not new); online continues at once", async () => {
    const t = scenario();
    t.network.set(false);
    const c = t.tab();
    c.start();
    await t.clock.advance(600_000);
    expect(c.status()).toMatchObject({ state: "OFFLINE", eligibility: null });
    expect(t.server.log).toEqual([]);
    expect(t.clock.pending()).toBe(0);
    t.network.set(true);
    await t.clock.advance(0);
    expect(c.status().state).toBe("READY");
  });

  it.each([["lost after the commit", true, 1], ["lost before the commit", false, 2]] as const)("the provisioning answer is %s: one control record, one epoch", async (_n, commits, calls) => {
    const t = scenario();
    t.server.provisionScript.push((perform) => { if (commits) perform(); throw new TypeError("network"); });
    const c = t.tab();
    c.start();
    await t.clock.advance(0);
    expect(c.status()).toMatchObject({ state: "WAITING", reason: "network" });
    await t.clock.advance(1000);
    expect(c.status().state).toBe("READY");
    expect(provisions(t.server.log)).toBe(calls);
    expect(t.server.audits.get(A)).toBe(1);
    expect(t.o.get().dataEpoch).toBe("5");
  });

  it("offline during provisioning: the request is cut off, the next read finds the committed record", async () => {
    const t = scenario();
    let aborted = false;
    t.server.provisionScript.push((perform, signal) => { perform(); signal.addEventListener("abort", () => { aborted = true; }); return new Promise(() => undefined); });
    const c = t.tab();
    c.start();
    await t.clock.advance(0);
    expect(c.status().state).toBe("PROVISIONING");
    t.network.set(false);
    await t.clock.advance(0);
    expect(aborted).toBe(true);
    expect(c.status().state).toBe("OFFLINE");
    t.network.set(true);
    await t.clock.advance(0);
    expect(c.status().state).toBe("READY");
    expect(provisions(t.server.log)).toBe(1);
  });

  it("a hanging read times out and is retried with a growing, bounded delay", async () => {
    const t = scenario();
    for (let i = 0; i < 6; i++) t.server.readScript.push(() => new Promise(() => undefined));
    const c = t.tab(), delays: Array<number | null> = [];
    c.start();
    for (let i = 0; i < 6; i++) {
      await t.clock.advance(5000);
      delays.push(c.status().nextRunInMs);
      await t.clock.advance(c.status().nextRunInMs!);
    }
    expect(delays).toEqual([1000, 2000, 4000, 8000, 8000, 8000]);
    expect(c.status().state).toBe("READY");
  });

  it("Retry-After is honoured; neither a hint nor offline → online shortens it", async () => {
    const t = scenario();
    t.server.readScript.push(() => ({ kind: "retry", retryAfterMs: 30_000 }));
    const c = t.tab();
    c.start();
    await t.clock.advance(1000);
    c.kick(); t.network.set(false);
    await t.clock.advance(1000);
    expect(c.status().state).toBe("OFFLINE");
    t.network.set(true);
    await t.clock.advance(27_000);
    expect(t.server.log).toEqual(["read"]);
    expect(c.status()).toMatchObject({ state: "WAITING", reason: "network" });
    await t.clock.advance(1000);
    expect(c.status().state).toBe("READY");
  });
});

describe("BS-002: a hint during a wait", () => {
  it("changes neither the shown time nor the timer; it still notices another owner", async () => {
    const t = scenario();
    t.server.readScript.push(() => ({ kind: "retry", retryAfterMs: 30_000 }));
    const c = t.tab();
    c.start();
    await t.clock.advance(10_000);
    c.kick(); c.kick();
    expect(c.status()).toMatchObject({ state: "WAITING", nextRunInMs: 20_000 });
    expect(t.clock.pending()).toBe(1);
    await t.clock.advance(20_000);
    expect(c.status().state).toBe("READY");
    const other = scenario();
    other.server.readScript.push(() => ({ kind: "retry", retryAfterMs: 30_000 }));
    const w = other.tab();
    w.start();
    await other.clock.advance(1000);
    other.o.set(guest());
    w.kick();
    expect(w.status()).toMatchObject({ state: "STOPPED", reason: "owner_changed" });
  });
});

describe("refusals and contradictions", () => {
  it.each(["unauthenticated", "incompatible_client", "account_deleted", "control_inconsistent"] as const)("%s from either call ends it", async (reason) => {
    for (const script of ["readScript", "provisionScript"] as const) {
      const t = scenario();
      t.server[script].push(() => ({ kind: "blocked", reason }));
      const c = t.tab();
      c.start();
      await t.clock.advance(600_000);
      expect(c.status()).toMatchObject({ state: "BLOCKED", reason });
      expect([t.installed.length, t.clock.pending()]).toEqual([0, 0]);
    }
  });

  it("a damaged answer from either call: nothing is applied, nothing is retried", async () => {
    for (const script of ["readScript", "provisionScript"] as const) {
      const t = scenario();
      t.server[script].push(() => ({ kind: "answer", answer: { ok: true } }));
      const c = t.tab();
      c.start();
      await t.clock.advance(600_000);
      expect(c.status()).toMatchObject({ state: "BLOCKED", reason: "invalid_answer" });
      expect(t.installed).toEqual([]);
      expect(await t.account()).toBeNull();
    }
  });

  it("the server refuses provisioning after new_eligible: asked again ever more slowly, then its new verdict counts", async () => {
    const t = scenario();
    for (let i = 0; i < 3; i++) t.server.provisionScript.push(() => ({ kind: "not_eligible" }));
    const c = t.tab();
    c.start();
    await t.clock.advance(0);
    expect(c.status()).toMatchObject({ state: "WAITING", reason: "not_eligible", nextRunInMs: 1000 });
    await t.clock.advance(1000);
    expect(c.status().nextRunInMs).toBe(2000);
    t.server.verdicts.set(A, { status: "legacy", reason: "writers_ever_enabled" });
    await t.clock.advance(2000);
    expect(c.status()).toMatchObject({ state: "LEGACY", detail: "writers_ever_enabled" });
  });

  it("a control record that was known disappears, or an older epoch follows a confirmed one: BLOCKED, never provisioned again", async () => {
    for (const lie of [() => envelope(A, null), () => envelope(A, null, { status: "legacy", reason: "writers_enabled" }), () => envelope(A, active("4"))]) {
      const t = scenario();
      t.server.readScript.push((perform) => perform(), () => ({ kind: "answer", answer: lie() }));
      const c = t.tab();
      c.start();
      await t.clock.advance(0);
      expect(c.status()).toMatchObject({ state: "BLOCKED", reason: "invalid_answer" });
      expect(provisions(t.server.log)).toBe(1);
    }
    const known = scenario();
    known.o.set(active("5"));
    const c = known.tab();
    c.start();
    await known.clock.advance(0);
    expect(c.status()).toMatchObject({ state: "BLOCKED", reason: "invalid_answer" });
    expect(known.server.log).toEqual(["read"]);
  });

  it("BS-001: after a confirmed provisioning a read with an older controlRevision of the same epoch is refused", async () => {
    for (const [revision, state] of [["6", "BLOCKED"], ["7", "READY"], ["8", "READY"]] as const) {
      const t = scenario();
      t.server.provisionScript.push(() => ({ kind: "answer", answer: { outcome: "provisioned", dataEpoch: "5", controlRevision: "7", lifecycle: "active", audit: "present", provenance: "rpc" } }));
      t.server.readScript.push((perform) => perform(), () => ({ kind: "answer", answer: envelope(A, { dataEpoch: "5", controlRevision: revision, lifecycle: "active" }) }));
      const c = t.tab();
      c.start();
      await t.clock.advance(0);
      expect([revision, c.status().state]).toEqual([revision, state]);
      expect(t.installed).toHaveLength(state === "READY" ? 1 : 0);
    }
  });

  it("the owner context refuses the installation: BLOCKED install_failed, the store is not bound", async () => {
    for (const install of [() => undefined, () => { throw new Error("no"); }]) {
      const t = scenario();
      const c = t.tab({ install });
      c.start();
      await t.clock.advance(0);
      expect(c.status()).toMatchObject({ state: "BLOCKED", reason: "install_failed" });
      expect(await t.account()).toBeNull();
    }
  });
});

describe("the device's own data", () => {
  it("a device bound to an older epoch with an unsent command: BLOCKED epoch_changed, the queue is untouched", async () => {
    const t = scenario();
    t.o.set(active("3"));
    const old = scope(t.o.get());
    await t.store.bindAccount(old, t.o.now);
    const prepared = await t.store.prepareCommand(old, op(1), identity("t1"), { note: "draft" }, t.o.now);
    await t.store.commitLocalChange(old, prepared, t.o.now);
    const before = await t.store.readQueue(old);
    t.signIn(A, 2);
    t.server.controls.set(A, active("9"));
    const c = t.tab();
    c.start();
    await t.clock.advance(0);
    expect(c.status()).toMatchObject({ state: "BLOCKED", reason: "epoch_changed" });
    expect(await t.store.readQueue(old)).toEqual(before);
    expect(await t.account()).toMatchObject({ dataEpoch: "3" });
  });

  it("IndexedDB fails once: retried, READY only after the store is bound", async () => {
    const t = scenario();
    const c = t.tab({ store: gated(t.another(), { bindAccount: { before: failOnce() } }) });
    c.start();
    await t.clock.advance(0);
    expect(c.status()).toMatchObject({ state: "WAITING", reason: "storage" });
    await t.clock.advance(1000);
    expect(c.status().state).toBe("READY");
    expect(provisions(t.server.log)).toBe(1);
  });

  it("sign-out while the store is being bound: STOPPED, not READY", async () => {
    const t = scenario(), gate = barrier();
    const c = t.tab({ store: gated(t.another(), { bindAccount: { before: () => gate.wait() } }) });
    c.start();
    await t.clock.advance(0);
    await gate.arrived;
    t.o.set(guest());
    gate.open();
    await t.clock.advance(0);
    expect(c.status()).toMatchObject({ state: "STOPPED", reason: "owner_changed", coverage: null });
    expect(await t.account()).toBeNull();
  });

  it("two tabs sign in at once: one control record, both READY on the same epoch", async () => {
    const t = scenario();
    const tabs = [t.tab(), t.tab()];
    tabs.forEach((c) => c.start());
    await t.clock.advance(0);
    expect(tabs.map((c) => c.status().state)).toEqual(["READY", "READY"]);
    expect(t.server.audits.get(A)).toBe(1);
    expect(t.server.controls.size).toBe(1);
  });

  it("reopened after a crash in the middle: a new instance starts from the server, not from a local guess", async () => {
    const t = scenario();
    t.server.provisionScript.push((perform) => { perform(); return new Promise(() => undefined); });
    t.tab().start();
    await t.clock.advance(0);
    const next = t.tab(); // the first tab is gone without stop()
    next.start();
    await t.clock.advance(0);
    expect(next.status().state).toBe("READY");
    expect(provisions(t.server.log)).toBe(1);
    await t.stopAll();
  });
});

describe("isolation", () => {
  it("stop() ends everything: no timer, no listener, no late installation; an ended instance never restarts", async () => {
    const t = scenario(), gate = barrier();
    t.server.controls.set(A, active("5"));
    t.server.readScript.push(async (perform) => { await gate.wait(); return perform(); });
    const c = t.tab();
    c.start();
    await t.clock.advance(0);
    await c.stop();
    gate.open();
    c.start(); c.kick(); t.network.set(false); t.network.set(true);
    await t.clock.advance(600_000);
    expect(c.status()).toMatchObject({ state: "STOPPED", reason: "stopped", nextRunInMs: null });
    expect([t.server.log, t.installed, t.clock.pending(), t.network.counts().live]).toEqual([["read"], [], 0, 0]);
  });

  it("a state listener that stops it before provisioning prevents the request", async () => {
    const t = scenario();
    const c = t.tab({ onState: (s) => { if (s.state === "PROVISIONING") void c.stop(); } });
    c.start();
    await t.clock.advance(60_000);
    expect(t.server.log).toEqual(["read"]);
    expect(c.status().state).toBe("STOPPED");
  });

  it("needs an explicit transport, has no network code, reads no local game/journal data, and nothing in the product imports it", () => {
    expect(() => createSyncBootstrap({ transport: undefined } as never)).toThrow(TypeError);
    for (const f of readdirSync(__dirname).filter((n) => n.endsWith(".ts") && !n.includes(".test"))) {
      const src = readFileSync(join(__dirname, f), "utf8");
      expect(src).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|localStorage|sessionStorage/);
      for (const [, from] of src.matchAll(/from "([^"]+)"/g)) expect(from).toMatch(/^\.\.?\//); // only lib/sync itself
    }
    const root = join(__dirname, "../../..");
    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test[.-]/.test(e.name) ? [join(dir, e.name)] : []);
    const users = ["app", "components", "lib"].flatMap((d) => walk(join(root, d)))
      .filter((f) => !f.startsWith(__dirname) && /sync\/bootstrap|\.\/bootstrap"/.test(readFileSync(f, "utf8")));
    expect(users).toEqual([]);
  });
});
