// @vitest-environment node
/**
 * SYNC-05A FIX-09: heartbeat chains and offline handling. A renewal that is still in flight when its chain is stopped
 * (offline, stop, lost lease) must never recreate the chain, two timer chains must never coexist, and going offline
 * during recovery with a transient IndexedDB failure must release the lease at once instead of waiting out a backoff.
 */
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { A } from "../fixtures.test-helper";
import { SyncStoreError } from "../local/schema";
import { barrier, failOnce, fakeNetwork, gated, op, scenario } from "./runtime.test-helper";

const PROJECT = "test-project";
const holderOf = async (t: Awaited<ReturnType<typeof scenario>>) => (await t.store.readLease(PROJECT, A))?.holder ?? null;

describe("FIX-09 a delayed renewLease never resurrects a stopped heartbeat", () => {
  it("offline → online while a renewal is parked: exactly one heartbeat chain runs afterwards", async () => {
    const t = await scenario();
    const net = fakeNetwork(), hold = barrier();
    let renewals = 0;
    const c = t.coordinator({ network: net }, undefined, (s) => gated(s, { renewLease: { before: async () => { if (++renewals === 1) await hold.wait(); } } }));
    c.start();
    await t.clock.advance(0);
    expect(c.status().leader).toBe(true);
    await t.clock.advance(1000); // the heartbeat fires; its renewal is parked (call #1)
    await hold.arrived;
    net.set(false);
    await t.clock.advance(0);
    expect(c.status().state).toBe("OFFLINE");
    expect(await holderOf(t)).toBeNull();
    net.set(true);
    await t.clock.advance(0);
    expect(c.status().leader).toBe(true); // a new term, a new chain
    hold.open(); // the old renewal now completes (it is for a term that no longer exists)
    await t.clock.advance(0);
    const before = renewals;
    await t.clock.advance(10_000);
    expect(renewals - before).toBeGreaterThanOrEqual(9);
    expect(renewals - before).toBeLessThanOrEqual(11); // one chain: ~1 renewal per leaseRenewMs, not two
    expect(t.clock.pending()).toBe(2); // the step timer + exactly one heartbeat timer
    await t.stopAll();
    expect(t.clock.pending()).toBe(0);
  });

  it("offline while a renewal is committed but unanswered: the late answer creates no timer", async () => {
    const t = await scenario();
    const net = fakeNetwork(), hold = barrier();
    let renewals = 0;
    const c = t.coordinator({ network: net }, undefined, (s) => gated(s, { renewLease: { after: async () => { if (++renewals === 1) await hold.wait(); } } }));
    c.start();
    await t.clock.advance(0);
    await t.clock.advance(1000);
    await hold.arrived;
    net.set(false);
    await t.clock.advance(0);
    expect(c.status().state).toBe("OFFLINE");
    const pendingOffline = t.clock.pending();
    hold.open();
    await t.clock.advance(0);
    expect(t.clock.pending()).toBe(pendingOffline); // only the step timer: the stopped heartbeat was not recreated
    expect(pendingOffline).toBe(1);
    const calls = renewals;
    await t.clock.advance(30_000);
    expect(renewals).toBe(calls); // and no renewal is ever attempted while offline
    await t.stopAll();
  });

  it("stop() while a renewal is in flight: no timer, no lease, nothing afterwards", async () => {
    const t = await scenario();
    const hold = barrier();
    let renewals = 0;
    const c = t.coordinator({}, undefined, (s) => gated(s, { renewLease: { after: async () => { if (++renewals === 1) await hold.wait(); } } }));
    c.start();
    await t.clock.advance(0);
    await t.clock.advance(1000);
    await hold.arrived;
    const stopping = c.stop();
    hold.open();
    await stopping;
    await t.clock.advance(60_000);
    expect(t.clock.pending()).toBe(0);
    expect(await holderOf(t)).toBeNull();
    expect(renewals).toBe(1);
    expect(c.status()).toMatchObject({ state: "STOPPED", leader: false });
  });

  it("a renewal that reports the lost lease after the chain was replaced does not disturb the new chain", async () => {
    const t = await scenario();
    const net = fakeNetwork(), hold = barrier();
    let renewals = 0;
    const c = t.coordinator({ network: net }, undefined, (s) => gated(s, { renewLease: { before: async () => { if (++renewals === 1) await hold.wait(); } } }));
    c.start();
    await t.clock.advance(0);
    await t.clock.advance(1000);
    await hold.arrived;
    net.set(false); await t.clock.advance(0);
    net.set(true); await t.clock.advance(0);
    const term = (await t.store.readLease(PROJECT, A))!.token;
    hold.open(); // the stale renewal runs against a newer term → lease_lost for the OLD fence only
    await t.clock.advance(0);
    expect(c.status().leader).toBe(true);
    expect((await t.store.readLease(PROJECT, A))!.token).toBe(term); // the new term was not touched
    await t.clock.advance(10_000);
    expect(c.status().leader).toBe(true);
    await t.stopAll();
  });
});

describe("FIX-09 offline during recovery and a transient IndexedDB failure", () => {
  it("the lease is released at once: no backoff delays going offline", async () => {
    const t = await scenario();
    await t.enqueue();
    const net = fakeNetwork(), b = barrier();
    let failed = false;
    const c = t.coordinator({ network: net }, undefined, (s) => gated(s, {
      recoverInterrupted: { before: async () => { await b.wait(); if (!failed) { failed = true; throw new SyncStoreError("unavailable"); } } },
    }));
    c.start();
    await t.clock.advance(0);
    await b.arrived; // fresh-term recovery is running
    net.set(false);
    b.open(); // …and fails with a transient IndexedDB error
    await t.clock.advance(0);
    expect(c.status()).toMatchObject({ state: "OFFLINE", leader: false, consecutiveFailures: 0 });
    expect(await holderOf(t)).toBeNull(); // released without waiting for any backoff
    expect(c.status().nextRunInMs).toBeLessThanOrEqual(1000);
    expect(t.server.sends).toHaveLength(0);
    net.set(true);
    await t.clock.advance(5000); // online: recovers and delivers the same operation once
    expect(t.server.applies).toBe(1);
    expect(await t.states()).toEqual([[op(1), "applied", 1]]);
    await t.stopAll();
  });

  it("offline during a send whose rollback write fails once: lease released promptly, the claim is recovered online, one effect", async () => {
    const t = await scenario();
    await t.enqueue();
    const net = fakeNetwork();
    t.server.script.push(() => new Promise<never>(() => undefined)); // the first request never answers
    const c = t.coordinator({ network: net, config: { requestTimeoutMs: 600_000 } }, undefined, (s) => gated(s, { markSendUnknown: { before: failOnce() } }));
    c.start();
    await t.clock.advance(0);
    expect(t.server.sends).toHaveLength(1);
    net.set(false);
    await t.clock.advance(0);
    expect(c.status()).toMatchObject({ state: "OFFLINE", leader: false });
    expect(await holderOf(t)).toBeNull();
    expect((await t.states()).map((s) => s[1])).toEqual(["sending"]); // the rollback failed: it is still marked, never lost
    net.set(true);
    await t.clock.advance(5000);
    expect(t.server.applies).toBe(1);
    expect(t.server.sends.map((s) => s.operationId)).toEqual([op(1), op(1)]);
    expect(await t.states()).toEqual([[op(1), "applied", 2]]);
    await t.stopAll();
  });
});
