import { describe, expect, it, vi } from "vitest";
import { handleControlRead, syncProjectForBackend } from "./control-api";
import { A, B } from "./fixtures.test-helper";
const project = "test-project";
const body = () => ({ account: A, project, dataEpoch: "0", controlRevision: "0", protocolVersion: 1, schemaVersion: 2, lifecycle: "active" });
const deps = () => ({ project, getUser: vi.fn(async () => ({ id: A })), rpc: vi.fn(async () => ({ data: body() as unknown, error: null as unknown })) });
const request = (query = "protocol=1&schema=2") => new Request(`http://localhost/api/sync/control?${query}`);
describe("SYNC-02 read-only API", () => {
  it("reads only verified session UID with an RPC that takes no caller UID", async () => {
    const d = deps(); const r = await handleControlRead(request(), d);
    expect(r.status).toBe(200); expect(r.body).toEqual(body());
    expect(d.rpc).toHaveBeenCalledTimes(1); expect(d.rpc).toHaveBeenCalledWith({ p_project: project, p_protocol: 1, p_schema: 2 });
    expect(r.headers["Cache-Control"]).toBe("no-store");
  });
  it.each(["", "protocol=1", "protocol=1&schema=2&user_id=foreign", "protocol=1&schema=2&protocol=1"])("rejects missing/extra/duplicate query %s", async (query) => {
    const d=deps(); expect((await handleControlRead(request(query),d)).status).toBe(400); expect(d.rpc).not.toHaveBeenCalled();
  });
  it.each(["protocol=2&schema=2", "protocol=1&schema=1", "protocol=1&schema=3", "protocol=01&schema=2"])("rejects incompatible clients %s", async (query) => {
    const d=deps(); expect((await handleControlRead(request(query),d)).status).toBe(426); expect(d.getUser).not.toHaveBeenCalled();
  });
  it("fails closed on Guest, unconfigured server and Auth failure", async () => {
    const d=deps(); expect((await handleControlRead(request(),{...d,getUser:async()=>null})).status).toBe(401);
    expect((await handleControlRead(request(),{...d,project:null})).status).toBe(503);
    expect((await handleControlRead(request(),{...d,getUser:async()=>{throw Error("private detail");}})).body).toEqual({error:"sync_unavailable"});
    expect(d.rpc).not.toHaveBeenCalled();
  });
  it.each([{ account:B }, { project:"wrong" }, { dataEpoch:0 }, { lifecycle:"unknown" }, { schemaVersion:3 }])("never returns foreign or malformed source %j", async (edit) => {
    const d=deps(); d.rpc.mockResolvedValue({data:{...body(),...edit} as ReturnType<typeof body>,error:null});
    expect((await handleControlRead(request(),d)).status).toBe(503);
  });
  it("reports a missing control record as not provisioned (404), distinct from an outage", async () => {
    const d = deps(); d.rpc.mockResolvedValue({ data: null, error: { code: "55000", message: "sync_control_missing", details: null, hint: null } });
    const r = await handleControlRead(request(), d);
    expect(r).toMatchObject({ status: 404, body: { error: "control_not_provisioned" } });
    expect(r.headers["Cache-Control"]).toBe("no-store");
  });
  it.each([
    { code: "55000", message: "sync_environment_unconfigured" }, // server not bound: an outage, not "no record"
    { code: "PGRST202", message: "Could not find the function public.sync_account_control" }, // migration absent
    { code: "42501", message: "sync_control_missing" }, { code: "55000", message: "sync_control_missing: detail" },
    { code: "55000" }, "sync_control_missing",
  ])("keeps every other RPC failure as sync_unavailable %j", async (error) => {
    const d = deps(); d.rpc.mockResolvedValue({ data: null, error });
    expect(await handleControlRead(request(), d)).toMatchObject({ status: 503, body: { error: "sync_unavailable" } });
  });
  it("never answers not-provisioned without a verified session or a compatible client", async () => {
    const d = deps(); d.rpc.mockResolvedValue({ data: null, error: { code: "55000", message: "sync_control_missing" } });
    expect((await handleControlRead(request(), { ...d, getUser: async () => null })).status).toBe(401);
    expect((await handleControlRead(request("protocol=1&schema=1"), d)).status).toBe(426);
  });
  it("does not expose SQL/schema or transport errors", async () => {
    const d=deps();d.rpc.mockResolvedValue({data:body(),error:{message:"private SQL",code:"42883"}});
    expect((await handleControlRead(request(),d)).body).toEqual({error:"sync_unavailable"});
  });
  it("preserves server bigint revision through the API without Number conversion", async () => {
    const d = deps(); d.rpc.mockResolvedValue({ data: { ...body(), controlRevision: "9007199254740993" }, error: null });
    expect((await handleControlRead(request(), d)).body).toEqual({ ...body(), controlRevision: "9007199254740993" });
  });
  it("binds the backend origin, distinct for two environments and local ports", () => {
    expect(syncProjectForBackend("https://example.supabase.co/")).toBe(syncProjectForBackend("https://example.supabase.co"));
    expect(syncProjectForBackend("https://other.supabase.co")).not.toBe(syncProjectForBackend("https://example.supabase.co"));
    expect(syncProjectForBackend("http://127.0.0.1:54321")).not.toBe(syncProjectForBackend("http://127.0.0.1:54322"));
    for(const url of ["", "http://remote.test", "https://user:pass@example.com", "https://example.com/path", "https://example.com?secret=x"]) expect(syncProjectForBackend(url)).toBeNull();
  });
});
