import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { universeOwnerContext, ownerRequestOrigin } from "./owner-admin";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: vi.fn() }));
const session = vi.mocked(createSupabaseServerClient), service = vi.mocked(createClient);
function configure() {
  vi.stubEnv("AYRA_ADMIN_TEST_OWNER_EMAIL", "catalog-owner@example.com"); vi.stubEnv("AYRA_UNIVERSE_ADMIN_ENABLED", "1"); vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co"); vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-test"); vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-test"); vi.stubEnv("AYRA_UNIVERSE_ADMIN_ORIGIN", "https://ayra.test");
}
function user(value: object | null) { session.mockReturnValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user: value }, error: null }) } } as unknown as ReturnType<typeof createSupabaseServerClient>); }
afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });
describe("owner authorization", () => {
  it("fails closed when disabled, anonymous or user supplies a fake owner role", async () => {
    vi.stubEnv("AYRA_UNIVERSE_ADMIN_ENABLED", "0"); expect(await universeOwnerContext("service-test")).toMatchObject({ ok: false, status: 503 });
    configure(); user(null); expect(await universeOwnerContext("service-test")).toMatchObject({ ok: false, status: 401 });
    user({ id: "member", user_metadata: { ayra_role: "owner" }, app_metadata: {} }); expect(await universeOwnerContext("service-test")).toMatchObject({ ok: false, status: 403 });
    expect(service).not.toHaveBeenCalled();
  });
  it("uses only verified owner identity and a server-only service client", async () => {
    configure(); user({ id: "verified-owner", email: "catalog-owner@example.com", email_confirmed_at: "2027-01-01T00:00:00Z", app_metadata: { ayra_role: "owner" } });
    expect(await universeOwnerContext("service-test")).toMatchObject({ ok: true, actor: "verified-owner" });
    expect(service).toHaveBeenCalledWith("https://example.supabase.co", "service-test", expect.any(Object));
  });
  it("requires an explicitly configured same origin for mutations", () => {
    configure(); const req = (origin?: string) => new Request("https://ayra.test/api/admin/universe", { headers: origin ? { origin } : {} });
    expect(ownerRequestOrigin(req("https://ayra.test"))).toBe(true);
    expect(ownerRequestOrigin(req("https://other.test"))).toBe(false);
    expect(ownerRequestOrigin(req())).toBe(false);
    vi.stubEnv("AYRA_UNIVERSE_ADMIN_ORIGIN", "http://remote.test"); expect(ownerRequestOrigin(req("http://remote.test"))).toBe(false);
  });
});
