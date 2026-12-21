// @vitest-environment node
/**
 * SYNC-05A FIX-08: the window between "claimNext committed" (the command is `sending` in IndexedDB) and the moment the
 * request would leave. Every test parks the claim AFTER its commit with a barrier, changes the world, and releases it:
 * a stale owner scope, a stale or expired fence, a stop or going offline must forbid the send and keep the command
 * recoverable (same operationId, requestHash, wire, expectedRevision), never lose it and never apply it twice.
 */
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { A, B } from "../fixtures.test-helper";
import { asAccount, guest, rawPut } from "../local/store.test-helper";
import { appliedAnswer, barrier, fakeNetwork, gated, op, scenario } from "./runtime.test-helper";

const PROJECT = "test-project";
const immutable = (c: { operationId: string; requestHash: string; wire: string; expectedRevision: string | null }) =>
  ({ operationId: c.operationId, requestHash: c.requestHash, wire: c.wire, expectedRevision: c.expectedRevision });

/** One command, one tab, parked right after its claim committed. */
async function parkedClaim(config: Record<string, number> = {}) {
  const t = await scenario();
  const cmd = await t.enqueue();
  const b = barrier(), net = fakeNetwork();
  const c = t.coordinator({ network: net, config }, undefined, (s) => gated(s, { claimNext: { after: () => b.wait() } }));
  c.start();
  await t.clock.advance(0);
  await b.arrived;
  expect(await t.states()).toEqual([[op(1), "sending", 1]]); // committed, nothing sent yet
  expect(t.server.sends).toHaveLength(0);
  return { t, b, net, c, cmd };
}
type Parked = Awaited<ReturnType<typeof parkedClaim>>;

/** A later coordinator for the (same) account delivers the very same operation exactly once. */
async function recoverAndDeliver({ t, cmd }: Parked) {
  const fresh = t.coordinator();
  fresh.start();
  await t.clock.advance(5000);
  expect(t.server.sends).toHaveLength(1);
  expect(immutable(t.server.sends[0] as never)).toEqual(immutable(cmd));
  expect(t.server.applies).toBe(1);
  expect(await t.states()).toEqual([[op(1), "applied", 2]]);
  await t.stopAll();
}

describe("FIX-08 owner scope changes between the claim and the send", () => {
  const flips: Array<[string, (p: Parked) => void]> = [
    ["A → Guest", (p) => p.t.o.set(guest())],
    ["A → Guest → B", (p) => { p.t.o.set(guest()); p.t.o.set(asAccount(B, 2)); }],
    ["A → Guest → B → A (new generation)", (p) => { p.t.o.set(guest()); p.t.o.set(asAccount(B, 2)); p.t.o.set(asAccount(A, 3)); }],
    ["reset in progress (lifecycle resetting)", (p) => p.t.o.set({ lifecycle: "resetting" })],
    ["account deleted", (p) => p.t.o.set({ lifecycle: "deleted" })],
  ];
  for (const [name, flip] of flips) {
    it(`${name}: nothing is sent, the coordinator stops, the command survives`, async () => {
      const p = await parkedClaim();
      flip(p);
      p.b.open();
      await p.t.clock.advance(0);
      expect(p.t.server.sends).toHaveLength(0);
      expect(p.c.status()).toMatchObject({ state: "STOPPED", reason: "owner_changed", leader: false });
      expect(p.t.clock.pending()).toBe(0);
      p.t.o.set(asAccount(A, 3)); // the account is back: its queue can be read again
      const [row] = await p.t.states();
      expect(["sending", "unknown"]).toContain(row[1]); // owner-fenced: the stale coordinator cannot even roll it back
      expect(row[0]).toBe(op(1));
      if (name.startsWith("account deleted") || name.startsWith("reset")) { await p.t.stopAll(); return; }
      await recoverAndDeliver(p);
    });
  }
});

describe("FIX-08 a reset (epoch switch) in another tab between the claim and the send", () => {
  it("the claimed command is retired by the switch: nothing is sent in the old epoch, the old-epoch command stays retired", async () => {
    const p = await parkedClaim();
    const other = { ...p.t.o.get(), dataEpoch: "9" };
    // another tab switches the account to epoch 9 (the live owner context of THIS tab is unchanged)
    await p.t.another().switchEpoch({ ...p.t.o.scope(), dataEpoch: "9" }, () => other);
    p.b.open();
    await p.t.clock.advance(0);
    expect(p.t.server.sends).toHaveLength(0);
    expect(p.t.server.applies).toBe(0);
    const old = await p.t.store.readQueue({ ...p.t.o.scope(), dataEpoch: "9" });
    expect(old.otherEpochs.map((x) => x.state)).toEqual(["retired"]);
    await p.t.stopAll();
  });

  for (const maxInFlight of [1, 2, 8]) {
    it(`FIX-11 maxInFlight ${maxInFlight}: a claim taken back by a recovery under the SAME lease is not sent, and the leader keeps delivering on its own`, async () => {
      const p = await parkedClaim({ maxInFlight });
      await p.t.enqueue(); // a second, independent command
      const row = (await p.t.store.readLease(PROJECT, A))!;
      const fence = { project: PROJECT, account: A, holder: row.holder!, token: row.token };
      // the leader's own recovery pass (nothing of ours in its in-flight set) turned the claim back into `unknown`
      expect(await p.t.another().recoverInterrupted(p.t.o.scope(), 0, p.t.o.now, fence, new Set())).toBeGreaterThanOrEqual(1);
      expect((await p.t.states())[0]).toEqual([op(1), "unknown", 1]);
      p.b.open();
      await p.t.clock.advance(0);
      expect(p.t.server.sends.filter((s) => s.attempt === 1 && s.operationId === op(1))).toHaveLength(0); // the stale claim was not sent
      // no kick, no offline/online, no restart: only time passes (poll intervals)
      await p.t.clock.advance(60_000);
      expect(p.c.status().leader).toBe(true);
      expect((await p.t.states()).map((x) => x[1])).toEqual(["applied", "applied"]);
      expect(p.t.server.applies).toBe(2);
      const first = p.t.server.sends.find((x) => x.operationId === op(1))!;
      expect({ operationId: first.operationId, requestHash: first.requestHash, wire: first.wire, expectedRevision: first.expectedRevision }).toEqual(immutable(p.cmd));
      expect(p.t.server.sends.length).toBeLessThanOrEqual(2 + maxInFlight); // no busy loop
      await p.t.stopAll();
    });
  }

  it("FIX-11 a valid receipt recorded between the claim and the check is kept (idempotent), nothing is sent for it, the queue goes on", async () => {
    const p = await parkedClaim();
    await p.t.enqueue();
    await p.t.another().recordAnswer(p.t.o.scope(), op(1), appliedAnswer(op(1), "1"), p.t.o.now);
    expect((await p.t.states())[0][1]).toBe("applied");
    p.b.open();
    await p.t.clock.advance(60_000);
    expect(p.t.server.sends.map((x) => x.operationId)).toEqual([op(2)]);
    expect((await p.t.states()).map((x) => x[1])).toEqual(["applied", "applied"]);
    expect(p.c.status().leader).toBe(true);
    await p.t.stopAll();
  });
});

describe("FIX-08 the fence is stale between the claim and the send", () => {
  /** Another tab took the lease while this one was parked (its heartbeat has not noticed yet). */
  const takeover = (p: Parked) => rawPut(p.t.idb, "leases", { v: 1, project: PROJECT, account: A, holder: "other-tab-holder", token: 99, beat: 1, updatedAt: 1 });

  it("lost in the store but not yet noticed locally: the authoritative check forbids the send", async () => {
    const p = await parkedClaim();
    await takeover(p);
    p.b.open();
    await p.t.clock.advance(0);
    expect(p.t.server.sends).toHaveLength(0);
    expect(p.c.status().leader).toBe(false);
    expect(await p.t.states()).toEqual([[op(1), "unknown", 1]]); // rolled back for whoever leads next, no stuck `sending`
    await p.t.stopAll();
  });

  it("heartbeat already found the loss while parked: nothing is sent", async () => {
    const p = await parkedClaim();
    await takeover(p);
    await p.t.clock.advance(1000); // the heartbeat timer fires: renewLease → lease_lost → the keeper forgets the fence
    p.b.open();
    await p.t.clock.advance(0);
    expect(p.t.server.sends).toHaveLength(0);
    expect(p.c.status().leader).toBe(false);
    expect(await p.t.states()).toEqual([[op(1), "unknown", 1]]);
    await p.t.stopAll();
  });

  it("frozen tab: the lease expired on this tab's own monotonic clock while parked → nothing is sent", async () => {
    const t = await scenario();
    await t.enqueue();
    const b = barrier(), hold = barrier();
    // the heartbeat cannot renew (parked), so the local lease runs out while the claim is parked
    const c = t.coordinator({}, undefined, (s) => gated(s, { claimNext: { after: () => b.wait() }, renewLease: { before: () => hold.wait() } }));
    c.start();
    await t.clock.advance(0);
    await b.arrived;
    await t.clock.advance(3500); // > leaseTtlMs (3000) without a renewal
    expect(c.status().leader).toBe(false);
    b.open();
    await t.clock.advance(0);
    expect(t.server.sends).toHaveLength(0);
    hold.open();
    await t.stopAll();
    expect((await t.states()).map((s) => s[1])).not.toContain("applied");
  });

  it("the lost leader's command is recovered by the next leader and applied exactly once", async () => {
    const p = await parkedClaim();
    await takeover(p);
    p.b.open();
    await p.t.clock.advance(0);
    await p.t.stopAll();
    await rawPut(p.t.idb, "leases", { v: 1, project: PROJECT, account: A, holder: null, token: 99, beat: 1, updatedAt: 1 });
    await recoverAndDeliver(p);
  });
});

describe("FIX-08 stop() and offline between the claim and the send", () => {
  it("stop() while the claim is parked: no send, no lease, nothing left, the command is recoverable", async () => {
    const p = await parkedClaim();
    const stopping = p.c.stop();
    p.b.open();
    await stopping;
    await p.t.clock.advance(60_000);
    expect(p.t.server.sends).toHaveLength(0);
    expect((await p.t.store.readLease(PROJECT, A))?.holder ?? null).toBeNull();
    expect(p.t.clock.pending()).toBe(0);
    expect(p.net.counts().live).toBe(0);
    expect(await p.t.states()).toEqual([[op(1), "unknown", 1]]);
    await recoverAndDeliver(p);
  });

  it("offline while the claim is parked: no send, the command waits as unknown, online resumes it once", async () => {
    const p = await parkedClaim();
    p.net.set(false);
    p.b.open();
    await p.t.clock.advance(0);
    expect(p.t.server.sends).toHaveLength(0);
    expect(p.c.status().state).toBe("OFFLINE");
    expect(await p.t.states()).toEqual([[op(1), "unknown", 1]]);
    await p.t.clock.advance(30_000);
    expect(p.t.server.sends).toHaveLength(0);
    p.net.set(true);
    await p.t.clock.advance(3000);
    expect(p.t.server.applies).toBe(1);
    expect(immutable(p.t.server.sends[0] as never)).toEqual(immutable(p.cmd));
    expect(await p.t.states()).toEqual([[op(1), "applied", 2]]);
    await p.t.stopAll();
  });

  it("with maxInFlight workers: every parked claim is refused, none is sent, all survive", async () => {
    const t = await scenario();
    for (let i = 0; i < 4; i++) await t.enqueue();
    const b = barrier();
    const c = t.coordinator({ config: { maxInFlight: 4 } }, undefined, (s) => gated(s, { claimNext: { after: () => b.wait() } }));
    c.start();
    await t.clock.advance(0);
    await b.arrived;
    t.o.set(guest());
    b.open();
    await t.clock.advance(0);
    expect(t.server.sends).toHaveLength(0);
    t.o.set(asAccount(A, 3));
    expect((await t.states()).map((s) => s[1]).every((s) => s === "sending" || s === "unknown")).toBe(true);
    expect((await t.states()).length).toBe(4);
    const fresh = t.coordinator({ config: { maxInFlight: 4 } });
    fresh.start();
    await t.clock.advance(5000);
    expect(t.server.applies).toBe(4);
    expect((await t.states()).every((s) => s[1] === "applied")).toBe(true);
    await t.stopAll();
  });
});

describe("FIX-08 a valid late receipt is still accepted idempotently", () => {
  it("the request left before the owner changed: the late answer is refused, the replay settles it, one domain effect", async () => {
    const t = await scenario();
    await t.enqueue();
    let answer!: () => void;
    t.server.script.push(() => new Promise((r) => { answer = () => r("apply"); }));
    const old = t.coordinator({ config: { requestTimeoutMs: 600_000 } });
    old.start();
    await t.clock.advance(0);
    t.o.set(guest()); t.o.set(asAccount(B, 2)); t.o.set(asAccount(A, 3));
    answer();
    await t.clock.advance(0);
    const fresh = t.coordinator();
    fresh.start();
    await t.clock.advance(5000);
    expect(t.server.applies).toBe(1);
    expect(await t.states()).toEqual([[op(1), "applied", 2]]);
    await t.stopAll();
  });
});
