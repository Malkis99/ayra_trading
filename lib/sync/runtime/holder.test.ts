// @vitest-environment node
/**
 * SYNC-05A FIX-10: the leader identity contract. A fence is (holder, token); when a damaged lease loses its term counter,
 * only a holder that is never reused keeps an old leader's fence from equalling a new leader's.
 */
import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { A } from "../fixtures.test-helper";
import { rawPut } from "../local/store.test-helper";
import { isLeaseHolder } from "../local/records";
import { createSyncCoordinator } from "./coordinator";
import { scenario } from "./runtime.test-helper";

const PROJECT = "test-project";
afterEach(() => { vi.unstubAllGlobals(); });

describe("FIX-10 leader identity: unique per instance, never reused", () => {
  it("every coordinator gets its own random holder (valid format, no repeats across 25 instances)", async () => {
    const t = await scenario();
    const holders = new Set<string>();
    for (let i = 0; i < 25; i++) {
      const c = t.coordinator();
      c.start();
      await t.clock.advance(0);
      const row = await t.store.readLease(PROJECT, A);
      expect(isLeaseHolder(row?.holder)).toBe(true);
      holders.add(row!.holder!);
      await c.stop();
    }
    expect(holders.size).toBe(25);
  });

  it("an explicit holderId is accepted once; a second coordinator (even after the first stopped) is refused", async () => {
    const t = await scenario();
    const first = t.coordinator({ holderId: "unique-holder-aaaa1111" });
    first.start();
    await t.clock.advance(0);
    expect((await t.store.readLease(PROJECT, A))?.holder).toBe("unique-holder-aaaa1111");
    expect(() => t.coordinator({ holderId: "unique-holder-aaaa1111" })).toThrow(/never reused/);
    await first.stop();
    expect(() => t.coordinator({ holderId: "unique-holder-aaaa1111" })).toThrow(/never reused/);
    expect(() => t.coordinator({ holderId: "unique-holder-bbbb2222" })).not.toThrow();
  });

  it("a malformed explicit holderId is refused before anything is built", async () => {
    const t = await scenario();
    for (const bad of ["", "short", "has space in it!", "x".repeat(65), "é".repeat(12)]) {
      expect(() => t.coordinator({ holderId: bad })).toThrow(/holderId must be/);
    }
    expect(t.clock.pending()).toBe(0);
  });

  it("without a secure random source the coordinator cannot be created (no weak fallback)", async () => {
    const t = await scenario();
    vi.stubGlobal("crypto", {});
    expect(() => createSyncCoordinator({ store: t.store, transport: t.server, now: t.o.now })).toThrow();
  });
});

describe("FIX-10 after a damaged lease loses its term history the old leader's fence still cannot match", () => {
  it("unreadable token and no open claim: the next term starts at 1 — the same number — yet the old fence is refused", async () => {
    const t = await scenario();
    await t.enqueue();
    const scope = t.o.scope();
    const oldFence = await t.store.acquireLease(scope, "holder-old-0001", null, t.o.now);
    expect(oldFence.token).toBe(1);
    await rawPut(t.idb, "leases", { project: PROJECT, account: A, holder: 42, token: "x", beat: "x" });
    expect(await t.store.quarantineCorrupt(scope, t.o.now)).toBe(1);
    const c = t.coordinator();
    c.start();
    await t.clock.advance(0);
    const row = (await t.store.readLease(PROJECT, A))!;
    expect(row.token).toBe(oldFence.token); // history lost: equal term numbers…
    expect(row.holder).not.toBe(oldFence.holder); // …but a different, never-reused identity
    // every late write of the old leader is fenced out
    await expect(t.store.claimNext(scope, t.o.now, oldFence)).rejects.toMatchObject({ reason: "lease_lost" });
    await expect(t.store.renewLease(oldFence)).rejects.toMatchObject({ reason: "lease_lost" });
    expect(await t.store.releaseLease(oldFence)).toBe(false); // and it cannot release the new leader's lease either
    expect((await t.store.readLease(PROJECT, A))?.holder).toBe(row.holder);
    await t.clock.advance(5000);
    expect(t.server.applies).toBe(1); // the new leader delivers normally
    await t.stopAll();
  });
});
