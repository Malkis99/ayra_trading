import { afterEach, describe, expect, it, vi } from "vitest";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { authorizeBillingFeature, readBillingAccount } from "./server-access";

vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: vi.fn() }));
const server = vi.mocked(createSupabaseServerClient);
function mockAccount(userId: string | null, data: object | null = null, error: object | null = null) {
  const eq = vi.fn().mockReturnValue({ maybeSingle: vi.fn().mockResolvedValue({ data, error }) });
  const from = vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({ eq }) });
  server.mockReturnValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user: userId ? { id: userId } : null }, error: null }) }, from } as unknown as ReturnType<typeof createSupabaseServerClient>);
  return { eq, from };
}
afterEach(() => { vi.resetAllMocks(); });

describe("server billing authorization", () => {
  it("authorizes only the verified user", async () => {
    const { eq } = mockAccount("verified");
    expect(await authorizeBillingFeature("journal")).toMatchObject({ ok: true, account: { userId: "verified", plan: "Free" } });
    expect(eq).toHaveBeenCalledWith("user_id", "verified");
  });
  it("fails closed for missing authentication and database errors", async () => {
    const { from } = mockAccount(null);
    expect(await authorizeBillingFeature("journal")).toMatchObject({ ok: false, status: 401 });
    expect(from).not.toHaveBeenCalled();
    mockAccount("verified", null, { message: "private" });
    expect(await authorizeBillingFeature("journal")).toEqual({ ok: false, status: 503, error: "unavailable" });
  });
  it("authorizes released cosmetics only for the confirmed tier", async () => {
    const paidThrough = new Date(Date.now() + 86400000).toISOString();
    mockAccount("verified", { plan: "Pro", status: "active", paid_through: paidThrough });
    expect(await authorizeBillingFeature("proCosmetics")).toMatchObject({ ok: true, account: { plan: "Pro" } });
    expect(await authorizeBillingFeature("eliteCosmetics")).toMatchObject({ ok: false, status: 403 });
    mockAccount("verified", { plan: "Elite", status: "active", paid_through: paidThrough });
    expect(await authorizeBillingFeature("eliteCosmetics")).toMatchObject({ ok: true, account: { plan: "Elite" } });
    mockAccount("verified", { plan: "Elite", status: "revoked", paid_through: paidThrough });
    expect(await authorizeBillingFeature("eliteCosmetics")).toMatchObject({ ok: false, status: 403 });
  });
  it("honors expiry and revocation and does not release planned capabilities", async () => {
    const paidThrough = new Date(Date.now() + 86400000).toISOString();
    mockAccount("verified", { plan: "Elite", status: "active", paid_through: paidThrough });
    expect(await authorizeBillingFeature("legendaryQuests")).toMatchObject({ ok: false, status: 403, error: "not_released" });
    mockAccount("verified", { plan: "Elite", status: "revoked", paid_through: paidThrough });
    expect(await authorizeBillingFeature("legendaryQuests")).toMatchObject({ ok: false, status: 403, error: "upgrade_required" });
    mockAccount("verified", { plan: "Elite", status: "active", paid_through: new Date(Date.now() - 1000).toISOString() });
    expect(await readBillingAccount()).toMatchObject({ ok: true, account: { plan: "Free" } });
  });
});
