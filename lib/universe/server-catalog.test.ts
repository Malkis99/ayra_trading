import { afterEach, describe, expect, it, vi } from "vitest";
import { readMembershipStyle, readMembershipStyles } from "./server-catalog";
import { createSupabaseServerClient } from "@/lib/supabase/server";
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient: vi.fn() }));
const client = vi.mocked(createSupabaseServerClient);
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });
function setup(data: object[] | null, error: object | null = null) {
  const limit = vi.fn().mockResolvedValue({ data, error });
  const order = vi.fn().mockReturnValue({ limit });
  const eq = vi.fn(); eq.mockReturnValue({ eq, order });
  const from = vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({ eq }) });
  client.mockReturnValue({ from } as unknown as ReturnType<typeof createSupabaseServerClient>);
  return { from, eq };
}
const row = { content_id: "skin.new_edition", revision: 2, kind: "skin", feature: "eliteCosmetics", names: { ru: "Новый образ", en: "New style" }, definition: { type: "palette", top: "#abcdef", bottom: "#112233", shoes: "#445566", accent: "#abcdef" } };

describe("published membership catalog", () => {
  it("uses the bundled catalog before database rollout", async () => {
    vi.stubEnv("AYRA_UNIVERSE_CATALOG_DB", "0");
    expect(await readMembershipStyles()).toHaveLength(2);
    expect(client).not.toHaveBeenCalled();
  });
  it("reads new styles dynamically, including stable ID and revision", async () => {
    vi.stubEnv("AYRA_UNIVERSE_CATALOG_DB", "1");
    const { from, eq } = setup([row]);
    expect(await readMembershipStyles()).toEqual([{ id: row.content_id, revision: 2, feature: row.feature, names: row.names, palette: row.definition }]);
    expect(from).toHaveBeenCalledWith("universe_content_revisions");
    expect(eq).toHaveBeenCalledWith("kind", "skin");
  });
  it("paginates new styles past the first page and looks up an exact revision", async () => {
    vi.stubEnv("AYRA_UNIVERSE_CATALOG_DB", "1");
    const firstPage = Array.from({ length: 100 }, (_, index) => ({ ...row, content_id: `skin.style_${String(index).padStart(3, "0")}` }));
    const gt = vi.fn().mockResolvedValue({ data: [{ ...row, content_id: "skin.style_100" }], error: null });
    const first = { gt, then: (resolve: (value: object) => void) => Promise.resolve({ data: firstPage, error: null }).then(resolve) };
    const limit = vi.fn().mockReturnValue(first);
    const order = vi.fn().mockReturnValue({ limit });
    const maybeSingle = vi.fn().mockResolvedValue({ data: row, error: null });
    const eq = vi.fn(); eq.mockReturnValue({ eq, order, maybeSingle });
    client.mockReturnValue({ from: vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({ eq }) }) } as unknown as ReturnType<typeof createSupabaseServerClient>);
    expect(await readMembershipStyles()).toHaveLength(101);
    expect(gt).toHaveBeenCalledWith("content_id", "skin.style_099");
    expect((await readMembershipStyle(row.content_id, 2))?.revision).toBe(2);
    expect(eq).toHaveBeenCalledWith("content_id", row.content_id);
    expect(eq).toHaveBeenCalledWith("revision", 2);
    maybeSingle.mockResolvedValue({ data: null, error: null });
    expect(await readMembershipStyle(row.content_id, 1)).toBeNull();
  });
  it("does not resurrect retired entries or mask a database failure", async () => {
    vi.stubEnv("AYRA_UNIVERSE_CATALOG_DB", "1");
    setup([]); expect(await readMembershipStyles()).toEqual([]);
    setup(null, { message: "private" }); await expect(readMembershipStyles()).rejects.toThrow("Catalog unavailable");
    setup([{ ...row, feature: "journal" }]); await expect(readMembershipStyles()).rejects.toThrow("invalid feature");
  });
});
