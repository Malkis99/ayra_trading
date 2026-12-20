// @vitest-environment node
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { B } from "../fixtures.test-helper";
import { allowed, transition } from "./machine";
import { COMMAND_STATES, type OutboxRecord } from "./records";
import { SyncStoreError } from "./schema";
import { applied, asAccount, conflict, EPOCH, feedPage, freshStore, guest, identity, liveOwner, op } from "./store.test-helper";
import { A } from "../fixtures.test-helper";

const reason = async (p: Promise<unknown>) => p.then(() => "ok", (e: unknown) => (e instanceof SyncStoreError ? e.reason : `other: ${String(e)}`));

async function bound() {
  const s = freshStore(), o = liveOwner();
  await s.store.bindAccount(o.scope(), o.now);
  return { ...s, o };
}
async function enqueue(t: Awaited<ReturnType<typeof bound>>, n: number, entityId = `t${n}`, intent: unknown = { n }) {
  const prepared = await t.store.prepareCommand(t.o.scope(), op(n), identity(entityId), intent, t.o.now);
  return t.store.commitLocalChange(t.o.scope(), prepared, t.o.now);
}

describe("SYNC-04 atomic local change + outbox", () => {
  it("commits the command, the entity overlay and the next seq together", async () => {
    const t = await bound();
    const c = await enqueue(t, 1);
    expect(c).toMatchObject({ state: "pending", seq: 1, attempts: 0, dataEpoch: EPOCH, account: A, hashVersion: 1 });
    expect((await t.store.readQueue(t.o.scope())).commands.map((x) => x.operationId)).toEqual([op(1)]);
    expect((await t.store.readEntity(t.o.scope(), "journal", "t1"))?.local).toMatchObject({ operationId: op(1), wire: '{"n":1}', seq: 1 });
    expect((await t.store.readAccount("test-project", A))?.nextSeq).toBe(2);
  });

  it("aborts everything when a later step of the transaction fails (corrupt entity) — no command, no seq", async () => {
    const t = await bound();
    const { rawPut } = await import("./store.test-helper");
    await rawPut(t.idb, "entities", { project: "test-project", account: A, dataEpoch: EPOCH, domain: "journal", entityId: "t1", junk: true });
    expect(await reason(enqueue(t, 1))).toBe("corrupt");
    expect((await t.store.readQueue(t.o.scope())).commands).toEqual([]);
    expect((await t.store.readAccount("test-project", A))?.nextSeq).toBe(1);
  });

  it("rolls back on a quota failure of the last write — the outbox add is undone too", async () => {
    const t = await bound();
    const proto = (await import("fake-indexeddb")).IDBObjectStore.prototype;
    const original = proto.put;
    proto.put = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore["put"]>) {
      if (this.name === "accounts") throw new DOMException("quota", "QuotaExceededError");
      return original.apply(this, args);
    };
    try { expect(await reason(enqueue(t, 1))).toBe("quota"); } finally { proto.put = original; }
    expect((await t.store.readQueue(t.o.scope())).commands).toEqual([]);
    expect(await t.store.readEntity(t.o.scope(), "journal", "t1")).toBeNull();
    expect((await t.store.readAccount("test-project", A))?.nextSeq).toBe(1);
  });

  it("refuses a duplicate operationId — also after the command was settled and pruned (receipt kept)", async () => {
    const t = await bound();
    await enqueue(t, 1);
    expect(await reason(enqueue(t, 1, "other"))).toBe("duplicate");
    expect((await t.store.readQueue(t.o.scope())).commands).toHaveLength(1);
    const c = (await t.store.claimNext(t.o.scope(), t.o.now))!;
    await t.store.recordAnswer(t.o.scope(), c.operationId, applied(op(1), "7"), t.o.now);
    expect(await t.store.pruneSettled(t.o.scope(), t.o.now)).toBe(1);
    expect(await reason(enqueue(t, 1, "again"))).toBe("duplicate");
  });

  it("keeps hash and wire immutable: caller mutation, retries and recovery never change them", async () => {
    const t = await bound();
    const intent = { n: 1, nested: { list: [1, 2] } };
    const prepared = await t.store.prepareCommand(t.o.scope(), op(1), identity("t1"), intent, t.o.now);
    intent.n = 2; intent.nested.list.push(3);
    const c = await t.store.commitLocalChange(t.o.scope(), prepared, t.o.now);
    expect(c.wire).toBe('{"n":1,"nested":{"list":[1,2]}}');
    const first = (await t.store.claimNext(t.o.scope(), t.o.now))!;
    await t.store.markSendUnknown(t.o.scope(), first.operationId, first.claimId!, t.o.now);
    const second = (await t.store.claimNext(t.o.scope(), t.o.now))!;
    for (const k of ["operationId", "requestHash", "wire", "canonical", "seq", "createdAt"] as const) expect(second[k]).toBe(c[k]);
    expect(second.attempts).toBe(2); expect(second.claimId).not.toBe(first.claimId);
  });
});

describe("SYNC-04 outbox state machine", () => {
  it("allows exactly the listed edges and nothing implicit", () => {
    const edges = COMMAND_STATES.flatMap((s) => (["claim", "send_unknown", "recover", "applied", "conflict", "rejected", "retire", "abandon"] as const)
      .filter((e) => allowed(s, e)).map((e) => `${s}-${e}->${allowed(s, e)}`));
    expect(edges.sort()).toEqual([
      "conflict-abandon->abandoned", "conflict-retire->retired", "pending-claim->sending", "pending-retire->retired",
      "rejected-abandon->abandoned", "rejected-retire->retired", "retired-abandon->abandoned",
      "sending-applied->applied", "sending-conflict->conflict", "sending-recover->unknown", "sending-rejected->rejected",
      "sending-retire->retired", "sending-send_unknown->unknown",
      "unknown-applied->applied", "unknown-claim->sending", "unknown-conflict->conflict", "unknown-rejected->rejected", "unknown-retire->retired",
    ].sort());
  });

  it("refuses a receipt for a command that was never delivered, and abandoning an open command", async () => {
    const t = await bound();
    await enqueue(t, 1);
    expect(await reason(t.store.recordAnswer(t.o.scope(), op(1), applied(op(1), "7"), t.o.now))).toBe("transition");
    expect(await reason(t.store.abandon(t.o.scope(), op(1), t.o.now))).toBe("transition");
    expect((await t.store.readQueue(t.o.scope())).commands[0].state).toBe("pending");
  });

  it("a superseded attempt cannot settle the newer one", () => {
    const base = { state: "sending", claimId: "new", claimedAt: 1, attempts: 2 } as unknown as OutboxRecord;
    expect(transition(base, { type: "send_unknown", claimId: "old", at: 2 })).toEqual({ ok: false, reason: "superseded" });
    expect(transition(base, { type: "rejected", claimId: "old", code: "epoch_mismatch", at: 2 })).toEqual({ ok: false, reason: "superseded" });
  });
});

describe("SYNC-04 receipts", () => {
  it("records receipt + state + server metadata in one step; a replay is idempotent; a contradiction is quarantined", async () => {
    const t = await bound();
    await enqueue(t, 1);
    const c = (await t.store.claimNext(t.o.scope(), t.o.now))!;
    expect(await t.store.recordAnswer(t.o.scope(), c.operationId, applied(op(1), "7"), t.o.now)).toMatchObject({ kind: "recorded", command: { state: "applied" } });
    expect(await t.store.readEntity(t.o.scope(), "journal", "t1")).toMatchObject({ serverRevision: "7", tombstone: false, stale: true, local: { acknowledgedRevision: "7" } });
    expect((await t.store.recordAnswer(t.o.scope(), op(1), applied(op(1), "7", EPOCH, "replay"), t.o.now)).kind).toBe("duplicate");
    expect(await reason(t.store.recordAnswer(t.o.scope(), op(1), applied(op(1), "8"), t.o.now))).toBe("receipt_mismatch");
    expect((await t.store.readQuarantine("test-project", A)).map((q) => q.reason)).toEqual(["receipt_mismatch"]);
    expect((await t.store.readReceipt(t.o.scope(), op(1)))?.answer.revision).toBe("7");
    expect(await reason(t.store.recordAnswer(t.o.scope(), op(1), { ...applied(op(1), "7"), cursor: "8" }, t.o.now))).toBe("invalid");
    expect(await reason(t.store.recordAnswer(t.o.scope(), op(1), applied(op(2), "7"), t.o.now))).toBe("owner_changed");
  });

  it("a conflict keeps the local intent and records the server's revision", async () => {
    const t = await bound();
    await enqueue(t, 1);
    await t.store.claimNext(t.o.scope(), t.o.now);
    await t.store.recordAnswer(t.o.scope(), op(1), conflict(op(1), "exists", "4"), t.o.now);
    expect(await t.store.readEntity(t.o.scope(), "journal", "t1")).toMatchObject({ serverRevision: "4", local: { operationId: op(1), acknowledgedRevision: null } });
    expect((await t.store.readQueue(t.o.scope())).commands[0].state).toBe("conflict");
  });
});

describe("SYNC-04 change-feed cursor", () => {
  it("moves the cursor only together with the entries, contiguously; regression, gap and lower head are refused", async () => {
    const t = await bound();
    const p1 = feedPage(t.o.get(), 0, 5, [{ cursor: 1, entityId: "a" }, { cursor: 2, entityId: "b" }, { cursor: 3, entityId: "a" }], 3);
    expect((await t.store.applyChangesPage(p1.request, p1.page, t.o.now)).cursor).toBe("3");
    expect(await t.store.readEntity(t.o.scope(), "journal", "a")).toMatchObject({ serverRevision: "3", stale: true });
    expect(await reason(t.store.applyChangesPage(p1.request, p1.page, t.o.now))).toBe("cursor_mismatch"); // replay = regression
    const gap = feedPage(t.o.get(), 4, 5, [{ cursor: 5, entityId: "c" }]);
    expect(await reason(t.store.applyChangesPage(gap.request, gap.page, t.o.now))).toBe("cursor_mismatch");
    const p2 = feedPage(t.o.get(), 3, 9, [{ cursor: 4, entityId: "d" }], 1);
    await t.store.applyChangesPage(p2.request, p2.page, t.o.now);
    const lowerHead = feedPage(t.o.get(), 4, 4, []); // a valid page on its own, but the head went down: refused
    expect(await reason(t.store.applyChangesPage(lowerHead.request, lowerHead.page, t.o.now))).toBe("cursor_mismatch");
    const foreign = feedPage(t.o.get(), 4, 9, [{ cursor: 5, entityId: "e" }]);
    expect(await reason(t.store.applyChangesPage(foreign.request, { ...foreign.page, after: "3" }, t.o.now))).toBe("owner_changed"); // not the answer to this request
    expect((await t.store.readCursor(t.o.scope()))).toMatchObject({ cursor: "4", head: "9" });
    expect(await t.store.readEntity(t.o.scope(), "journal", "c")).toBeNull();
  });

  it("preserves tombstones: a lower revision never clears one; a local edit does not clear it", async () => {
    const t = await bound();
    const p = feedPage(t.o.get(), 0, 4, [{ cursor: 1, entityId: "t1" }, { cursor: 2, entityId: "x" }, { cursor: 3, entityId: "y" }, { cursor: 4, entityId: "t1", tombstone: true }]);
    await t.store.applyChangesPage(p.request, p.page, t.o.now);
    const prepared = await t.store.prepareCommand(t.o.scope(), op(1), identity("t1", "update", "1"), { n: 1 }, t.o.now);
    await t.store.commitLocalChange(t.o.scope(), prepared, t.o.now);
    await t.store.claimNext(t.o.scope(), t.o.now);
    await t.store.recordAnswer(t.o.scope(), op(1), conflict(op(1), "revision", "2"), t.o.now); // stale lower revision
    expect(await t.store.readEntity(t.o.scope(), "journal", "t1")).toMatchObject({ serverRevision: "4", tombstone: true, local: { operationId: op(1) } });
  });
});

describe("SYNC-04 account and epoch isolation", () => {
  it("A's commands, cache and receipts are invisible and unusable for B", async () => {
    const t = await bound();
    await enqueue(t, 1);
    const b = liveOwner(asAccount(B, 1));
    await t.store.bindAccount(b.scope(), b.now);
    expect((await t.store.readQueue(b.scope())).commands).toEqual([]);
    expect(await t.store.claimNext(b.scope(), b.now)).toBeNull();
    expect(await reason(t.store.recordAnswer(b.scope(), op(1), applied(op(1), "7"), b.now))).toBe("not_found");
    expect(await t.store.readEntity(b.scope(), "journal", "t1")).toBeNull();
  });

  it("A → Guest → B → A: a late answer and a late write of the earlier A context are refused; the new A context works", async () => {
    const t = await bound();
    await enqueue(t, 1);
    const old = t.o.scope();
    const claimed = (await t.store.claimNext(old, t.o.now))!;
    const prepared = await t.store.prepareCommand(old, op(2), identity("t2"), { n: 2 }, t.o.now);
    t.o.set(guest()); t.o.set(asAccount(B, 2)); t.o.set(asAccount(A, 3));
    expect(await reason(t.store.recordAnswer(old, op(1), applied(op(1), "7"), t.o.now))).toBe("owner_changed");
    expect(await reason(t.store.commitLocalChange(old, prepared, t.o.now))).toBe("owner_changed");
    expect((await t.store.readQueue(t.o.scope())).commands.map((c) => [c.operationId, c.state])).toEqual([[op(1), "sending"]]);
    await t.store.recordAnswer(t.o.scope(), claimed.operationId, applied(op(1), "7"), t.o.now);
    expect((await t.store.readQueue(t.o.scope())).commands[0].state).toBe("applied");
  });

  it("an epoch switch retires the old epoch's commands (never re-bound), drops its cache and cursor; stale epochs are refused", async () => {
    const t = await bound();
    await enqueue(t, 1);
    const p = feedPage(t.o.get(), 0, 1, [{ cursor: 1, entityId: "z" }]);
    await t.store.applyChangesPage(p.request, p.page, t.o.now);
    const old = t.o.scope();
    t.o.set({ dataEpoch: "9" });
    expect(await t.store.switchEpoch(t.o.scope(), t.o.now)).toEqual({ retired: 1 });
    const view = await t.store.readQueue(t.o.scope());
    expect(view.commands).toEqual([]); expect(view.otherEpochs.map((c) => [c.dataEpoch, c.state])).toEqual([[EPOCH, "retired"]]);
    expect(await t.store.claimNext(t.o.scope(), t.o.now)).toBeNull();
    expect(await t.store.readCursor(old)).toBeNull(); expect(await t.store.readEntity(old, "journal", "z")).toBeNull();
    t.o.set({ dataEpoch: EPOCH });
    expect(await reason(t.store.switchEpoch(old, t.o.now))).toBe("epoch_stale");
    expect(await reason(t.store.bindAccount(old, t.o.now))).toBe("epoch_stale");
    expect(await reason(enqueue(t, 2))).toBe("epoch_stale");
    t.o.set({ dataEpoch: "9" });
    expect((await t.store.abandon(t.o.scope(), op(1), t.o.now)).state).toBe("abandoned"); // explicit decision only
  });

  it("a deletion mark is add-only: it retires commands and refuses every later write; erase purges only that account", async () => {
    const t = await bound();
    await enqueue(t, 1);
    const b = liveOwner(asAccount(B, 1));
    await t.store.bindAccount(b.scope(), b.now);
    await t.store.commitLocalChange(b.scope(), await t.store.prepareCommand(b.scope(), op(50), identity("b1"), { b: 1 }, b.now), b.now);
    expect(await t.store.markAccountDeleted("test-project", A)).toEqual({ retired: 1 });
    expect(await reason(enqueue(t, 2))).toBe("deleted");
    expect(await reason(t.store.bindAccount(t.o.scope(), t.o.now))).toBe("deleted");
    await t.store.eraseAccount("test-project", A);
    expect((await t.store.readAccount("test-project", A))?.deleted).toBe(true);
    expect((await t.store.readQueue(t.o.scope())).otherEpochs.concat((await t.store.readQueue(t.o.scope())).commands)).toEqual([]);
    expect((await t.store.readQueue(b.scope())).commands.map((c) => c.operationId)).toEqual([op(50)]);
    expect(await t.store.markAccountDeleted("test-project", "00000000-0000-4000-8000-0000000000ff")).toEqual({ retired: 0 });
    expect(await t.store.readAccount("test-project", "00000000-0000-4000-8000-0000000000ff")).toMatchObject({ deleted: true, dataEpoch: null });
  });
});
