import { afterEach, describe, expect, it, vi } from "vitest";
import { authorizeBillingFeature } from "@/lib/billing/server-access";
import { GET } from "./route";

vi.mock("@/lib/billing/server-access", () => ({ authorizeBillingFeature: vi.fn() }));
const authorize = vi.mocked(authorizeBillingFeature);
const request = (style: string) => new Request(`https://ayra.test/api/billing/universe/appearance?style=${encodeURIComponent(style)}`);
afterEach(() => { vi.resetAllMocks(); });

describe("membership appearance API", () => {
  it.each(["", "constructor", "other"])("rejects unregistered style %s", async style => {
    expect((await GET(request(style))).status).toBe(400);
    expect(authorize).not.toHaveBeenCalled();
  });
  it("uses the server-owned feature and verified account", async () => {
    authorize.mockResolvedValue({ ok: true, account: { userId: "verified", plan: "Elite", subscription: null } });
    const response = await GET(request("elite"));
    expect(authorize).toHaveBeenCalledWith("eliteCosmetics");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ userId: "verified", style: "elite" });
  });
  it("preserves access denials", async () => {
    authorize.mockResolvedValue({ ok: false, status: 403, error: "upgrade_required" });
    const response = await GET(request("pro"));
    expect(authorize).toHaveBeenCalledWith("proCosmetics");
    expect(response.status).toBe(403);
  });
});
