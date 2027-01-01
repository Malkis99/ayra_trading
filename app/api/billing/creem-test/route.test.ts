import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./route";
import { createSupabaseServerClient } from "@/lib/supabase/server";

vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: () => ({ get: () => undefined }) }));

function enable(userId: string) {
  const env = {
    CREEM_TEST_ENABLED: "1", CREEM_TEST_API_KEY: "creem_test_fixture", CREEM_TEST_SESSION_SECRET: "test-secret-at-least-thirty-two-characters",
    CREEM_TEST_ORIGIN: "http://127.0.0.1:3146", CREEM_TEST_USER_ID: "user-a", CREEM_TEST_PRO_PRODUCT: "prod_Pro", CREEM_TEST_ELITE_PRODUCT: "prod_Elite", VERCEL_ENV: "preview",
  };
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  vi.mocked(createSupabaseServerClient).mockReturnValue({ auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: userId } }, error: null }) } } as unknown as ReturnType<typeof createSupabaseServerClient>);
}

const request = (body: object, origin = "http://127.0.0.1:3146") => new Request(`${origin}/api/billing/creem-test`, { method: "POST", headers: { origin, "Content-Type": "application/json" }, body: JSON.stringify(body) });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.resetAllMocks(); });

describe("test-only Creem API", () => {
  it("hides and disables the sandbox for all other users", async () => {
    enable("user-b");
    expect(await (await GET()).json()).toEqual({ enabled: false });
    expect((await POST(request({ plan: "Pro", action: "checkout" }))).status).toBe(404);
  });
  it("rejects production even when the test flag is set", async () => {
    enable("user-a"); vi.stubEnv("VERCEL_ENV", "production");
    expect((await POST(request({ plan: "Pro", action: "checkout" }))).status).toBe(404);
  });
  it("blocks cross-origin requests and invalid products before calling Creem", async () => {
    enable("user-a"); const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    expect((await POST(request({ plan: "Pro", action: "checkout" }, "https://other.example"))).status).toBe(403);
    expect((await POST(request({ plan: "Free", action: "checkout" }))).status).toBe(400);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("does not trust a checkout ID supplied by the browser", async () => {
    enable("user-a"); const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    const response = await POST(request({ plan: "Pro", action: "status", checkoutId: "ch_AnotherUser" }));
    expect(await response.json()).toEqual({ status: "not_started" });
    expect(fetcher).not.toHaveBeenCalled();
  });
});
