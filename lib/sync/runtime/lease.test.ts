// @vitest-environment node
/** SYNC-05 lease + fencing over the real store (fake-indexeddb): atomic acquisition, takeover, stale leader, clocks. */
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { A } from "../fixtures.test-helper";
import { SyncStoreError } from "../local/schema";
import { freshStore, identity, liveOwner, op } from "../local/store.test-helper";
import { LeaseKeeper } from "./leadership";

const reason = async (p: Promise<unknown>) => p.then(() => "ok", (e: unknown) => (e instanceof SyncStoreError ? e.reason : `other: ${String(e)}`));
const cfg = { leaseRenewMs: 1000, leaseTtlMs: 3000 };

async function setup() {
  const s = freshStore(), o = liveOwner();
  await s.store.bindAccount(o.scope(), o.now);
  let mono = 0;
  const clock = { now: () => mono, advance: (ms: number) => { mono += ms; } };
  const keeper = (holder: string, store = s.another()) => new LeaseKeeper(store, o.scope(), holder, o.now, clock.now, cfg);
  const enqueue = async (n: number) => s.store.commitLocalChange(o.scope(), await s.store.prepareCommand(o.scope(), op(n), identity(`t${n}`), { n }, o.now), o.now);
  return { ...s, o, clock, keeper, enqueue };
}

describe("SYNC-05 lease: one leader, atomic acquisition, fencing", () => {
  it("many tabs racing for a free lease: exactly one leader; tokens only grow", async () => {
    const t = await setup();
    const keepers = Array.from({ length: 6 }, (_, i) => t.keeper(`holder-tab-${i}`));
    const roles = await Promise.all(keepers.map((k) => k.tick()));
    expect(roles.filter((r) => r === "leader")).toHaveLength(1);
    const lease = await t.store.readLease("test-project", A);
    expect(lease?.token).toBe(1);
    const leader = keepers[roles.indexOf("leader")];
    await leader.release();
    const next = await Promise.all(keepers.map((k) => k.tick()));
    expect(next.filter((r) => r === "leader")).toHaveLength(1);
    expect((await t.store.readLease("test-project", A))?.token).toBe(2);
  });

  it("a follower takes over only after the heartbeat stood still for the TTL on its own monotonic clock", async () => {
    const t = await setup();
    const a = t.keeper("holder-a-0001"), b = t.keeper("holder-b-0001");
    expect(await a.tick()).toBe("leader");
    expect(await b.tick()).toBe("follower");
    for (let i = 0; i < 5; i++) { t.clock.advance(1000); expect(await a.tick()).toBe("leader"); expect(await b.tick()).toBe("follower"); }
    // a stops beating (tab closed, crashed or frozen)
    t.clock.advance(2999); expect(await b.tick()).toBe("follower");
    t.clock.advance(1); expect(await b.tick()).toBe("leader");
    expect((await t.store.readLease("test-project", A))?.token).toBe(2);
  });

  it("a stale leader that resumes after a hang is fenced out: no claim, no cursor, no recovery; its heartbeat fails", async () => {
    const t = await setup();
    await t.enqueue(1);
    const a = t.keeper("holder-a-0002"), b = t.keeper("holder-b-0002");
    await a.tick();
    const oldFence = a.current()!;
    await b.tick(); t.clock.advance(3000); await b.tick();
    expect(b.holds()).toBe(true);
    expect(a.holds()).toBe(false); // expired on its own clock too
    expect(await reason(t.store.claimNext(t.o.scope(), t.o.now, oldFence))).toBe("lease_lost");
    expect(await reason(t.store.recoverInterrupted(t.o.scope(), 0, t.o.now, oldFence))).toBe("lease_lost");
    expect(await reason(t.store.renewLease(oldFence))).toBe("lease_lost");
    expect((await t.store.readQueue(t.o.scope())).commands.map((c) => c.state)).toEqual(["pending"]);
    expect((await t.store.claimNext(t.o.scope(), t.o.now, b.current()!))?.claimId?.startsWith("2.")).toBe(true);
  });

  it("system time changes (store wall clock jumps either way) do not move any lease decision", async () => {
    let wall = 1_800_000_000_000;
    const s = freshStore({ clock: () => wall }), o = liveOwner();
    await s.store.bindAccount(o.scope(), o.now);
    let mono = 0;
    const a = new LeaseKeeper(s.another(), o.scope(), "holder-a-0003", o.now, () => mono, cfg);
    const b = new LeaseKeeper(s.another(), o.scope(), "holder-b-0003", o.now, () => mono, cfg);
    await a.tick(); await b.tick();
    wall += 10 * 24 * 3600_000; mono += 1000; await a.tick(); expect(await b.tick()).toBe("follower"); // +10 days
    wall -= 20 * 24 * 3600_000; mono += 1000; await a.tick(); expect(await b.tick()).toBe("follower"); // −20 days
    expect(a.holds()).toBe(true);
  });

  it("a new term recovers claims of earlier terms at once, whatever their wall-clock age; a claim of its own term stays", async () => {
    const t = await setup();
    await t.enqueue(1); await t.enqueue(2);
    const a = t.keeper("holder-a-0004"), b = t.keeper("holder-b-0004");
    await a.tick();
    const first = await t.store.claimNext(t.o.scope(), t.o.now, a.current()!);
    await a.release();
    await b.tick();
    expect(await t.store.recoverInterrupted(t.o.scope(), 3_600_000, t.o.now, b.current()!)).toBe(1);
    const mine = await t.store.claimNext(t.o.scope(), t.o.now, b.current()!);
    expect([first?.operationId, mine?.operationId]).toEqual([op(1), op(1)]);
    expect(await t.store.recoverInterrupted(t.o.scope(), 3_600_000, t.o.now, b.current()!)).toBe(0);
  });

  it("a damaged lease record fails closed (corrupt) and is moved by quarantineCorrupt; the lease then starts above", async () => {
    const t = await setup();
    const a = t.keeper("holder-a-0005");
    await a.tick(); await a.release();
    const { rawPut } = await import("../local/store.test-helper");
    await rawPut(t.idb, "leases", { project: "test-project", account: A, holder: 5 });
    expect(await reason(t.keeper("holder-b-0005").tick())).toBe("corrupt");
    expect(await t.store.quarantineCorrupt(t.o.scope(), t.o.now)).toBe(1);
    expect(await t.keeper("holder-b-0005").tick()).toBe("leader");
  });

  it("acquisition is owner-fenced and bound to the account (deleted account: refused)", async () => {
    const t = await setup();
    const a = t.keeper("holder-a-0006");
    t.o.set({ authGeneration: 99 });
    expect(await reason(a.tick())).toBe("owner_changed");
    expect(await t.store.readLease("test-project", A)).toBeNull();
    t.o.set({ authGeneration: 1 });
    await t.store.markAccountDeleted("test-project", A);
    expect(await reason(t.keeper("holder-a-0007").tick())).toBe("deleted");
    expect(await reason(t.store.acquireLease(t.o.scope(), "bad id!", null, t.o.now))).toBe("invalid");
  });
});
