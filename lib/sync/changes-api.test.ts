import { describe, expect, it, vi } from "vitest";
import { handleChangesRead } from "./changes-api";
import { A, B } from "./fixtures.test-helper";

const project = "test-project";
const op = (n: number) => `20000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const body = () => ({ account: A, project, dataEpoch: "5", after: "2", head: "4", changes: [3, 4].map((c) => ({ cursor: String(c), operationId: op(c), domain: "probe", entityId: `e${c}`, revision: String(c), tombstone: false })) });
const deps = () => ({ project, getUser: vi.fn(async () => ({ id: A })), rpc: vi.fn(async () => ({ data: body() as unknown, error: null as unknown })) });
const request = (query = "protocol=1&schema=2&epoch=5&after=2&limit=10") => new Request(`http://localhost/api/sync/changes?${query}`);

describe("SYNC-03B GET /api/sync/changes", () => {
  it("reads the verified session's page with no caller UID, bigints as strings, no-store", async () => {
    const d = deps(); const r = await handleChangesRead(request(), d);
    expect(r.status).toBe(200); expect(r.body).toEqual(body());
    expect(d.rpc).toHaveBeenCalledWith({ p_project: project, p_protocol: 1, p_schema: 2, p_epoch: "5", p_after: "2", p_limit: 10 });
    expect(r.headers["Cache-Control"]).toBe("no-store"); expect(r.headers.Vary).toBe("Cookie, Authorization");
  });

  it.each([
    "", "protocol=1&schema=2&epoch=5&after=2", "protocol=1&schema=2&epoch=5&after=2&limit=10&user_id=x",
    "protocol=1&schema=2&epoch=5&after=2&limit=10&after=3", "protocol=1&schema=2&epoch=0&after=2&limit=10",
    "protocol=1&schema=2&epoch=05&after=2&limit=10", "protocol=1&schema=2&epoch=5&after=-1&limit=10", "protocol=1&schema=2&epoch=5&after=2.0&limit=10",
    "protocol=1&schema=2&epoch=5&after=9223372036854775808&limit=10", "protocol=1&schema=2&epoch=5&after=2&limit=0",
    "protocol=1&schema=2&epoch=5&after=2&limit=501", "protocol=1&schema=2&epoch=5&after=2&limit=010", "protocol=1&schema=2&epoch=5&after=2&limit=1e1",
  ])("rejects an invalid query %s before any Auth or RPC", async (query) => {
    const d = deps(); const r = await handleChangesRead(request(query), d);
    expect(r.status).toBe(400); expect(d.getUser).not.toHaveBeenCalled(); expect(d.rpc).not.toHaveBeenCalled();
  });

  it.each(["protocol=2&schema=2&epoch=5&after=2&limit=10", "protocol=1&schema=1&epoch=5&after=2&limit=10"])("426 for an incompatible client %s", async (query) => {
    expect((await handleChangesRead(request(query), deps())).status).toBe(426);
  });

  it("fails closed for a Guest, an unconfigured server or an Auth failure", async () => {
    const d = deps();
    expect((await handleChangesRead(request(), { ...d, getUser: async () => null })).status).toBe(401);
    expect((await handleChangesRead(request(), { ...d, project: null })).status).toBe(503);
    expect((await handleChangesRead(request(), { ...d, getUser: async () => { throw Error("private"); } })).body).toEqual({ error: "sync_unavailable" });
    expect(d.rpc).not.toHaveBeenCalled();
  });

  it.each([
    [{ code: "55000", message: "sync_control_missing" }, 404, "control_not_provisioned"],
    [{ code: "42501", message: "sync_epoch_mismatch" }, 409, "epoch_mismatch"],
    [{ code: "42501", message: "sync_lifecycle_blocked" }, 409, "lifecycle_blocked"],
    [{ code: "22023", message: "sync_cursor_ahead" }, 409, "cursor_ahead"],
    [{ code: "22023", message: "sync_cursor_expired" }, 410, "cursor_expired"],
    [{ code: "42501", message: "sync_account_deleted" }, 410, "account_deleted"],
    [{ code: "42501", message: "sync_control_incompatible" }, 503, "sync_unavailable"],
    [{ code: "PGRST202", message: "Could not find the function public.sync_changes" }, 503, "sync_unavailable"],
    [{ code: "42501", message: "sync_cursor_ahead" }, 503, "sync_unavailable"],
    [{ code: "22023", message: "sync_cursor_ahead: detail" }, 503, "sync_unavailable"],
  ])("maps only exact SQL errors to typed answers %j", async (error, status, code) => {
    const d = deps(); d.rpc.mockResolvedValue({ data: null, error });
    const r = await handleChangesRead(request(), d);
    expect(r).toMatchObject({ status, body: { error: code } }); expect(r.headers["Cache-Control"]).toBe("no-store");
  });

  it.each([
    ["another account", { account: B }], ["another project", { project: "other" }], ["another epoch", { dataEpoch: "6" }],
    ["another after", { after: "1" }], ["a gap", { changes: [body().changes[1]] }], ["a bigint as a number", { head: 4 }],
    ["a page stopping before head", { head: "9" }], ["an extra key", { extra: 1 }],
  ])("never returns a foreign or corrupted RPC answer (%s)", async (_, edit) => {
    const d = deps(); d.rpc.mockResolvedValue({ data: { ...body(), ...edit }, error: null });
    expect((await handleChangesRead(request(), d)).body).toEqual({ error: "sync_unavailable" });
  });
});
