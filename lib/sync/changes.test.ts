import { describe, expect, it } from "vitest";
import { captureChangesRead, changesReplyBelongs, decodeChangesPage, hasMore, nextAfter, CHANGES_PAGE_MAX } from "./changes";
import { A, B, owner } from "./fixtures.test-helper";

const op = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const entry = (c: number, edits: Record<string, unknown> = {}) => ({ cursor: String(c), operationId: op(c), domain: "probe", entityId: `e${c}`, revision: String(c), tombstone: false, ...edits });
const page = (after: number, head: number, cursors: number[], edits: Record<string, unknown> = {}) =>
  ({ account: A, project: "test-project", dataEpoch: "1", after: String(after), head: String(head), changes: cursors.map((c) => entry(c)), ...edits });
const req = (after: string, limit = 3) => ({ after, limit });

describe("SYNC-03B change feed page decoder", () => {
  it("accepts a contiguous page after `after`, frozen, bigint as strings", () => {
    const p = decodeChangesPage(page(2, 9, [3, 4, 5]), req("2"))!;
    expect(p.changes.map((e) => e.cursor)).toEqual(["3", "4", "5"]);
    expect(Object.isFrozen(p) && Object.isFrozen(p.changes) && Object.isFrozen(p.changes[0])).toBe(true);
    expect(nextAfter(p)).toBe("5"); expect(hasMore(p)).toBe(true);
  });

  it("accepts a short page only when it reaches head; an empty page only at head", () => {
    expect(decodeChangesPage(page(2, 4, [3, 4]), req("2"))).not.toBeNull();
    expect(decodeChangesPage(page(2, 9, [3, 4]), req("2"))).toBeNull(); // stops before head: would hide changes
    expect(decodeChangesPage(page(4, 4, []), req("4"))).not.toBeNull();
    expect(decodeChangesPage(page(4, 9, []), req("4"))).toBeNull();
    expect(hasMore(decodeChangesPage(page(4, 4, []), req("4"))!)).toBe(false);
  });

  it.each([
    ["a gap", page(2, 9, [3, 5, 6])], ["out of order", page(2, 9, [4, 3, 5])], ["a duplicate", page(2, 9, [3, 3, 4])],
    ["not starting at after + 1", page(2, 9, [4, 5, 6])], ["a cursor above head", page(2, 4, [3, 4, 5])], ["after above head", page(5, 4, [])],
    ["more than the limit", page(2, 9, [3, 4, 5, 6])], ["another after than asked", page(3, 9, [4, 5, 6])],
  ])("refuses %s", (_, input) => expect(decodeChangesPage(input, req("2"))).toBeNull());

  it.each([
    { account: "x" }, { project: "" }, { dataEpoch: "0" }, { dataEpoch: 1 }, { head: 9 }, { head: "09" }, { after: 2 },
    { head: "9223372036854775808" }, { changes: null }, { extra: true },
  ])("refuses a malformed page %j", (edit) => expect(decodeChangesPage(page(2, 9, [3, 4, 5], edit), req("2"))).toBeNull());

  it.each([
    { revision: "4" }, { cursor: 3 }, { cursor: "03" }, { operationId: "not-a-uuid" }, { operationId: "20000000-0000-4000-8000-00000000000A" },
    { domain: "Bad" }, { entityId: " x" }, { tombstone: "false" }, { payload: { body: "x" } },
  ])("refuses a corrupted entry %j (metadata only, revision = cursor)", (edit) => {
    const input = page(2, 3, []); input.changes = [entry(3, edit)];
    expect(decodeChangesPage(input, req("2", 1))).toBeNull();
  });

  it("refuses an invalid request itself and keeps exact bigint arithmetic past 2^53", () => {
    expect(decodeChangesPage(page(2, 9, [3]), { after: "2", limit: 0 })).toBeNull();
    expect(decodeChangesPage(page(2, 9, [3]), { after: "2", limit: CHANGES_PAGE_MAX + 1 })).toBeNull();
    expect(decodeChangesPage(page(2, 9, [3]), { after: "-1", limit: 1 })).toBeNull();
    const big = "9007199254740993", next = "9007199254740994";
    const input = { ...page(0, 0, []), after: big, head: next, changes: [{ ...entry(0), cursor: next, revision: next }] };
    expect(decodeChangesPage(input, { after: big, limit: 1 })?.changes[0].cursor).toBe(next);
  });

  it("pages through a feed with no skip and no repeat", () => {
    const head = 10, seen: string[] = [];
    let after = "0";
    for (let guard = 0; guard < 10; guard++) {
      const from = Number(after), cursors = Array.from({ length: Math.min(3, head - from) }, (_, i) => from + i + 1);
      const p = decodeChangesPage(page(from, head, cursors), req(after))!;
      seen.push(...p.changes.map((e) => e.cursor));
      after = nextAfter(p);
      if (!hasMore(p)) break;
    }
    expect(seen).toEqual(Array.from({ length: head }, (_, i) => String(i + 1)));
  });
});

describe("SYNC-03B late answers (owner, project, epoch, request)", () => {
  const ok = () => decodeChangesPage(page(2, 9, [3, 4, 5]), req("2"))!;
  it("accepts the answer to this request of this owner and epoch", () => {
    const now = owner({ dataEpoch: "1" });
    expect(changesReplyBelongs(captureChangesRead(now, "2", 3)!, ok(), now)).toBe(true);
  });
  it("refuses it after A → Guest → B → A, a reset, a deletion or another project", () => {
    const request = captureChangesRead(owner({ dataEpoch: "1" }), "2", 3)!;
    for (const now of [
      owner({ confirmedUserId: null, dataEpoch: "1" }), owner({ confirmedUserId: B, activeSpace: `account:${B}`, loadedSpace: `account:${B}`, dataEpoch: "1" }),
      owner({ authGeneration: 2, dataEpoch: "1" }), owner({ spaceGeneration: 2, dataEpoch: "1" }), owner({ dataEpoch: "2" }),
      owner({ dataEpoch: "1", lifecycle: "deleted" }), owner({ dataEpoch: "1", lifecycle: "resetting" }), owner({ dataEpoch: "1", project: "other" }),
    ]) expect(changesReplyBelongs(request, ok(), now)).toBe(false);
  });
  it("refuses a page of another account or an answer to another request", () => {
    const now = owner({ dataEpoch: "1" }), request = captureChangesRead(now, "2", 3)!;
    expect(changesReplyBelongs(request, { ...ok(), account: B }, now)).toBe(false);
    expect(changesReplyBelongs(captureChangesRead(now, "1", 3)!, ok(), now)).toBe(false);
    expect(captureChangesRead(owner({ dataEpoch: "1", lifecycle: "migration_required" }), "0", 3)).toBeNull();
    expect(captureChangesRead(owner({ dataEpoch: "1" }), "0", 0)).toBeNull();
  });
});
