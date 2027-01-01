import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { readDeploymentReadiness } from "./readiness";
vi.mock("@supabase/supabase-js", () => ({ createClient: vi.fn() }));
const create = vi.mocked(createClient);
afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });

describe("read-only readiness probes", () => {
  it("returns the dated snapshot when server credentials are not configured", async () => {
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    const value = await readDeploymentReadiness(process.env.SUPABASE_SERVICE_ROLE_KEY);
    expect(value.liveConfigured).toBe(false);
    expect(value.migrations.every(item => item.live === "unchecked")).toBe(true);
    expect(create).not.toHaveBeenCalled();
  });
  it("distinguishes accessible, unavailable and unverified objects without returning rows", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co"); vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon"); vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "secret");
    const from = vi.fn((table: string) => ({ select: vi.fn().mockReturnValue({ limit: vi.fn().mockReturnValue({ abortSignal: vi.fn().mockResolvedValue(table === "billing_entitlements" ? { data: [{ secret: "never-serialize" }], error: null } : table === "universe_content_revisions" ? { error: { code: "PGRST205" } } : { error: { code: "42501" } }) }) }) }));
    const rpc = vi.fn().mockReturnValue({ abortSignal: vi.fn().mockResolvedValue({ error: { code: "PGRST202" } }) });
    create.mockReturnValue({ from, rpc } as unknown as ReturnType<typeof createClient>);
    const value = await readDeploymentReadiness(process.env.SUPABASE_SERVICE_ROLE_KEY);
    expect(value.migrations.find(item => item.id === "0036")?.live).toBe("present");
    expect(value.migrations.find(item => item.id === "0037")?.live).toBe("unavailable");
    expect(value.migrations.find(item => item.id === "0038")?.live).toBe("unchecked");
    expect(value.migrations.find(item => item.id === "0039")?.live).toBe("unavailable");
    expect(JSON.stringify(value)).not.toContain("never-serialize");
    expect(JSON.stringify(value)).not.toContain('"probe"');
  });
});
