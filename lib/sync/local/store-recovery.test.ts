// @vitest-environment node
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { A } from "../fixtures.test-helper";
import { createSyncLocalStore } from "./store";
import { SCHEMA_CURRENT, SCHEMA_V1, SYNC_DB_VERSION, SyncStoreError, UPGRADES, verifySchema } from "./schema";
import { applied, freshStore, identity, liveOwner, op, rawPut } from "./store.test-helper";

const reason = async (p: Promise<unknown>) => p.then(() => "ok", (e: unknown) => (e instanceof SyncStoreError ? e.reason : `other: ${String(e)}`));

async function bound() {
  const s = freshStore(), o = liveOwner();
  await s.store.bindAccount(o.scope(), o.now);
  return { ...s, o };
}
async function enqueue(t: Awaited<ReturnType<typeof bound>>, n: number, store = t.store) {
  const prepared = await store.prepareCommand(t.o.scope(), op(n), identity(`t${n}`), { n }, t.o.now);
  return store.commitLocalChange(t.o.scope(), prepared, t.o.now);
}

describe("SYNC-04 crash recovery and reopen", () => {
  it("a delivery interrupted by a crash becomes unknown (never applied) and is retried with the same id; the replay settles it", async () => {
    const t = await bound();
    await enqueue(t, 1);
    const claimed = (await t.store.claimNext(t.o.scope(), t.o.now))!;
    await t.store.close(); // the tab is gone; a new one opens the same database
    const reopened = t.another();
    expect((await reopened.readQueue(t.o.scope())).commands[0].state).toBe("sending");
    expect(await reopened.recoverInterrupted(t.o.scope(), 10_000, t.o.now)).toBe(0); // a live claim is not stolen
    expect(await reopened.recoverInterrupted(t.o.scope(), 0, t.o.now)).toBe(1);
    const retry = (await reopened.claimNext(t.o.scope(), t.o.now))!;
    expect([retry.operationId, retry.requestHash, retry.wire, retry.attempts]).toEqual([claimed.operationId, claimed.requestHash, claimed.wire, 2]);
    expect((await reopened.markSendUnknown(t.o.scope(), op(1), claimed.claimId!, t.o.now)).superseded).toBe(true); // the dead attempt cannot settle it
    await reopened.recordAnswer(t.o.scope(), op(1), applied(op(1), "3", "5", "replay"), t.o.now);
    expect((await reopened.readQueue(t.o.scope())).commands[0]).toMatchObject({ state: "applied", attempts: 2 });
  });

  it("an answer that arrives before the local commit finished cannot create or confirm anything", async () => {
    const t = await bound();
    expect(await reason(t.store.recordAnswer(t.o.scope(), op(1), applied(op(1), "3"), t.o.now))).toBe("not_found");
    expect(await t.store.readReceipt(t.o.scope(), op(1))).toBeNull();
  });

  it("everything committed survives closing and reopening the database", async () => {
    const t = await bound();
    await enqueue(t, 1); await enqueue(t, 2);
    await t.store.close();
    const again = t.another();
    expect((await again.readQueue(t.o.scope())).commands.map((c) => [c.seq, c.state])).toEqual([[1, "pending"], [2, "pending"]]);
    expect((await again.readAccount("test-project", A))?.nextSeq).toBe(3);
  });
});

describe("SYNC-04 concurrent connections (fake IndexedDB; real browsers in e2e/sync-local-idb.spec.ts)", () => {
  it("two connections: no lost update, unique seqs, one winner per operationId, one claim per command", async () => {
    const t = await bound();
    const other = t.another();
    await Promise.all(Array.from({ length: 20 }, (_, i) => enqueue(t, i + 1, i % 2 ? other : t.store)));
    const view = await t.store.readQueue(t.o.scope());
    expect(view.commands.map((c) => c.seq)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    const dup = await Promise.allSettled([enqueue(t, 99), enqueue(t, 99, other)]);
    expect(dup.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const claims = await Promise.all(Array.from({ length: 30 }, (_, i) => (i % 2 ? other : t.store).claimNext(t.o.scope(), t.o.now)));
    const ids = claims.filter(Boolean).map((c) => c!.operationId);
    expect(new Set(ids).size).toBe(ids.length); expect(ids).toHaveLength(21);
  });
});

describe("SYNC-04 schema, upgrade, availability, damage", () => {
  it("IndexedDB missing → unavailable; a foreign database of the same name → schema_invalid (never adopted)", async () => {
    expect(await reason(createSyncLocalStore({ idb: null }).readAccount("test-project", A))).toBe("unavailable");
    const idb = new IDBFactory();
    await new Promise<void>((res) => { const r = idb.open("ayra_sync_v1", 1); r.onupgradeneeded = () => r.result.createObjectStore("other"); r.onsuccess = () => { r.result.close(); res(); }; });
    expect(await reason(createSyncLocalStore({ idb }).readAccount("test-project", A))).toBe("schema_invalid");
  });

  it("an upgrade in another tab closes this connection; data survives; this code then refuses the newer schema", async () => {
    const t = await bound();
    await enqueue(t, 1);
    const future = SYNC_DB_VERSION + 1;
    const v2 = { ...UPGRADES, [future]: (_db: IDBDatabase, tx: IDBTransaction) => { tx.objectStore("outbox").createIndex("byState", "state", { unique: false }); } };
    const verify2 = (db: IDBDatabase, tx: IDBTransaction) => verifySchema(db, tx, { ...SCHEMA_CURRENT, outbox: { ...SCHEMA_CURRENT.outbox, indexes: [...SCHEMA_CURRENT.outbox.indexes, { name: "byState", keyPath: "state", unique: false }] } });
    const newer = createSyncLocalStore({ idb: t.idb, version: future, upgrades: v2, verify: verify2, timeoutMs: 500 });
    expect((await newer.readQueue(t.o.scope())).commands.map((c) => c.operationId)).toEqual([op(1)]);
    expect(await reason(t.store.readQueue(t.o.scope()))).toBe("schema_newer");
  });

  it("an upgrade blocked by a connection that never closes fails within the bound and changes nothing", async () => {
    const t = await bound();
    await enqueue(t, 1);
    const holder = await new Promise<IDBDatabase>((res) => { const r = t.idb.open("ayra_sync_v1", SYNC_DB_VERSION); r.onsuccess = () => res(r.result); }); // ignores versionchange
    const failing = { ...UPGRADES, [SYNC_DB_VERSION + 1]: () => undefined };
    expect(await reason(createSyncLocalStore({ idb: t.idb, version: SYNC_DB_VERSION + 1, upgrades: failing, verify: () => true, timeoutMs: 200 }).readQueue(t.o.scope()))).toBe("blocked");
    holder.close();
    await t.store.close();
    const after = t.another();
    expect((await after.readQueue(t.o.scope())).commands.map((c) => c.operationId)).toEqual([op(1)]);
  });

  it("SYNC-05: a version 1 database (SYNC-04) is upgraded to version 2 in place; every record survives, the lease store is added", async () => {
    const s = freshStore({ version: 1, upgrades: { 1: UPGRADES[1] }, verify: (db, tx) => verifySchema(db, tx, SCHEMA_V1) }), o = liveOwner();
    await s.store.bindAccount(o.scope(), o.now);
    await s.store.commitLocalChange(o.scope(), await s.store.prepareCommand(o.scope(), op(1), identity("t1"), { n: 1 }, o.now), o.now);
    await s.store.close();
    const v2 = createSyncLocalStore({ idb: s.idb });
    expect((await v2.readQueue(o.scope())).commands.map((c) => c.operationId)).toEqual([op(1)]);
    expect(await v2.readLease("test-project", A)).toBeNull();
    expect((await s.idb.databases()).find((d) => d.name === "ayra_sync_v1")?.version).toBe(SYNC_DB_VERSION);
  });

  it("a failing upgrade step aborts the whole upgrade (all or nothing)", async () => {
    const idb = new IDBFactory();
    const broken = { 1: (db: IDBDatabase) => { db.createObjectStore("accounts"); throw new Error("step failed"); } };
    expect(await reason(createSyncLocalStore({ idb, upgrades: broken }).readAccount("test-project", A))).toBe("upgrade_failed");
    const dbs = await idb.databases();
    expect(dbs.find((d) => d.name === "ayra_sync_v1")?.version ?? 0).toBe(0);
  });

  it("corrupt records stop delivery (fail closed) until quarantined with their raw value; nothing is guessed", async () => {
    const t = await bound();
    await enqueue(t, 1);
    const damaged = { operationId: op(7), project: "test-project", account: A, dataEpoch: "5", wire: "{" };
    await rawPut(t.idb, "outbox", damaged);
    await rawPut(t.idb, "outbox", { operationId: "not-even-attributable" });
    expect((await t.store.readQueue(t.o.scope())).corrupt).toBe(2);
    expect(await reason(t.store.claimNext(t.o.scope(), t.o.now))).toBe("corrupt");
    await rawPut(t.idb, "cursors", { project: "test-project", account: A, dataEpoch: "5", cursor: "x" });
    expect(await reason(t.store.readCursor(t.o.scope()))).toBe("corrupt");
    expect(await t.store.quarantineCorrupt(t.o.scope(), t.o.now)).toBe(3);
    const q = await t.store.readQuarantine("test-project", A);
    expect(q.map((r) => r.source).sort()).toEqual(["cursors", "outbox"]); // the unattributable one has no owner index entry
    expect(q.find((r) => r.source === "outbox")?.raw).toEqual(damaged);
    expect((await t.store.claimNext(t.o.scope(), t.o.now))?.operationId).toBe(op(1));
    expect(await t.store.readCursor(t.o.scope())).toBeNull();
  });

  it("a tampered stored wire no longer matches its canonical text and is treated as corrupt", async () => {
    const t = await bound();
    const c = await enqueue(t, 1);
    await rawPut(t.idb, "outbox", { ...c, wire: '{"n":2}' });
    expect((await t.store.readQueue(t.o.scope())).corrupt).toBe(1);
    expect(await reason(t.store.claimNext(t.o.scope(), t.o.now))).toBe("corrupt");
  });
});
