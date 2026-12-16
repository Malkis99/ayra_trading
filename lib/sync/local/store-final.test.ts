// @vitest-environment node
/** SYNC-04 final integrity review FIX-06..09: each defect test was RED on d2553a24. */
import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { A, B, scope as scopeOf } from "../fixtures.test-helper";
import { SyncStoreError } from "./schema";
import { applied, asAccount, conflict, EPOCH, freshStore, identity, liveOwner, op, rawPut } from "./store.test-helper";

const reason = async (p: Promise<unknown>) => p.then(() => "ok", (e: unknown) => (e instanceof SyncStoreError ? e.reason : `other: ${String((e as Error)?.name ?? e)}`));
const sha256 = async (bytes: Uint8Array) => globalThis.crypto.subtle.digest("SHA-256", new Uint8Array(bytes));

async function bound(extra: Parameters<typeof freshStore>[0] = {}) {
  const s = freshStore(extra), o = liveOwner();
  await s.store.bindAccount(o.scope(), o.now);
  return { ...s, o };
}
type T = Awaited<ReturnType<typeof bound>>;
async function enqueue(t: T, n: number, entity = `t${n}`, store = t.store) {
  const prepared = await store.prepareCommand(t.o.scope(), op(n), identity(entity), { n, entity }, t.o.now);
  return store.commitLocalChange(t.o.scope(), prepared, t.o.now);
}
const notActive = async (t: T) => {
  expect(await reason(t.store.bindAccount(t.o.scope(), t.o.now))).not.toBe("ok");
  const higher = liveOwner({ dataEpoch: "9" });
  expect(await reason(t.store.switchEpoch(higher.scope(), higher.now))).not.toBe("ok");
  expect(await reason(enqueue(t, 77))).not.toBe("ok");
  const row = await t.store.readAccount("test-project", A).catch(() => "unreadable");
  expect(row === "unreadable" || (row as { deleted: boolean } | null)?.deleted === true).toBe(true);
};

describe("FIX-06 the deletion marker is irreversible, also when it is damaged", () => {
  it("quarantine never removes an unreadable account row; bind/switchEpoch/erase/reopen never re-activate the account", async () => {
    const t = await bound();
    await t.store.markAccountDeleted("test-project", A);
    await rawPut(t.idb, "accounts", { project: "test-project", account: A, deleted: "yes?" });
    await t.store.quarantineCorrupt(t.o.scope(), t.o.now);
    await notActive(t);
    expect(await reason(t.store.eraseAccount("test-project", A))).toBe("corrupt");
    await t.store.close();
    const again = t.another();
    expect(await reason(again.bindAccount(t.o.scope(), t.o.now))).not.toBe("ok");
    // the server-confirmed deletion can always be recorded again over the damaged row
    await again.markAccountDeleted("test-project", A);
    expect(await reason(again.bindAccount(t.o.scope(), t.o.now))).toBe("deleted");
  });
});

describe("FIX-07 an operationId stays reserved in every state, including quarantine", () => {
  it("a quarantined command (wrong hash) keeps its operationId reserved, across reopen and a concurrent connection", async () => {
    const t = await bound();
    const c = await enqueue(t, 1);
    await rawPut(t.idb, "outbox", { ...c, requestHash: "0".repeat(64) });
    const other = t.another();
    const [q, dup] = await Promise.all([t.store.quarantineCorrupt(t.o.scope(), t.o.now), reason(enqueue(t, 1, "different", other))]);
    expect(q).toBe(1); expect(dup).toBe("duplicate");
    expect(await reason(enqueue(t, 1, "different"))).toBe("duplicate");
    await t.store.close();
    expect(await reason(enqueue(t, 1, "different", t.another()))).toBe("duplicate");
  });

  it("an undecodable command and a quarantined receipt keep their operationIds reserved", async () => {
    const t = await bound();
    await rawPut(t.idb, "outbox", { operationId: op(2), project: "test-project", account: A, wire: "{" });
    await enqueue(t, 3);
    await t.store.quarantineCorrupt(t.o.scope(), t.o.now);
    await t.store.claimNext(t.o.scope(), t.o.now);
    await t.store.recordAnswer(t.o.scope(), op(3), applied(op(3), "4"), t.o.now);
    expect(await t.store.pruneSettled(t.o.scope(), t.o.now)).toBe(1);
    await rawPut(t.idb, "receipts", { operationId: op(3), project: "test-project", account: A, garbage: true });
    expect(await t.store.quarantineCorrupt(t.o.scope(), t.o.now)).toBe(1);
    expect(await reason(enqueue(t, 2, "different"))).toBe("duplicate");
    expect(await reason(enqueue(t, 3, "different"))).toBe("duplicate");
  });

  it("every outbox state keeps its operationId reserved (pending … retired, and applied after an explicit prune)", async () => {
    const t = await bound();
    const claimNew = async (n: number) => { await enqueue(t, n); const c = (await t.store.claimNext(t.o.scope(), t.o.now))!; expect(c.operationId).toBe(op(n)); return c; };
    await claimNew(10); // sending
    await claimNew(12); await t.store.recordAnswer(t.o.scope(), op(12), applied(op(12), "5"), t.o.now); // applied
    await claimNew(13); await t.store.recordAnswer(t.o.scope(), op(13), conflict(op(13), "exists", "2"), t.o.now); // conflict
    const c14 = await claimNew(14); await t.store.recordRejection(t.o.scope(), op(14), c14.claimId!, "invalid_request", t.o.now); // rejected
    const c15 = await claimNew(15); await t.store.recordRejection(t.o.scope(), op(15), c15.claimId!, "invalid_request", t.o.now);
    await t.store.abandon(t.o.scope(), op(15), t.o.now); // abandoned
    const c11 = await claimNew(11); await t.store.markSendUnknown(t.o.scope(), op(11), c11.claimId!, t.o.now); // unknown
    await enqueue(t, 16); // pending
    const states = Object.fromEntries((await t.store.readQueue(t.o.scope())).commands.map((c) => [c.operationId.slice(-2), c.state]));
    expect(states).toEqual({ 10: "sending", 11: "unknown", 12: "applied", 13: "conflict", 14: "rejected", 15: "abandoned", 16: "pending" });
    expect(await t.store.pruneSettled(t.o.scope(), t.o.now)).toBe(1); // 12 leaves the outbox; its receipt stays
    for (const n of [10, 11, 12, 13, 14, 15, 16]) expect(await reason(enqueue(t, n, `x${n}`))).toBe("duplicate");
    t.o.set({ dataEpoch: "9" });
    await t.store.switchEpoch(t.o.scope(), t.o.now);
    expect((await t.store.readQueue(t.o.scope())).otherEpochs.find((c) => c.operationId === op(16))?.state).toBe("retired");
    for (const n of [10, 16]) expect(await reason(enqueue(t, n, `y${n}`))).toBe("duplicate");
  });
});

describe("FIX-08 only a valid receipt of exactly this command authorizes pruning or a duplicate answer", () => {
  async function appliedOne() {
    const t = await bound();
    const c = await enqueue(t, 1);
    await t.store.claimNext(t.o.scope(), t.o.now);
    await t.store.recordAnswer(t.o.scope(), op(1), applied(op(1), "4"), t.o.now);
    return { t, c };
  }
  it.each([
    ["an undecodable receipt", (r: Record<string, unknown>) => ({ ...r, answer: "broken" })],
    ["a receipt of another request hash", (r: Record<string, unknown>) => ({ ...r, requestHash: "1".repeat(64) })],
    ["a receipt of another epoch", (r: Record<string, unknown>) => ({ ...r, dataEpoch: "4", answer: { ...(r.answer as object), dataEpoch: "4" } })],
    ["a receipt of another account", (r: Record<string, unknown>) => ({ ...r, account: B })],
    ["a conflict receipt for an applied command", (r: Record<string, unknown>) => ({ ...r, answer: conflict(op(1), "exists", "2") })],
  ])("%s does not authorize pruning", async (_, damage) => {
    const { t } = await appliedOne();
    const stored = (await t.store.readReceipt(t.o.scope(), op(1)))!;
    await rawPut(t.idb, "receipts", damage(stored as unknown as Record<string, unknown>));
    expect(await t.store.pruneSettled(t.o.scope(), t.o.now)).toBe(0);
    expect((await t.store.readQueue(t.o.scope())).commands.map((c) => c.state)).toEqual(["applied"]);
  });

  it("a stored receipt that does not belong to the command is not accepted as a duplicate", async () => {
    const { t } = await appliedOne();
    const stored = (await t.store.readReceipt(t.o.scope(), op(1)))!;
    await rawPut(t.idb, "receipts", { ...stored, requestHash: "1".repeat(64) });
    expect(await reason(t.store.recordAnswer(t.o.scope(), op(1), applied(op(1), "4", EPOCH, "replay"), t.o.now))).toBe("corrupt");
  });
});

describe("FIX-09 the owner scope is captured once: a mutated scope object cannot re-attribute a call", () => {
  it("prepareCommand: a scope object changed to B during the hash (while B became active) is refused", async () => {
    const b = liveOwner(asAccount(B, 2));
    let during: (() => void) | null = null;
    const t = await bound({ digest: async (bytes: Uint8Array) => { during?.(); return sha256(bytes); } });
    await t.store.bindAccount(b.scope(), b.now);
    const mutable = { ...t.o.scope() };
    during = () => { Object.assign(mutable, scopeOf(b.get())); t.o.set(asAccount(B, 2)); };
    expect(await reason(t.store.prepareCommand(mutable, op(1), identity("t1"), { n: 1 }, t.o.now))).toBe("owner_changed");
  });

  it("claimNext: a scope object changed to B during the hash does not claim B's command", async () => {
    const t = await bound({ digest: async (bytes: Uint8Array) => { during?.(); return sha256(bytes); } });
    let during: (() => void) | null = null;
    const b = liveOwner(asAccount(B, 2));
    await t.store.bindAccount(b.scope(), b.now);
    await t.store.commitLocalChange(b.scope(), await t.store.prepareCommand(b.scope(), op(50), identity("b1"), { b: 1 }, b.now), b.now);
    await enqueue(t, 1);
    const mutable = { ...t.o.scope() };
    during = () => { during = null; Object.assign(mutable, scopeOf(b.get())); t.o.set(asAccount(B, 2)); };
    expect(await reason(t.store.claimNext(mutable, t.o.now))).toBe("owner_changed");
    expect((await t.store.readQueue(b.scope())).commands.map((c) => c.state)).toEqual(["pending"]);
  });
});
