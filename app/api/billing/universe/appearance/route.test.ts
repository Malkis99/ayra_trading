import { afterEach, describe, expect, it, vi } from "vitest";
import { authorizeBillingFeature } from "@/lib/billing/server-access";
import { bundledMembershipStyles } from "@/lib/billing/universe-appearance";
import { readMembershipStyle } from "@/lib/universe/server-catalog";
import { GET } from "./route";

vi.mock("@/lib/billing/server-access", () => ({ authorizeBillingFeature: vi.fn() }));
vi.mock("@/lib/universe/server-catalog", () => ({ readMembershipStyle: vi.fn() }));
const authorize = vi.mocked(authorizeBillingFeature);
const read = vi.mocked(readMembershipStyle);
const [pro, elite] = bundledMembershipStyles;
const request = (style: string, revision = 1) => new Request(`https://ayra.test/api/billing/universe/appearance?style=${encodeURIComponent(style)}&revision=${revision}`);
afterEach(() => { vi.resetAllMocks(); });

describe("membership appearance API", () => {
  it.each(["", "constructor", "other"])("rejects unregistered style %s", async style => {
    read.mockImplementation(async (id, revision) => bundledMembershipStyles.find(item => item.id === id && item.revision === revision) ?? null);
    expect((await GET(request(style))).status).toBe(400);
    expect(authorize).not.toHaveBeenCalled();
  });
  it("uses the published revision, server-owned feature and verified account", async () => {
    read.mockImplementation(async (id, revision) => bundledMembershipStyles.find(item => item.id === id && item.revision === revision) ?? null);
    authorize.mockResolvedValue({ ok: true, account: { userId: "verified", plan: "Elite", subscription: null } });
    const response = await GET(request(elite.id));
    expect(authorize).toHaveBeenCalledWith("eliteCosmetics");
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ userId: "verified", style: elite });
    expect((await GET(request(elite.id, 2))).status).toBe(400);
  });
  it("preserves access denials and fails closed if the catalog is unavailable", async () => {
    read.mockImplementation(async (id, revision) => bundledMembershipStyles.find(item => item.id === id && item.revision === revision) ?? null);
    authorize.mockResolvedValue({ ok: false, status: 403, error: "upgrade_required" });
    expect((await GET(request(pro.id))).status).toBe(403);
    expect(authorize).toHaveBeenCalledWith("proCosmetics");
    read.mockRejectedValue(new Error("storage failure"));
    expect((await GET(request(pro.id))).status).toBe(503);
  });
});
