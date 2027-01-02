import { afterEach, describe, expect, it, vi } from "vitest";
import { universeOwnerContext } from "@/lib/universe/owner-admin";
import { GET } from "./route";
vi.mock("@/lib/universe/owner-admin", () => ({ universeOwnerContext: vi.fn() }));
const context = vi.mocked(universeOwnerContext);
function setup(data: unknown) {
  const rpc = vi.fn().mockResolvedValue({ data, error: null });
  context.mockResolvedValue({ ok: true, actor: "owner", service: { rpc } as unknown as Extract<Awaited<ReturnType<typeof universeOwnerContext>>, {ok:true}>["service"] });
  return rpc;
}
afterEach(() => { vi.resetAllMocks(); });
describe("private admin dashboard", () => {
  it("denies another account before reading private data", async () => {
    const rpc = setup({}); context.mockResolvedValue({ ok: false, status: 403, error: "forbidden" });
    expect((await GET(new Request("https://ayra.test/api/admin/dashboard"))).status).toBe(403); expect(rpc).not.toHaveBeenCalled();
  });
  it("returns actual metrics and only safe runtime flags with no-store headers", async () => {
    const rpc = setup({ accounts: 2, pro: 1 }); const response = await GET(new Request("https://ayra.test/api/admin/dashboard"));
    expect(rpc).toHaveBeenCalledWith("ayra_admin_overview"); expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toMatchObject({ metrics: {accounts: 2, pro: 1}, system: { totalFeatures: expect.any(Number) } });
  });
  it("serves sandbox summary only for the owner and fails closed when unavailable", async () => {
    const data = { orders: { pending: 0 }, transactions: { paidCents: 1290 } };
    const rpc = setup(data);
    const request = new Request("https://ayra.test/api/admin/dashboard?section=finance");
    const response = await GET(request);
    expect(rpc).toHaveBeenCalledWith("ayra_admin_sandbox_finance");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual(data);
    rpc.mockResolvedValueOnce({ data: null, error: {} });
    expect((await GET(request)).status).toBe(503);
    rpc.mockClear();
    context.mockResolvedValue({ ok: false, status: 403, error: "forbidden" });
    expect((await GET(request)).status).toBe(403);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("filters account rows with bounded pagination", async () => {
    const rpc = setup([{ id: "user", email: "test@example.com" }]);
    expect((await GET(new Request("https://ayra.test/api/admin/dashboard?section=accounts&q=test&plan=Pro&offset=50"))).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("ayra_admin_accounts", { p_query: "test", p_plan: "Pro", p_billing_only: false, p_offset: 50, p_limit: 51 });
    expect((await GET(new Request("https://ayra.test/api/admin/dashboard?section=accounts&offset=-1"))).status).toBe(400);
  });
});
