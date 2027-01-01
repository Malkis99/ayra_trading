import { afterEach, describe, expect, it, vi } from "vitest";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { GET } from "./route";

vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: vi.fn() }));
const server = vi.mocked(createSupabaseServerClient);

function setup(userId: string | null, data: object | null = null, error: object | null = null) {
  const maybeSingle = vi.fn().mockResolvedValue({ data, error });
  const eq = vi.fn().mockReturnValue({ maybeSingle });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });
  server.mockReturnValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user: userId ? { id: userId } : null }, error: null }) }, from } as unknown as ReturnType<typeof createSupabaseServerClient>);
  return { from, eq };
}

afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });

describe("subscription status API", () => {
  it("denies anonymous access without querying subscriptions", async () => {
    const { from } = setup(null);
    expect((await GET()).status).toBe(401);
    expect(from).not.toHaveBeenCalled();
  });
  it("uses only the verified account and returns an uncached default Free status", async () => {
    const { eq } = setup("verified-user");
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(eq).toHaveBeenCalledWith("user_id", "verified-user");
    expect(await response.json()).toMatchObject({ userId: "verified-user", plan: "Free", subscription: null, capabilities: { journal: { allowed: true }, authorQuests: { allowed: false, reason: "upgrade_required" } } });
  });
  it("reports verified paid access", async () => {
    setup("verified-user", { plan: "Elite", status: "active", paid_through: new Date(Date.now() + 86_400_000).toISOString() });
    expect(await (await GET()).json()).toMatchObject({ plan: "Elite", capabilities: { authorQuests: { entitled: true, allowed: false, reason: "not_released" }, eliteCosmetics: { entitled: true, allowed: true } } });
  });
  it("exposes the sandbox panel only to its configured verified user alongside the same capabilities", async () => {
    vi.stubEnv("CREEM_TEST_ENABLED", "1"); vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("CREEM_TEST_API_KEY", "creem_test_fake"); vi.stubEnv("CREEM_TEST_SESSION_SECRET", "a".repeat(32));
    vi.stubEnv("CREEM_TEST_USER_ID", "verified-user"); vi.stubEnv("CREEM_TEST_ORIGIN", "https://preview.example.com");
    vi.stubEnv("CREEM_TEST_PRO_PRODUCT", "prod_TestPro"); vi.stubEnv("CREEM_TEST_ELITE_PRODUCT", "prod_TestElite");
    setup("verified-user");
    expect(await (await GET()).json()).toMatchObject({ plan: "Free", creemTestEnabled: true, capabilities: { eliteCosmetics: { allowed: false } } });
    setup("other-user");
    expect(await (await GET()).json()).not.toHaveProperty("creemTestEnabled");
    vi.stubEnv("VERCEL_ENV", "production"); setup("verified-user");
    expect(await (await GET()).json()).not.toHaveProperty("creemTestEnabled");
  });
  it("reports a storage failure without exposing internal details", async () => {
    setup("verified-user", null, { message: "private database details" });
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: "unavailable" });
  });
});
