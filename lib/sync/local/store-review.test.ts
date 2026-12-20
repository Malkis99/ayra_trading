// @vitest-environment node
/** SYNC-04 independent review FIX-01..05 and the additional audit: each test was RED on 76da516. */
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { A, B } from "../fixtures.test-helper";
import { SyncStoreError } from "./schema";
import { applied, asAccount, conflict, EPOCH, feedPage, freshStore, guest, identity, liveOwner, op, rawPut } from "./store.test-helper";

const reason = async (p: Promise<unknown>) => p.then(() => "ok", (e: unknown) => (e instanceof SyncStoreError ? e.reason : `other: ${String((e as Error)?.name ?? e)}`));
const sha256 = async (bytes: Uint8Array) => globalThis.crypto.subtle.digest("SHA-256", new Uint8Array(bytes));

async function bound(extra: Parameters<typeof freshStore>[0] = {}) {
  const s = freshStore(extra), o = liveOwner();
  await s.store.bindAccount(o.scope(), o.now);
  return { ...s, o };
}
type T = Awaited<ReturnType<typeof bound>>;
async function enqueue(t: T, n: number) {
  const prepared = await t.store.prepareCommand(t.o.scope(), op(n), identity(`t${n}`), { n }, t.o.now);
  return t.store.commitLocalChange(t.o.scope(), prepared, t.o.now);
}

describe("FIX-01 deletion: marker + retirement + quarantine of a damaged account row, atomically", () => {
  it("a damaged account row is replaced by the mark in one transaction; the account can never be re-activated", async () => {
    const t = await bound();
    await enqueue(t, 1);
    const damaged = { project: "test-project", account: A, junk: true };
    await rawPut(t.idb, "accounts", damaged);
    expect(await t.store.markAccountDeleted("test-project", A)).toEqual({ retired: 1 });
    expect(await t.store.readAccount("test-project", A)).toMatchObject({ deleted: true });
    expect((await t.store.readQuarantine("test-project", A)).map((q) => [q.source, q.raw])).toEqual([["accounts", damaged]]);
    expect((await t.store.readQueue(t.o.scope())).commands.map((c) => c.state)).toEqual(["retired"]);
    expect(await reason(t.store.bindAccount(t.o.scope(), t.o.now))).toBe("deleted");
    t.o.set({ dataEpoch: "9" });
    expect(await reason(t.store.switchEpoch(t.o.scope(), t.o.now))).toBe("deleted");
    await t.store.eraseAccount("test-project", A);
    await t.store.close();
    expect(await t.another().readAccount("test-project", A)).toMatchObject({ deleted: true });
  });

  it("erase never removes an account row it cannot read (it could be a deletion mark): fail closed", async () => {
    const t = await bound();
    await rawPut(t.idb, "accounts", { project: "test-project", account: A, junk: true });
    expect(await reason(t.store.eraseAccount("test-project", A))).toBe("corrupt");
  });
});

describe("FIX-02 an operationId is never reusable", () => {
  it("abandon + prune does not free the operationId (abandoned commands are kept; only receipted ones are pruned)", async () => {
    const t = await bound();
    await enqueue(t, 1);
    const c = (await t.store.claimNext(t.o.scope(), t.o.now))!;
    await t.store.recordRejection(t.o.scope(), op(1), c.claimId!, "invalid_request", t.o.now);
    await t.store.abandon(t.o.scope(), op(1), t.o.now);
    await t.store.pruneSettled(t.o.scope(), t.o.now);
    expect(await reason(enqueue(t, 1))).toBe("duplicate");
    expect((await t.store.readQueue(t.o.scope())).commands.map((x) => x.state)).toEqual(["abandoned"]);
  });
});

describe("FIX-03 requestHash is verified (SHA-256 outside the transaction, re-checked atomically before claim)", () => {
  it("a well-formed but wrong requestHash is never deliverable and is quarantined explicitly", async () => {
    const t = await bound();
    const c = await enqueue(t, 1);
    await rawPut(t.idb, "outbox", { ...c, requestHash: "0".repeat(64) });
    expect(await reason(t.store.claimNext(t.o.scope(), t.o.now))).toBe("corrupt");
    expect((await t.store.readQueue(t.o.scope())).corrupt).toBe(1);
    expect(await t.store.quarantineCorrupt(t.o.scope(), t.o.now)).toBe(1);
    expect((await t.store.readQuarantine("test-project", A)).map((q) => q.source)).toEqual(["outbox"]);
    expect(await t.store.claimNext(t.o.scope(), t.o.now)).toBeNull();
  });

  it("a record changed between the hash check and the claim is not claimed", async () => {
    let tamper: (() => Promise<void>) | null = null;
    const t = await bound({ digest: async (bytes: Uint8Array) => { const f = tamper; tamper = null; if (f) await f(); return sha256(bytes); } });
    const c = await enqueue(t, 1);
    tamper = () => rawPut(t.idb, "outbox", { ...c, requestHash: "1".repeat(64) });
    expect(await reason(t.store.claimNext(t.o.scope(), t.o.now))).toBe("corrupt");
    expect((await t.store.readQueue(t.o.scope())).commands.filter((x) => x.state === "sending")).toEqual([]);
  });
});

describe("FIX-04 owner, persisted epoch and deletion fences on every mutation", () => {
  it("prepareCommand: an owner change during the asynchronous hash is refused", async () => {
    let during: (() => void) | null = null;
    const t = await bound({ digest: async (bytes: Uint8Array) => { during?.(); return sha256(bytes); } });
    during = () => { t.o.set(guest()); };
    expect(await reason(t.store.prepareCommand(t.o.scope(), op(1), identity("t1"), { n: 1 }, t.o.now))).toBe("owner_changed");
  });

  it("markSendUnknown after A → Guest → B → A is refused and changes nothing", async () => {
    const t = await bound();
    await enqueue(t, 1);
    const old = t.o.scope();
    const c = (await t.store.claimNext(old, t.o.now))!;
    t.o.set(guest()); t.o.set(asAccount(B, 2)); t.o.set(asAccount(A, 3));
    expect(await reason(t.store.markSendUnknown(old, op(1), c.claimId!, t.o.now))).toBe("owner_changed");
    expect((await t.store.readQueue(t.o.scope())).commands[0].state).toBe("sending");
  });

  it("a tab whose context is stale cannot act after another connection moved the persisted epoch or deleted the account", async () => {
    const t = await bound();
    await enqueue(t, 1); await enqueue(t, 2);
    const c = (await t.store.claimNext(t.o.scope(), t.o.now))!;
    const stale = t.o.scope(); // this tab still believes epoch 5 is active
    const other = liveOwner({ dataEpoch: "9" });
    await t.another().switchEpoch(other.scope(), other.now);
    expect(await reason(t.store.abandon(stale, op(2), t.o.now))).toBe("epoch_stale");
    expect(await reason(t.store.markSendUnknown(stale, op(1), c.claimId!, t.o.now))).toBe("epoch_stale");
    expect(await reason(t.store.pruneSettled(stale, t.o.now))).toBe("epoch_stale");
    expect(await reason(t.store.quarantineCorrupt(stale, t.o.now))).toBe("epoch_stale");
    await t.another().markAccountDeleted("test-project", A);
    for (const p of [t.store.recordRejection(other.scope(), op(1), c.claimId!, "invalid_request", other.now), t.store.abandon(other.scope(), op(2), other.now),
      t.store.pruneSettled(other.scope(), other.now), t.store.markSendUnknown(other.scope(), op(1), c.claimId!, other.now), t.store.quarantineCorrupt(other.scope(), other.now)])
      expect(await reason(p)).toBe("deleted");
  });
});

describe("FIX-05 receipts are epoch-isolated", () => {
  it("the active scope of a new epoch does not read a receipt of the old epoch", async () => {
    const t = await bound();
    await enqueue(t, 1);
    await t.store.claimNext(t.o.scope(), t.o.now);
    await t.store.recordAnswer(t.o.scope(), op(1), conflict(op(1), "exists", "3"), t.o.now);
    const old = t.o.scope();
    t.o.set({ dataEpoch: "9" });
    await t.store.switchEpoch(t.o.scope(), t.o.now);
    expect(await t.store.readReceipt(t.o.scope(), op(1))).toBeNull();
    expect((await t.store.readReceipt(old, op(1)))?.answer.outcome).toBe("conflict");
  });
});

describe("additional audit", () => {
  it("a quarantined damaged cursor restarts the feed from 0 safely: metadata reapplies idempotently, tombstones and seq stay", async () => {
    const t = await bound();
    const p = feedPage(t.o.get(), 0, 2, [{ cursor: 1, entityId: "x" }, { cursor: 2, entityId: "x", tombstone: true }]);
    await t.store.applyChangesPage(p.request, p.page, t.o.now);
    await enqueue(t, 1);
    await rawPut(t.idb, "cursors", { project: "test-project", account: A, dataEpoch: EPOCH, cursor: "zz" });
    expect(await t.store.quarantineCorrupt(t.o.scope(), t.o.now)).toBe(1);
    expect(await t.store.readCursor(t.o.scope())).toBeNull();
    const again = feedPage(t.o.get(), 0, 2, [{ cursor: 1, entityId: "x" }, { cursor: 2, entityId: "x", tombstone: true }]);
    expect((await t.store.applyChangesPage(again.request, again.page, t.o.now)).cursor).toBe("2");
    expect(await t.store.readEntity(t.o.scope(), "journal", "x")).toMatchObject({ serverRevision: "2", tombstone: true });
    expect((await t.store.readAccount("test-project", A))?.nextSeq).toBe(2);
  });

  it("nextSeq never decreases across claims, receipts, an epoch switch and a deletion mark", async () => {
    const t = await bound();
    await enqueue(t, 1); await enqueue(t, 2);
    await t.store.claimNext(t.o.scope(), t.o.now);
    await t.store.recordAnswer(t.o.scope(), op(1), applied(op(1), "4"), t.o.now);
    t.o.set({ dataEpoch: "9" });
    await t.store.switchEpoch(t.o.scope(), t.o.now);
    expect((await t.store.readAccount("test-project", A))?.nextSeq).toBe(3);
    await enqueue(t, 3);
    expect((await t.store.readQueue(t.o.scope())).commands[0].seq).toBe(3);
    await t.store.markAccountDeleted("test-project", A);
    expect((await t.store.readAccount("test-project", A))?.nextSeq).toBe(4);
  });
});
