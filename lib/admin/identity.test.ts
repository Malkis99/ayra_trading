import { afterEach, describe, expect, it, vi } from "vitest";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isApprovedAdmin, readAdminIdentity } from "./identity";
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: vi.fn() }));
const session = vi.mocked(createSupabaseServerClient);
const synthetic = { id: "owner", email: "catalog-owner@example.com", email_confirmed_at: "2027-01-01T00:00:00Z", app_metadata: { ayra_role: "owner" } };
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });
function mockUser(user: object | null) { session.mockReturnValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user }, error: null }) } } as unknown as ReturnType<typeof createSupabaseServerClient>); }

describe("single verified administrator", () => {
  it("requires both the configured identity and server role, and denies other owners", async () => {
    vi.stubEnv("AYRA_ADMIN_TEST_OWNER_EMAIL", synthetic.email);
    expect(isApprovedAdmin(synthetic)).toBe(true);
    expect(isApprovedAdmin({ ...synthetic, email: "other@example.com" })).toBe(false);
    expect(isApprovedAdmin({ ...synthetic, email_confirmed_at: null })).toBe(false);
    expect(isApprovedAdmin({ ...synthetic, app_metadata: {} })).toBe(false);
    mockUser({ ...synthetic, email: "other@example.com" });
    expect(await readAdminIdentity()).toEqual({ ok: false, status: 403, error: "forbidden" });
    mockUser(synthetic); expect(await readAdminIdentity()).toEqual({ ok: true, userId: "owner" });
  });
  it("never honors a test identity on production or an external non-test server", () => {
    vi.stubEnv("AYRA_ADMIN_TEST_OWNER_EMAIL", synthetic.email); vi.stubEnv("VERCEL_ENV", "production");
    expect(isApprovedAdmin(synthetic)).toBe(false);
    vi.stubEnv("VERCEL_ENV", "preview"); vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("AYRA_E2E_ISOLATED_BUILD", "1"); vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://real.supabase.co");
    expect(isApprovedAdmin(synthetic)).toBe(false);
  });
});
