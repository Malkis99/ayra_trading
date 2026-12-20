// @vitest-environment node
/** SYNC-04 final hardening FIX-10..12 (static-audit findings, reproduced here first; RED on 6fbced7f). */
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { A, B } from "../fixtures.test-helper";
import { SyncStoreError } from "./schema";
import type { PreparedCommand } from "./store";
import { applied, asAccount, EPOCH, freshStore, identity, liveOwner, op, rawPut } from "./store.test-helper";

const reason = async (p: Promise<unknown>) => p.then(() => "ok", (e: unknown) => (e instanceof SyncStoreError ? e.reason : `other: ${String((e as Error)?.name ?? e)}`));
const sha256 = (bytes: Uint8Array) => globalThis.crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
const later = <T>(v: T) => new Promise<T>((resolve) => setTimeout(() => resolve(v), 5)); // a real macrotask: a live IDB transaction would auto-commit

async function bound(extra: Parameters<typeof freshStore>[0] = {}) {
  const s = freshStore(extra), o = liveOwner();
  await s.store.bindAccount(o.scope(), o.now);
  return { ...s, o };
}
type T = Awaited<ReturnType<typeof bound>>;
const prepare = (t: T, n: number, entity = `t${n}`) => t.store.prepareCommand(t.o.scope(), op(n), identity(entity), { n, entity }, t.o.now);
async function nothingWritten(t: T) {
  expect((await t.store.readQueue(t.o.scope())).commands).toEqual([]);
  expect(await t.store.readEntity(t.o.scope(), "journal", "t1")).toBeNull();
  expect((await t.store.readAccount("test-project", A))?.nextSeq).toBe(1);
}

describe("FIX-10 a PreparedCommand is verified before it is stored", () => {
  it("a well-formed but wrong SHA-256 is refused: no command, no overlay, no seq", async () => {
    const t = await bound();
    const good = await prepare(t, 1, "t1");
    const forged: PreparedCommand = { ...good, requestHash: "a".repeat(64) };
    expect(await reason(t.store.commitLocalChange(t.o.scope(), forged, t.o.now))).toBe("invalid");
    await nothingWritten(t);
    expect(await t.store.claimNext(t.o.scope(), t.o.now)).toBeNull();
  });

  it("identity, canonical and wire must agree with each other and with the hash", async () => {
    const t = await bound();
    const good = await prepare(t, 1, "t1");
    const other = await prepare(t, 2, "t1");
    const cases: PreparedCommand[] = [
      { ...good, wire: other.wire },                                          // wire of another intent
      { ...good, canonical: other.canonical, requestHash: other.requestHash }, // canonical+hash of another intent
      { ...good, identity: { ...good.identity, action: "update", expectedRevision: "3" } },
      { ...good, hashVersion: 2 as never },
    ];
    for (const c of cases) expect(await reason(t.store.commitLocalChange(t.o.scope(), c, t.o.now))).toBe("invalid");
    await nothingWritten(t);
    expect((await t.store.commitLocalChange(t.o.scope(), good, t.o.now)).requestHash).toBe(good.requestHash);
  });

  it("the snapshot is taken before the asynchronous check: mutating the caller's object meanwhile changes nothing", async () => {
    let during: (() => void) | null = null;
    const t = await bound({ digest: async (b) => { const sum = await sha256(b); during?.(); return later(sum); } });
    const good = await prepare(t, 1, "t1");
    const other = await prepare(t, 2, "t9");
    const mutable = { ...good, identity: { ...good.identity } } as { -readonly [K in keyof PreparedCommand]: PreparedCommand[K] };
    during = () => { Object.assign(mutable, { wire: other.wire, canonical: other.canonical, requestHash: other.requestHash, operationId: op(2) }); mutable.identity = other.identity; };
    const stored = await t.store.commitLocalChange(t.o.scope(), mutable, t.o.now);
    expect([stored.operationId, stored.entityId, stored.wire, stored.requestHash]).toEqual([op(1), "t1", good.wire, good.requestHash]);
  });

  it("an owner change during the check is refused after it, and nothing is written", async () => {
    let during: (() => void) | null = null;
    const t = await bound({ digest: async (b) => { const sum = await sha256(b); during?.(); return later(sum); } });
    const good = await prepare(t, 1, "t1");
    const before = t.o.scope();
    during = () => t.o.set(asAccount(B, 2));
    expect(await reason(t.store.commitLocalChange(before, good, t.o.now))).toBe("owner_changed");
    t.o.set(asAccount(A, 1));
    during = null;
    await nothingWritten(t);
  });
});

describe("FIX-11 eraseAccount only purges an account whose deletion is confirmed", () => {
  it("without a deletion mark nothing is erased: unsent commands stay, the account stays as it was", async () => {
    const t = await bound();
    await t.store.commitLocalChange(t.o.scope(), await prepare(t, 1, "t1"), t.o.now);
    expect(await reason(t.store.eraseAccount("test-project", A))).toBe("not_deleted");
    expect((await t.store.readQueue(t.o.scope())).commands.map((c) => [c.operationId, c.state])).toEqual([[op(1), "pending"]]);
    expect(await t.store.readAccount("test-project", A)).toMatchObject({ deleted: false, nextSeq: 2 });
  });

  it("an account never seen on this device is not erased into a state a late call could bind again", async () => {
    const s = freshStore(), o = liveOwner();
    expect(await reason(s.store.eraseAccount("test-project", A))).toBe("not_deleted");
    await s.store.markAccountDeleted("test-project", A);
    await s.store.eraseAccount("test-project", A);
    expect(await reason(s.store.bindAccount(o.scope(), o.now))).toBe("deleted");
  });

  it("with the mark: purges only that account, late writes and reopen stay refused; a concurrent connection sees all or nothing", async () => {
    const t = await bound();
    await t.store.commitLocalChange(t.o.scope(), await prepare(t, 1, "t1"), t.o.now);
    const b = liveOwner(asAccount(B, 1));
    await t.store.bindAccount(b.scope(), b.now);
    await t.store.commitLocalChange(b.scope(), await t.store.prepareCommand(b.scope(), op(50), identity("b1"), { b: 1 }, b.now), b.now);
    const late = await prepare(t, 2, "t2");
    await t.store.markAccountDeleted("test-project", A);
    const other = t.another();
    const [erased, view] = await Promise.all([t.store.eraseAccount("test-project", A), other.readQueue(t.o.scope())]);
    expect(erased).toBeUndefined();
    expect([0, 1]).toContain(view.otherEpochs.length + view.commands.length); // before or after the purge, never half
    expect(await reason(t.store.commitLocalChange(t.o.scope(), late, t.o.now))).toBe("deleted");
    expect(await reason(t.store.recordAnswer(t.o.scope(), op(1), applied(op(1), "3"), t.o.now))).toBe("deleted");
    await t.store.close();
    const again = t.another();
    expect(await reason(again.bindAccount(t.o.scope(), t.o.now))).toBe("deleted");
    expect((await again.readQueue(b.scope())).commands.map((c) => c.operationId)).toEqual([op(50)]);
  });
});

describe("FIX-12 a receipt replayed after pruneSettled", () => {
  async function pruned(extra: Parameters<typeof freshStore>[0] = {}) {
    const t = await bound(extra);
    await t.store.commitLocalChange(t.o.scope(), await prepare(t, 1, "t1"), t.o.now);
    await t.store.claimNext(t.o.scope(), t.o.now);
    await t.store.recordAnswer(t.o.scope(), op(1), applied(op(1), "3"), t.o.now);
    expect(await t.store.pruneSettled(t.o.scope(), t.o.now)).toBe(1);
    return t;
  }

  it("the identical answer is recognised as already settled and changes nothing, also after reopening", async () => {
    const t = await pruned();
    const entity = await t.store.readEntity(t.o.scope(), "journal", "t1");
    const receipt = await t.store.readReceipt(t.o.scope(), op(1));
    expect(await t.store.recordAnswer(t.o.scope(), op(1), applied(op(1), "3", EPOCH, "replay"), t.o.now)).toEqual({ kind: "settled", receipt });
    await t.store.close();
    const again = t.another();
    expect((await again.recordAnswer(t.o.scope(), op(1), applied(op(1), "3"), t.o.now)).kind).toBe("settled");
    expect(await again.readEntity(t.o.scope(), "journal", "t1")).toEqual(entity);
    expect(await again.readReceipt(t.o.scope(), op(1))).toEqual(receipt);
    expect((await again.readQueue(t.o.scope())).commands).toEqual([]);
  });

  it("a contradicting answer is kept in quarantine and refused, as before pruning", async () => {
    const t = await pruned();
    expect(await reason(t.store.recordAnswer(t.o.scope(), op(1), applied(op(1), "4"), t.o.now))).toBe("receipt_mismatch");
    expect((await t.store.readQuarantine("test-project", A)).map((q) => [q.source, q.reason])).toEqual([["receipts", "receipt_mismatch"]]);
    expect((await t.store.readReceipt(t.o.scope(), op(1)))?.answer.revision).toBe("3");
  });

  it("another account, another epoch, a late owner context or a damaged receipt never settle it", async () => {
    const t = await pruned();
    const b = liveOwner(asAccount(B, 1));
    await t.store.bindAccount(b.scope(), b.now);
    expect(await reason(t.store.recordAnswer(b.scope(), op(1), applied(op(1), "3"), b.now))).toBe("not_found");
    const old = t.o.scope();
    t.o.set(asAccount(A, 7));
    expect(await reason(t.store.recordAnswer(old, op(1), applied(op(1), "3"), t.o.now))).toBe("owner_changed");
    t.o.set({ dataEpoch: "9" });
    await t.store.switchEpoch(t.o.scope(), t.o.now);
    expect(await reason(t.store.recordAnswer(t.o.scope(), op(1), applied(op(1), "3", "9"), t.o.now))).toBe("not_found");
    const t2 = await pruned();
    await rawPut(t2.idb, "receipts", { operationId: op(1), project: "test-project", account: A, junk: true });
    expect(await reason(t2.store.recordAnswer(t2.o.scope(), op(1), applied(op(1), "3"), t2.o.now))).toBe("corrupt");
  });
});
