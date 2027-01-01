import { afterEach, describe, expect, it, vi } from "vitest";
import { universeOwnerContext, ownerRequestOrigin } from "@/lib/universe/owner-admin";
import seed from "@/content/universe/catalog.json";
import { GET, POST } from "./route";
vi.mock("@/lib/universe/owner-admin", () => ({ universeOwnerContext: vi.fn(), ownerRequestOrigin: vi.fn() }));
const context = vi.mocked(universeOwnerContext), origin = vi.mocked(ownerRequestOrigin);
const entry = seed.entries[0];
function setup() {
  const rpc = vi.fn().mockResolvedValue({ data: 1, error: null });
  const from = vi.fn(); const eq = vi.fn(); eq.mockReturnValue({ eq, maybeSingle: vi.fn().mockResolvedValue({ data: { content_id: entry.id, revision: entry.revision, kind: entry.kind, feature: entry.feature, names: entry.names, definition: entry.definition }, error: null }) });
  from.mockReturnValue({ select: vi.fn().mockReturnValue({ eq }) });
  context.mockResolvedValue({ ok: true, actor: "verified-owner", service: { rpc, from } as unknown as Extract<Awaited<ReturnType<typeof universeOwnerContext>>, { ok: true }>["service"] });
  origin.mockReturnValue(true); return { rpc, from };
}
const request = (body: object) => new Request("https://ayra.test/api/admin/universe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
afterEach(() => { vi.resetAllMocks(); });
describe("admin catalog API", () => {
  it("rejects cross-origin and unauthorized access before database calls", async () => {
    const { rpc } = setup(); origin.mockReturnValue(false);
    expect((await POST(request({ action: "import", manifest: seed }))).status).toBe(403); expect(context).not.toHaveBeenCalled();
    origin.mockReturnValue(true); context.mockResolvedValue({ ok: false, status: 403, error: "forbidden" });
    expect((await GET(new Request("https://ayra.test/api/admin/universe"))).status).toBe(403); expect(rpc).not.toHaveBeenCalled();
  });
  it("validates and imports drafts without publishing, ignoring client-supplied actor", async () => {
    const { rpc } = setup();
    expect((await POST(request({ action: "import", manifest: { schemaVersion: 1, entries: [] } }))).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
    expect((await POST(request({ action: "import", manifest: seed, actor: "fake" }))).status).toBe(200);
    expect(rpc).toHaveBeenCalledWith("universe_owner_import", { p_actor: "verified-owner", p_entries: seed.entries });
  });
  it("publishes only exact verified revisions and returns conflicts instead of overwriting", async () => {
    const { rpc, from } = setup(); rpc.mockResolvedValue({ data: null, error: { message: "publication_conflict" } });
    const response = await POST(request({ action: "publish", id: entry.id, revision: 1, expectedRevision: null, expectedActive: null }));
    expect(response.status).toBe(409); expect(await response.json()).toEqual({ error: "publication_conflict" });
    expect(from).toHaveBeenCalledWith("universe_content_revisions");
    expect(rpc).toHaveBeenCalledWith("universe_owner_publication", { p_actor: "verified-owner", p_action: "publish", p_id: entry.id, p_revision: 1, p_expected_revision: null, p_expected_active: null });
  });
  it("returns uncached owner catalog with pagination", async () => {
    const { rpc } = setup(); rpc.mockResolvedValue({ data: [{ content_id: entry.id, revision: entry.revision, kind: entry.kind, feature: entry.feature, names: entry.names, definition: entry.definition, current_revision: null, current_active: null }], error: null });
    const response = await GET(new Request("https://ayra.test/api/admin/universe"));
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ rows: [{ entry, currentRevision: null, currentActive: null }], hasMore: false });
  });
});
