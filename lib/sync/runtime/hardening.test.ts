// @vitest-environment node
/**
 * SYNC-05 review hardening (AYRA CORE REQUEST CHANGES, FIX-01…FIX-07): every defect is pinned by a deterministic race
 * test with controlled asynchronous barriers (a fake monotonic clock, parked store calls, per-request deferreds).
 */
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { captureChangesRead } from "../changes";
import { CHANGES_ERRORS, handleChangesRead } from "../changes-api";
import { SyncStoreError } from "../local/schema";
import { claimTerm } from "../local/lease";
import { rawPut } from "../local/store.test-helper";
import { A } from "../fixtures.test-helper";
import * as outcomes from "./outcome";
import { syncRuntimeConfig } from "./config";
import { createHttpChangesReader, type FetchLike } from "./http-changes";
import { LeaseKeeper } from "./leadership";
import { parseRetryAfter, retryDelay } from "./retry";
import { barrier, failOnce, fakeNetwork, gated, liveOwner, op, scenario } from "./runtime.test-helper";
import type { SendResult } from "./transport";

type Scenario = Awaited<ReturnType<typeof scenario>>;
const PROJECT = "test-project";
const holderOf = async (t: Scenario) => (await t.store.readLease(PROJECT, A))?.holder ?? null;
const requests = (t: Scenario) => t.server.sends.length + t.server.reads.length;
const immutable = (c: { operationId: string; requestHash: string; wire: string; expectedRevision: string | null }) =>
  ({ operationId: c.operationId, requestHash: c.requestHash, wire: c.wire, expectedRevision: c.expectedRevision });
const deferred = <T>() => { let resolve!: (v: T) => void; const promise = new Promise<T>((r) => { resolve = r; }); return { promise, resolve }; };

/** After stop() the coordinator owns nothing: no lease, no timer, no subscription, no further request. */
async function expectNothingLeft(t: Scenario, c: { status(): { state: string; reason: string | null; leader: boolean } }, net: ReturnType<typeof fakeNetwork>) {
  const before = requests(t);
  expect(await holderOf(t)).toBeNull();
  expect(t.clock.pending()).toBe(0);
  expect(net.counts().live).toBe(0);
  expect(c.status()).toMatchObject({ state: "STOPPED", reason: "stopped", leader: false });
  await t.clock.advance(120_000);
  expect(requests(t)).toBe(before);
  expect(await holderOf(t)).toBeNull();
}

describe("FIX-01 stop() during leadership acquisition leaves nothing behind", () => {
  const stages: Array<[string, (b: ReturnType<typeof barrier>) => Parameters<typeof gated>[1]]> = [
    ["readLease (before the lease is read)", (b) => ({ readLease: { before: () => b.wait() } })],
    ["acquireLease (before the takeover transaction)", (b) => ({ acquireLease: { before: () => b.wait() } })],
    ["acquireLease (committed, answer not yet delivered)", (b) => ({ acquireLease: { after: () => b.wait() } })],
    ["recoverInterrupted (fresh-term recovery)", (b) => ({ recoverInterrupted: { before: () => b.wait() } })],
  ];
  for (const [name, hooks] of stages) {
    it(`stop() while ${name}: no lease, timer, subscription or request remains`, async () => {
      const t = await scenario();
      await t.enqueue();
      const net = fakeNetwork(), b = barrier();
      const c = t.coordinator({ network: net }, undefined, (s) => gated(s, hooks(b)));
      c.start();
      await t.clock.advance(0);
      await b.arrived;
      const stopping = c.stop();
      b.open();
      await stopping;
      expect(t.server.sends).toHaveLength(0);
      await expectNothingLeft(t, c, net);
    });
  }

  it("stop() while the first heartbeat is being written: the lease is still released", async () => {
    const t = await scenario();
    const net = fakeNetwork(), b = barrier();
    const c = t.coordinator({ network: net }, undefined, (s) => gated(s, { renewLease: { before: () => b.wait() } }));
    c.start();
    await t.clock.advance(1000);
    await b.arrived;
    const stopping = c.stop();
    b.open();
    await stopping;
    await expectNothingLeft(t, c, net);
  });

  it("LeaseKeeper.close(): an acquisition that lands afterwards is released at once and reports follower", async () => {
    const t = await scenario();
    const b = barrier();
    const store = gated(t.another(), { acquireLease: { after: () => b.wait() } });
    const k = new LeaseKeeper(store, t.o.scope(), "holder-close-0001", t.o.now, t.clock.monotonic, { leaseRenewMs: 1000, leaseTtlMs: 3000 });
    const ticking = k.tick();
    await b.arrived;
    k.close();
    b.open();
    expect(await ticking).toBe("follower");
    expect(k.holds()).toBe(false);
    expect(await holderOf(t)).toBeNull();
  });
});

describe("FIX-06 terminal lifecycle", () => {
  it("stop() before start(): a later start() builds nothing (no subscription, no timer, no lease)", async () => {
    const t = await scenario();
    await t.enqueue();
    const net = fakeNetwork();
    const c = t.coordinator({ network: net });
    await c.stop();
    c.start();
    c.kick();
    expect(c.status()).toMatchObject({ state: "STOPPED", reason: "stopped" });
    expect(net.counts()).toEqual({ subscribed: 0, unsubscribed: 0, live: 0 });
    expect(t.clock.pending()).toBe(0);
    await t.clock.advance(60_000);
    expect(requests(t)).toBe(0);
    expect(await t.store.readLease(PROJECT, A)).toBeNull();
  });

  it("repeated start/stop: every subscription is released exactly once; a terminal instance stays terminal", async () => {
    const t = await scenario();
    const net = fakeNetwork();
    const c = t.coordinator({ network: net });
    c.start(); c.start();
    await t.clock.advance(0);
    await Promise.all([c.stop(), c.stop()]);
    await c.stop();
    c.start();
    expect(net.counts()).toEqual({ subscribed: 1, unsubscribed: 1, live: 0 });
    expect(c.status().state).toBe("STOPPED");
    expect(t.clock.pending()).toBe(0);
    expect(await holderOf(t)).toBeNull();
  });

  it("BLOCKED is terminal too: start() afterwards creates nothing", async () => {
    const t = await scenario();
    t.o.set({ lifecycle: "resetting" });
    const net = fakeNetwork();
    const c = t.coordinator({ network: net });
    c.start();
    expect(c.status()).toMatchObject({ state: "BLOCKED", reason: "no_scope" });
    c.start(); c.kick();
    await c.stop();
    expect(net.counts().live).toBe(0);
    expect(t.clock.pending()).toBe(0);
  });
});

describe("FIX-02 offline during send / readChanges", () => {
  for (const inFlight of [1, 2, 5, 8]) {
    it(`offline with ${inFlight} parallel sends: requests aborted, commands kept as unknown, lease released, no new request; online resumes without a duplicate effect`, async () => {
      const t = await scenario();
      const net = fakeNetwork();
      for (let i = 0; i < inFlight; i++) await t.enqueue();
      const before = (await t.store.readQueue(t.o.scope())).commands.map(immutable);
      // the server commits some of the requests but the client is cut off before it hears about it
      for (let i = 0; i < inFlight; i++) t.server.script.push(() => new Promise<never>(() => undefined));
      const c = t.coordinator({ network: net, config: { maxInFlight: inFlight, requestTimeoutMs: 600_000 } });
      c.start();
      await t.clock.advance(0);
      expect(t.server.sends).toHaveLength(inFlight);
      net.set(false);
      await t.clock.advance(0);
      expect(c.status().state).toBe("OFFLINE");
      const readsBefore = t.server.reads.length;
      expect((await t.states()).map((s) => s[1])).toEqual(Array(inFlight).fill("unknown"));
      expect(await holderOf(t)).toBeNull();
      await t.clock.advance(60_000);
      expect(t.server.sends).toHaveLength(inFlight); // no request while offline
      expect(t.server.reads).toHaveLength(readsBefore);
      expect((await t.store.readQueue(t.o.scope())).commands.map(immutable)).toEqual(before);
      net.set(true);
      await t.clock.advance(1000);
      expect((await t.states()).map((s) => s[1])).toEqual(Array(inFlight).fill("applied"));
      expect(t.server.applies).toBe(inFlight);
      expect(t.server.sends.slice(inFlight).map(immutable)).toEqual(before);
      await c.stop();
    });
  }

  it("offline while a change-feed page is requested: the request is aborted, the lease released, nothing more is asked", async () => {
    const t = await scenario();
    const net = fakeNetwork();
    t.server.feedScript.push(() => new Promise<never>(() => undefined));
    const c = t.coordinator({ network: net, config: { requestTimeoutMs: 600_000 } });
    c.start();
    await t.clock.advance(0);
    expect(t.server.reads).toHaveLength(1);
    net.set(false);
    await t.clock.advance(0);
    expect(c.status().state).toBe("OFFLINE");
    expect(await holderOf(t)).toBeNull();
    await t.clock.advance(60_000);
    expect(t.server.reads).toHaveLength(1);
    net.set(true);
    await t.clock.advance(0);
    expect(t.server.reads.length).toBeGreaterThan(1);
    expect(c.status().state).toBe("LEADER");
    await c.stop();
  });

  it("online → offline → online while the aborted cycle is still unwinding: one new cycle, no overlap", async () => {
    const t = await scenario();
    const net = fakeNetwork();
    await t.enqueue();
    t.server.script.push(() => new Promise<never>(() => undefined));
    const c = t.coordinator({ network: net, config: { requestTimeoutMs: 600_000 } });
    c.start();
    await t.clock.advance(0);
    net.set(false); net.set(true);
    await t.clock.advance(1000);
    expect((await t.states()).map((s) => s[1])).toEqual(["applied"]);
    expect(t.server.sends).toHaveLength(2); // the aborted attempt and exactly one new one
    expect(t.server.applies).toBe(1);
    await c.stop();
  });
});

describe("FIX-03 recovery liveness (transient IndexedDB failure)", () => {
  async function settledByRetry(hooks: Parameters<typeof gated>[1], script: Array<() => SendResult> = []) {
    const t = await scenario();
    await t.enqueue();
    script.forEach((s) => t.server.script.push(s));
    const c = t.coordinator({}, undefined, (s) => gated(s, hooks));
    c.start();
    await t.clock.advance(0);
    return { t, c };
  }

  it("recordAnswer fails once: the command is not left in `sending` while the leader is alive; same operation, one effect", async () => {
    const { t, c } = await settledByRetry({ recordAnswer: { before: failOnce() } });
    const stuck = (await t.store.readQueue(t.o.scope())).commands[0];
    expect(stuck.state).toBe("sending");
    await t.clock.advance(20_000);
    const final = (await t.store.readQueue(t.o.scope())).commands[0];
    expect(final.state).toBe("applied");
    expect(immutable(final)).toEqual(immutable(stuck));
    expect(t.server.sends).toHaveLength(2);
    expect(t.server.sends.map(immutable)).toEqual([immutable(stuck), immutable(stuck)]);
    expect(t.server.applies).toBe(1);
    await c.stop();
  });

  it("markSendUnknown fails once after a lost answer: recovered, resent with the same operation, applied once", async () => {
    const { t, c } = await settledByRetry({ markSendUnknown: { before: failOnce() } }, [() => ({ kind: "retry", retryAfterMs: null })]);
    const stuck = (await t.store.readQueue(t.o.scope())).commands[0];
    expect(stuck.state).toBe("sending");
    await t.clock.advance(20_000);
    const final = (await t.store.readQueue(t.o.scope())).commands[0];
    expect(final.state).toBe("applied");
    expect(immutable(final)).toEqual(immutable(stuck));
    expect(t.server.sends.map(immutable)).toEqual([immutable(stuck), immutable(stuck)]);
    expect(t.server.applies).toBe(1);
    await c.stop();
  });

  it("recoverInterrupted fails once on a fresh term: the recovery is retried (it is not consumed by the failure)", async () => {
    const t = await scenario();
    await t.enqueue();
    const dead = await t.store.acquireLease(t.o.scope(), "holder-dead-0001", null, t.o.now);
    const claimed = (await t.store.claimNext(t.o.scope(), t.o.now, dead))!;
    expect(claimed.state).toBe("sending");
    const c = t.coordinator({}, undefined, (s) => gated(s, { recoverInterrupted: { before: failOnce() } }));
    c.start();
    await t.clock.advance(20_000);
    const final = (await t.store.readQueue(t.o.scope())).commands[0];
    expect(final.state).toBe("applied");
    expect(immutable(final)).toEqual(immutable(claimed));
    expect(t.server.applies).toBe(1);
    await c.stop();
  });

  it("an active request of the live leader is never taken over: recovery runs only between cycles", async () => {
    const t = await scenario();
    const gate = deferred<"apply">();
    for (let i = 0; i < 3; i++) await t.enqueue();
    t.server.script.push(() => gate.promise, () => gate.promise, () => gate.promise);
    const c = t.coordinator({ config: { maxInFlight: 3, requestTimeoutMs: 600_000 } });
    c.start();
    await t.clock.advance(30_000); // many heartbeats and lease checks while three requests are in flight
    expect((await t.states()).map((s) => s[1])).toEqual(["sending", "sending", "sending"]);
    expect(t.server.sends).toHaveLength(3);
    gate.resolve("apply");
    await t.clock.advance(1000);
    expect((await t.states()).map((s) => s[1])).toEqual(["applied", "applied", "applied"]);
    expect(t.server.sends).toHaveLength(3);
    expect(t.server.applies).toBe(3);
    await c.stop();
  });
});

describe("FIX-04 fencing token monotonicity", () => {
  const corrupt = (idb: IDBFactory, extra: Record<string, unknown> = {}) =>
    rawPut(idb, "leases", { project: PROJECT, account: A, holder: 42, token: 3, beat: "x", ...extra });

  async function threeTerms(t: Scenario) {
    let fence = await t.store.acquireLease(t.o.scope(), "holder-term-0001", null, t.o.now);
    for (const holder of ["holder-term-0002", "holder-term-0003"]) {
      await t.store.releaseLease(fence);
      fence = await t.store.acquireLease(t.o.scope(), holder, null, t.o.now);
    }
    expect(fence.token).toBe(3);
    return fence;
  }

  it("an unreadable lease fails closed: BLOCKED corrupt, nothing is claimed or sent", async () => {
    const t = await scenario();
    await t.enqueue();
    await threeTerms(t);
    await corrupt(t.idb);
    const c = t.coordinator();
    c.start();
    await t.clock.advance(5000);
    expect(c.status()).toMatchObject({ state: "BLOCKED", reason: "corrupt" });
    expect(t.server.sends).toHaveLength(0);
  });

  for (const [name, extra] of [["a readable old token", {}], ["an unreadable token (only claim evidence)", { token: "garbage" }]] as const) {
    it(`quarantining a corrupt lease after several terms never restarts the counter (${name}); the old claim is recovered`, async () => {
      const t = await scenario();
      await t.enqueue();
      const fence = await threeTerms(t);
      const claimed = (await t.store.claimNext(t.o.scope(), t.o.now, fence))!;
      expect(claimed.claimId).toMatch(/^3\./);
      await corrupt(t.idb, extra);
      expect(await t.store.quarantineCorrupt(t.o.scope(), t.o.now)).toBe(1);
      const c = t.coordinator();
      c.start();
      await t.clock.advance(5000);
      expect((await t.store.readLease(PROJECT, A))?.token).toBeGreaterThan(3);
      const final = (await t.store.readQueue(t.o.scope())).commands[0];
      expect(final.state).toBe("applied");
      expect(immutable(final)).toEqual(immutable(claimed));
      expect(t.server.applies).toBe(1);
      // the old leader's late writes are refused
      expect(await t.store.claimNext(t.o.scope(), t.o.now, fence).catch((e: SyncStoreError) => e.reason)).toBe("lease_lost");
      expect(await t.store.renewLease(fence).catch((e: SyncStoreError) => e.reason)).toBe("lease_lost");
      await c.stop();
    });
  }

  it("a claim of ANY earlier term is recovered by a new leader, whatever the numbers say (recovery does not trust term arithmetic)", async () => {
    const t = await scenario();
    await t.enqueue();
    await rawPut(t.idb, "leases", { v: 1, project: PROJECT, account: A, holder: null, token: 7, beat: 0, updatedAt: 1000 });
    const claimed = (await t.store.claimNext(t.o.scope(), t.o.now, await t.store.acquireLease(t.o.scope(), "holder-seven-0001", null, t.o.now)))!;
    expect(claimed.claimId).toMatch(/^8\./);
    // the lease record is lost and rewritten with a LOWER counter (an operator restored an old backup)
    await rawPut(t.idb, "leases", { v: 1, project: PROJECT, account: A, holder: null, token: 1, beat: 0, updatedAt: 1000 });
    const c = t.coordinator();
    c.start();
    await t.clock.advance(5000);
    expect((await t.states())[0][1]).toBe("applied");
    expect(t.server.applies).toBe(1);
    await c.stop();
  });

  it("the same holder re-acquiring after its lease expired starts a NEW term (token + 1)", async () => {
    const t = await scenario();
    const k = new LeaseKeeper(t.another(), t.o.scope(), "holder-same-0001", t.o.now, t.clock.monotonic, { leaseRenewMs: 1000, leaseTtlMs: 3000 });
    expect(await k.tick()).toBe("leader");
    const first = k.current()!;
    await t.clock.advance(3000); // frozen: no heartbeat, expired on its own clock
    expect(k.holds()).toBe(false);
    expect(await k.tick()).toBe("leader");
    expect(k.current()!.token).toBe(first.token + 1);
    expect(await t.store.renewLease(first).catch((e: SyncStoreError) => e.reason)).toBe("lease_lost");
  });

  it("safe-integer bounds: the last term is usable, an exhausted counter BLOCKS (it is not retried forever); 16-digit terms parse", async () => {
    const t = await scenario();
    await t.enqueue();
    const row = (token: number) => rawPut(t.idb, "leases", { v: 1, project: PROJECT, account: A, holder: null, token, beat: 0, updatedAt: 1000 });
    await row(Number.MAX_SAFE_INTEGER - 1);
    const fence = await t.store.acquireLease(t.o.scope(), "holder-last-0001", null, t.o.now);
    expect(fence.token).toBe(Number.MAX_SAFE_INTEGER);
    const claimed = (await t.store.claimNext(t.o.scope(), t.o.now, fence))!;
    expect(claimTerm(claimed.claimId)).toBe(Number.MAX_SAFE_INTEGER);
    await t.store.releaseLease(fence);
    const c = t.coordinator();
    c.start();
    await t.clock.advance(60_000);
    expect(c.status()).toMatchObject({ state: "BLOCKED", reason: "lease_exhausted" });
    expect(t.server.sends).toHaveLength(0);
    expect((await t.states())[0][1]).toBe("sending"); // kept, never deleted
  });
});

describe("FIX-05 parallel outcome precedence", () => {
  const retry: SendResult = { kind: "retry", retryAfterMs: null };
  const blockedResult: SendResult = { kind: "blocked", reason: "control_not_provisioned" };

  it("mergeOutcome: blocked > lease_lost > retry > aborted > done; deterministic and order-independent", () => {
    const { mergeOutcome, blocked, done } = outcomes;
    const sample = [done(false), done(true), { kind: "aborted" } as const, outcomes.retry(1000), outcomes.retry(null), { kind: "lease_lost" } as const,
      blocked("corrupt"), blocked("account_deleted"), blocked("owner_changed"), blocked("control_not_provisioned")];
    for (const a of sample) for (const b of sample) expect(mergeOutcome(a, b)).toEqual(mergeOutcome(b, a));
    expect(mergeOutcome(outcomes.retry(null), blocked("corrupt"))).toEqual(blocked("corrupt"));
    expect(mergeOutcome({ kind: "lease_lost" }, outcomes.retry(5))).toEqual({ kind: "lease_lost" });
    expect(mergeOutcome(blocked("corrupt"), { kind: "lease_lost" })).toEqual(blocked("corrupt"));
    expect(mergeOutcome(outcomes.retry(1000), outcomes.retry(null))).toEqual(outcomes.retry(1000));
    expect(mergeOutcome(outcomes.retry(1000), outcomes.retry(9000))).toEqual(outcomes.retry(9000));
    expect(mergeOutcome(blocked("account_deleted"), blocked("owner_changed"))).toEqual(blocked("owner_changed"));
    expect(mergeOutcome(done(false), done(true))).toEqual(done(true));
  });

  for (const k of [2, 3, 4, 5, 6, 7, 8]) {
    for (const order of ["retry-first", "blocked-first"] as const) {
      it(`maxInFlight ${k}, ${order}: a terminal BLOCKED is never masked by a transient error; no new sends after it`, async () => {
        const t = await scenario();
        for (let i = 0; i < k + 4; i++) await t.enqueue();
        const gates = Array.from({ length: k }, () => deferred<SendResult>());
        gates.forEach((g) => t.server.script.push(() => g.promise));
        const c = t.coordinator({ config: { maxInFlight: k, requestTimeoutMs: 600_000 } });
        c.start();
        await t.clock.advance(0);
        expect(t.server.sends).toHaveLength(k);
        const [first, second] = order === "retry-first" ? [0, 1] : [1, 0];
        gates[first].resolve(first === 0 ? retry : blockedResult);
        await t.clock.advance(0);
        gates[second].resolve(second === 0 ? retry : blockedResult);
        for (let i = 2; i < k; i++) gates[i].resolve(retry);
        await t.clock.advance(0);
        expect(c.status()).toMatchObject({ state: "BLOCKED", reason: "control_not_provisioned" });
        expect(t.server.sends).toHaveLength(k);
        expect(c.status().consecutiveFailures).toBe(0);
        const states = (await t.states()).map((s) => s[1]);
        expect(states.slice(0, k)).toEqual(Array(k).fill("unknown"));
        expect(states.slice(k)).toEqual(Array(4).fill("pending"));
        await t.clock.advance(120_000);
        expect(t.server.sends).toHaveLength(k);
      });
    }
  }

  it("a terminal result aborts the still-running sibling requests (a hung sibling cannot delay BLOCKED)", async () => {
    const t = await scenario();
    for (let i = 0; i < 3; i++) await t.enqueue();
    // the terminal answer comes only once all three requests run: answered at once, it could beat the third worker's claim
    const terminal = deferred<SendResult>();
    t.server.script.push(() => terminal.promise, () => new Promise<never>(() => undefined), () => new Promise<never>(() => undefined));
    const c = t.coordinator({ config: { maxInFlight: 3, requestTimeoutMs: 600_000 } });
    c.start();
    await t.clock.advance(0);
    expect(t.server.sends).toHaveLength(3);
    terminal.resolve(blockedResult);
    await t.clock.advance(0);
    expect(c.status()).toMatchObject({ state: "BLOCKED", reason: "control_not_provisioned" });
    expect((await t.states()).map((s) => s[1])).toEqual(["unknown", "unknown", "unknown"]);
  });
});

describe("requirement 7: late receipts are separate from the other late writes of a stale leader", () => {
  for (const order of ["old leader's receipt first", "new leader's receipt first"] as const) {
    it(`${order}: the receipt is recorded idempotently and the domain effect happens once`, async () => {
      const t = await scenario();
      await t.enqueue();
      const gateOld = barrier(), gateNew = barrier();
      // A: answer received, its receipt write is parked; its heartbeat is frozen so B takes over
      const a = t.coordinator({}, undefined, (s) => gated(s, { recordAnswer: { before: () => gateOld.wait() }, renewLease: { before: () => new Promise<void>(() => undefined) } }));
      a.start();
      await t.clock.advance(0);
      await gateOld.arrived;
      const b = t.coordinator({}, undefined, (s) => gated(s, order.startsWith("new") ? { recordAnswer: { before: () => gateNew.wait() } } : {}));
      b.start();
      await t.clock.advance(5000);
      // the scenario really happened: A is frozen (its receipt parked), B took over, recovered A's claim and re-sent it
      expect(b.status().leader).toBe(true);
      expect(t.server.sends).toHaveLength(2);
      expect(t.server.sends[1].operationId).toBe(t.server.sends[0].operationId);
      expect(t.server.applies).toBe(1);
      if (order.startsWith("new")) {
        await gateNew.arrived;
        gateOld.open();
        await t.clock.advance(0);
        gateNew.open();
      } else {
        gateOld.open();
        await t.clock.advance(0);
      }
      await t.clock.advance(5000);
      const queue = (await t.store.readQueue(t.o.scope())).commands;
      expect(queue.map((c) => c.state)).toEqual(["applied"]);
      expect(t.server.applies).toBe(1);
      expect(await t.store.readQuarantine(PROJECT, A)).toEqual([]);
      expect(b.status().state).not.toBe("BLOCKED");
      expect(a.status().state).not.toBe("BLOCKED");
      await t.stopAll();
    });
  }
});

describe("FIX-07 runtime configuration", () => {
  const MAX_TIMER = 2_147_483_647;
  it("every interval is bounded by the timer limit (a larger value would fire immediately and spin)", () => {
    for (const key of ["leaseRenewMs", "leaseTtlMs", "leaseCheckMs", "pollMs", "requestTimeoutMs", "backoffBaseMs", "backoffMaxMs", "retryAfterMaxMs", "recoverAfterMs"] as const) {
      expect(() => syncRuntimeConfig({ [key]: MAX_TIMER + 1, leaseTtlMs: MAX_TIMER + 1 })).toThrow(RangeError);
      expect(() => syncRuntimeConfig({ [key]: 3e9 })).toThrow(RangeError);
    }
    expect(syncRuntimeConfig({ pollMs: MAX_TIMER }).pollMs).toBe(MAX_TIMER);
  });
  it("numbers must be positive safe integers; counts are capped; Retry-After cap must not undercut the backoff cap", () => {
    for (const bad of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 2]) expect(() => syncRuntimeConfig({ pollMs: bad })).toThrow(RangeError);
    expect(() => syncRuntimeConfig({ maxSendsPerCycle: 100_000 })).toThrow(RangeError);
    expect(() => syncRuntimeConfig({ maxPagesPerCycle: 100_000 })).toThrow(RangeError);
    expect(() => syncRuntimeConfig({ pageLimit: 501 })).toThrow(RangeError);
    expect(() => syncRuntimeConfig({ maxInFlight: 9 })).toThrow(RangeError);
    expect(() => syncRuntimeConfig({ backoffMaxMs: 60_000, retryAfterMaxMs: 30_000 })).toThrow(RangeError);
    expect(() => syncRuntimeConfig({ leaseRenewMs: 8000, leaseTtlMs: 15_000 })).toThrow(RangeError);
    expect(syncRuntimeConfig({ pollMs: undefined })).toEqual(syncRuntimeConfig());
  });
});

describe("FIX-07 Retry-After", () => {
  const now = Date.parse("2026-12-20T10:00:00Z");
  it("delta-seconds and HTTP dates; anything else is ignored; the delay stays inside [base, cap]", () => {
    expect(parseRetryAfter("5", now)).toBe(5000);
    expect(parseRetryAfter(" 120 ", now)).toBe(120_000);
    expect(parseRetryAfter("0", now)).toBe(0);
    expect(parseRetryAfter(new Date(now + 90_000).toUTCString(), now)).toBe(90_000);
    expect(parseRetryAfter(new Date(now - 90_000).toUTCString(), now)).toBe(0);
    for (const bad of ["-1", "1.5", "1e3", "abc", "", "  ", "99999999999", "5 seconds", "0x10", "Infinity"]) expect(parseRetryAfter(bad, now)).toBeNull();
    expect(parseRetryAfter(null, now)).toBeNull();
    const cfg = { backoffBaseMs: 1000, backoffMaxMs: 8000, retryAfterMaxMs: 20_000 };
    expect(retryDelay(1, 0, cfg, () => 0.5)).toBeGreaterThanOrEqual(1000);
    expect(retryDelay(1, 3_600_000, cfg, () => 0.5)).toBe(20_000);
    expect(retryDelay(1, 10_000, cfg, () => 0.5)).toBe(10_000);
    expect(retryDelay(1, Number.MAX_SAFE_INTEGER, cfg, () => 0.5)).toBe(20_000);
    expect(retryDelay(40, null, cfg, () => 1)).toBe(8000);
  });
});

describe("FIX-07 SYNC-03B HTTP contract (exact status ↔ error code)", () => {
  const request = captureChangesRead(liveOwner().get(), "0", 10)!;
  const reply = (status: number, body: unknown, headers: Record<string, string> = { "content-type": "application/json" }): FetchLike =>
    async () => ({ status, headers: { get: (n: string) => headers[n.toLowerCase()] ?? null }, json: async () => { if (body === undefined) throw new SyntaxError("x"); return body; } });
  const read = (fetchFn: FetchLike) => createHttpChangesReader(fetchFn)(request, new AbortController().signal);

  const contract: Array<[number, string, string]> = [
    [400, "invalid_request", "incompatible_client"], [426, "incompatible_client", "incompatible_client"], [401, "unauthenticated", "unauthenticated"],
    [404, "control_not_provisioned", "control_not_provisioned"], [409, "epoch_mismatch", "epoch_mismatch"], [409, "lifecycle_blocked", "lifecycle_blocked"],
    [409, "cursor_ahead", "cursor_ahead"], [410, "cursor_expired", "cursor_expired"], [410, "account_deleted", "account_deleted"],
  ];
  for (const [status, code, reason] of contract) {
    it(`${status} ${code} → blocked ${reason}`, async () => {
      expect(await read(reply(status, { error: code }))).toEqual({ kind: "blocked", reason });
    });
  }

  it("the real handler answers exactly the contract statuses", async () => {
    const sql: Array<[string, string, number, string]> = [
      ["55000", "sync_control_missing", 404, CHANGES_ERRORS.notProvisioned], ["42501", "sync_epoch_mismatch", 409, CHANGES_ERRORS.epochMismatch],
      ["42501", "sync_lifecycle_blocked", 409, CHANGES_ERRORS.lifecycleBlocked], ["22023", "sync_cursor_ahead", 409, CHANGES_ERRORS.cursorAhead],
      ["22023", "sync_cursor_expired", 410, CHANGES_ERRORS.cursorExpired], ["42501", "sync_account_deleted", 410, CHANGES_ERRORS.accountDeleted],
    ];
    for (const [code, message, status, error] of sql) {
      const out = await handleChangesRead(new Request("http://x/api/sync/changes?protocol=1&schema=2&epoch=5&after=0&limit=10"),
        { project: PROJECT, getUser: async () => ({ id: A }), rpc: async () => ({ data: null, error: { code, message } }) });
      expect([out.status, out.body]).toEqual([status, { error }]);
      expect(contract.some(([s, c]) => s === status && c === error)).toBe(true);
    }
  });

  it("a known code with a status the contract does not pair it with is NOT a server answer: bounded retry", async () => {
    for (const [status, code] of [[429, "account_deleted"], [400, "account_deleted"], [500, "epoch_mismatch"], [503, "control_not_provisioned"], [409, "account_deleted"],
      [410, "epoch_mismatch"], [401, "invalid_request"], [200, "account_deleted"], [404, "unauthenticated"], [408, "cursor_ahead"]] as const) {
      expect(await read(reply(status, { error: code }, { "content-type": "application/json", "retry-after": "7" }))).toEqual({ kind: "retry", retryAfterMs: status === 200 ? 7000 : 7000 });
    }
  });

  it("429 and temporary failures are retries (with Retry-After), never terminal", async () => {
    for (const status of [429, 500, 502, 503, 504, 408]) {
      expect(await read(reply(status, { error: "sync_unavailable" }, { "content-type": "application/json", "retry-after": "12" }))).toEqual({ kind: "retry", retryAfterMs: 12_000 });
    }
    expect(await read(reply(429, { error: "rate_limited" }))).toEqual({ kind: "retry", retryAfterMs: null });
    expect(await read(reply(404, undefined))).toEqual({ kind: "retry", retryAfterMs: null }); // a missing route, not a typed answer
    expect(await read(reply(404, { error: "control_not_provisioned" }, { "content-type": "text/html" }))).toEqual({ kind: "retry", retryAfterMs: null });
    expect(await read(reply(302, { error: "unauthenticated" }))).toEqual({ kind: "retry", retryAfterMs: null });
    expect(await read(reply(0, { error: "unauthenticated" }))).toEqual({ kind: "retry", retryAfterMs: null });
  });

  it("200 only counts when the body is a valid page for exactly this request; otherwise it is not a server result", async () => {
    const page = { account: A, project: request.project, dataEpoch: request.dataEpoch, after: "0", head: "0", changes: [] };
    expect(await read(reply(200, page))).toEqual({ kind: "page", page: expect.objectContaining({ head: "0" }) });
    for (const body of [undefined, null, [], "ok", 5, {}, { error: "account_deleted" }, { ...page, after: "9" }, { ...page, dataEpoch: "99" }]) {
      expect(await read(reply(200, body))).toEqual({ kind: "retry", retryAfterMs: null });
    }
    expect(await read(reply(200, page, { "content-type": "text/html" }))).toEqual({ kind: "retry", retryAfterMs: null });
  });

  it("through the coordinator: a 429 carrying a terminal code backs off; the exact pair blocks", async () => {
    const t = await scenario();
    let answer: [number, string] = [429, "account_deleted"];
    const reader = createHttpChangesReader(async () => ({ status: answer[0], headers: { get: (n) => (n.toLowerCase() === "content-type" ? "application/json" : null) }, json: async () => ({ error: answer[1] }) }));
    t.server.readChanges = (req) => reader(req, new AbortController().signal);
    const c = t.coordinator();
    c.start();
    await t.clock.advance(0);
    expect(c.status().state).toBe("BACKOFF");
    answer = [410, "account_deleted"];
    await t.clock.advance(20_000);
    expect(c.status()).toMatchObject({ state: "BLOCKED", reason: "account_deleted" });
  });
});

void op;
