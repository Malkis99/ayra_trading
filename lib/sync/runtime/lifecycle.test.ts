// @vitest-environment node
/** SYNC-05 account lifecycle safety + change-feed coordination: a stale coordinator never writes into a new scope. */
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { A, B } from "../fixtures.test-helper";
import { asAccount, guest, rawPut } from "../local/store.test-helper";
import { op, scenario } from "./runtime.test-helper";

const hang = () => new Promise<never>(() => undefined);

describe("SYNC-05 account lifecycle safety", () => {
  it("A → Guest → B → A during a send: the old coordinator stops, its late answer writes nothing into the new A scope", async () => {
    const t = await scenario();
    await t.enqueue();
    let answer!: () => void;
    t.server.script.push(() => new Promise((r) => { answer = () => r("apply"); }));
    const old = t.coordinator({ config: { requestTimeoutMs: 600_000 } });
    old.start(); await t.clock.advance(0);
    t.o.set(guest()); t.o.set(asAccount(B, 2)); t.o.set(asAccount(A, 3));
    answer(); await t.clock.advance(0);
    expect(old.status()).toMatchObject({ state: "STOPPED", reason: "owner_changed" });
    expect(await t.states()).toEqual([[op(1), "sending", 1]]); // the late answer of the old generation is refused
    // the new A context recovers the claim of the earlier term and settles it by replay (applied once on the server)
    const fresh = t.coordinator(); fresh.start();
    await t.clock.advance(0);
    expect(await t.states()).toEqual([[op(1), "applied", 2]]);
    expect(t.server.applies).toBe(1);
    await t.stopAll();
  });

  it("logout during a send: the request is aborted, nothing is written afterwards, the command stays for this account", async () => {
    const t = await scenario();
    await t.enqueue();
    t.server.script.push(hang);
    const c = t.coordinator({ config: { requestTimeoutMs: 600_000 } }); c.start();
    await t.clock.advance(0);
    t.o.set(guest());
    c.kick(); await t.clock.advance(0);
    await c.stop();
    expect(c.status().reason).toBe("owner_changed");
    t.o.set(asAccount(A, 1));
    expect((await t.states()).map((s) => s[1])).toEqual(["sending"]);
    expect(t.clock.pending()).toBe(0);
  });

  it("reset (epoch switch) in another tab during an active lease: the leader stops BLOCKED epoch_changed; old commands are retired, never sent in the new epoch", async () => {
    const t = await scenario();
    await t.enqueue();
    t.server.script.push(() => ({ kind: "retry", retryAfterMs: null }));
    const c = t.coordinator(); c.start();
    await t.clock.advance(0);
    const other = { ...t.o.get(), dataEpoch: "9" };
    await t.store.switchEpoch({ ...t.o.scope(), dataEpoch: "9" }, () => other);
    await t.clock.advance(1000);
    expect(c.status()).toMatchObject({ state: "BLOCKED", reason: "epoch_changed" });
    expect(t.server.sends).toHaveLength(1);
    expect((await t.store.readQueue({ ...t.o.scope(), dataEpoch: "9" })).otherEpochs.map((x) => x.state)).toEqual(["retired"]);
  });

  it("account deletion during a request: the answer cannot settle it, the coordinator stops; reopening the browser keeps it deleted", async () => {
    const t = await scenario();
    await t.enqueue();
    let answer!: () => void;
    t.server.script.push(() => new Promise((r) => { answer = () => r("apply"); }));
    const c = t.coordinator({ config: { requestTimeoutMs: 600_000 } }); c.start();
    await t.clock.advance(0);
    await t.store.markAccountDeleted("test-project", A);
    answer(); await t.clock.advance(0);
    expect(c.status()).toMatchObject({ state: "BLOCKED", reason: "account_deleted" });
    await t.store.close();
    const reopened = t.coordinator({}, t.another());
    reopened.start(); await t.clock.advance(0);
    expect(reopened.status()).toMatchObject({ state: "BLOCKED", reason: "account_deleted" });
    expect(t.server.sends).toHaveLength(1);
  });

  it("the server reports an account-level condition for the feed (deleted / epoch / not provisioned): BLOCKED with that reason, no retries", async () => {
    for (const reason of ["account_deleted", "epoch_mismatch", "control_not_provisioned", "incompatible_client"] as const) {
      const t = await scenario();
      t.server.feedScript.push(() => ({ kind: "blocked", reason }));
      const c = t.coordinator(); c.start();
      await t.clock.advance(60_000);
      expect(c.status()).toMatchObject({ state: "BLOCKED", reason });
      expect(t.server.reads).toHaveLength(1);
    }
  });
});

describe("SYNC-05 change feed coordination", () => {
  it("reads pages one after another from the stored cursor up to the head; entities are only marked stale", async () => {
    const t = await scenario({ config: { pageLimit: 2 } });
    for (let i = 1; i <= 5; i++) t.server.feed.push({ cursor: String(i), operationId: op(900 + i), domain: "journal", entityId: `f${i}`, revision: String(i), tombstone: false });
    const c = t.coordinator(); c.start();
    await t.clock.advance(0);
    expect(t.server.reads.map((r) => r.after)).toEqual(["0", "2", "4"]);
    expect((await t.store.readCursor(t.o.scope()))?.cursor).toBe("5");
    expect(await t.store.readEntity(t.o.scope(), "journal", "f3")).toMatchObject({ serverRevision: "3", stale: true, local: null });
    await c.stop();
  });

  it("a gap (page not continuing at the cursor) or a head regression is refused, the cursor stays, the coordinator stops", async () => {
    for (const kind of ["gap", "regression"] as const) {
      const t = await scenario();
      t.server.feed.push({ cursor: "1", operationId: op(901), domain: "journal", entityId: "f1", revision: "1", tombstone: false });
      const c = t.coordinator(); c.start();
      await t.clock.advance(0);
      expect((await t.store.readCursor(t.o.scope()))?.cursor).toBe("1");
      if (kind === "gap") {
        t.server.feedScript.push((req) => ({ kind: "page", page: { account: req.account, project: req.project, dataEpoch: req.dataEpoch, after: "7", head: "9",
          changes: [{ cursor: "8", operationId: op(908), domain: "journal", entityId: "f8", revision: "8", tombstone: false }] } }));
      } else {
        // the stored head is 5; the server now claims head 2 for the same cursor: a regression the store refuses
        await rawPut(t.idb, "cursors", { v: 1, project: "test-project", account: A, dataEpoch: "5", cursor: "1", head: "5", updatedAt: 1 });
        t.server.feedScript.push((req) => ({ kind: "page", page: { account: req.account, project: req.project, dataEpoch: req.dataEpoch, after: req.after, head: "2",
          changes: [{ cursor: "2", operationId: op(902), domain: "journal", entityId: "f2", revision: "2", tombstone: false }] } }));
      }
      await t.clock.advance(10_000);
      expect(c.status()).toMatchObject({ state: "BLOCKED", reason: kind === "gap" ? "invalid_page" : "cursor_mismatch" });
      expect((await t.store.readCursor(t.o.scope()))?.cursor).toBe("1");
      expect(await t.store.readEntity(t.o.scope(), "journal", kind === "gap" ? "f8" : "f2")).toBeNull();
    }
  });

  it("an expired cursor asks for a resnapshot (BLOCKED resnapshot_required), never a silent restart from 0", async () => {
    const t = await scenario();
    t.server.feedScript.push(() => ({ kind: "blocked", reason: "cursor_expired" }));
    const c = t.coordinator(); c.start();
    await t.clock.advance(0);
    expect(c.status()).toMatchObject({ state: "BLOCKED", reason: "resnapshot_required" });
    expect(await t.store.readCursor(t.o.scope())).toBeNull();
  });

  it("a late feed page after an owner change is not stored", async () => {
    const t = await scenario();
    t.server.feed.push({ cursor: "1", operationId: op(901), domain: "journal", entityId: "f1", revision: "1", tombstone: false });
    let release!: () => void;
    t.server.feedScript.push(async (req) => { await new Promise<void>((r) => { release = r; }); return { kind: "page", page: { account: req.account, project: req.project, dataEpoch: req.dataEpoch, after: "0", head: "1", changes: [t.server.feed[0]] } }; });
    const c = t.coordinator({ config: { requestTimeoutMs: 600_000 } }); c.start();
    await t.clock.advance(0);
    t.o.set(asAccount(A, 7));
    release(); await t.clock.advance(0);
    expect(await t.store.readCursor(t.o.scope())).toBeNull();
    expect(c.status()).toMatchObject({ state: "STOPPED", reason: "owner_changed" });
  });

  it("corrupt IndexedDB records stop the coordinator (BLOCKED corrupt) until quarantined; diagnostics show counts only", async () => {
    const t = await scenario();
    const cmd = await t.enqueue();
    await rawPut(t.idb, "outbox", { ...cmd, requestHash: "0".repeat(64) });
    const c = t.coordinator(); c.start();
    await t.clock.advance(0);
    expect(c.status()).toMatchObject({ state: "BLOCKED", reason: "corrupt" });
    expect(t.server.sends).toHaveLength(0);
    const d = await c.diagnostics();
    expect(d).toMatchObject({ state: "BLOCKED", reason: "corrupt", corrupt: 1, unfinished: false, storeError: null });
    expect(JSON.stringify(d)).not.toMatch(/wire|requestHash|holder|"num"|entity/);
  });
});
