import { afterEach, describe, expect, it, vi } from "vitest";
import { readAdminIdentity } from "@/lib/admin/identity";
import { readDeploymentReadiness } from "@/lib/admin/readiness";
import { GET as readiness } from "./route";
import { GET as plan } from "../project-plan/route";
vi.mock("@/lib/admin/identity", () => ({ readAdminIdentity: vi.fn() }));
vi.mock("@/lib/admin/readiness", () => ({ readDeploymentReadiness: vi.fn() }));
const identity = vi.mocked(readAdminIdentity);
const read = vi.mocked(readDeploymentReadiness);
afterEach(() => { vi.resetAllMocks(); });
describe("private deployment and planning API", () => {
  it("denies non-owners before reading configuration or plan", async () => {
    identity.mockResolvedValue({ ok: false, status: 403, error: "forbidden" });
    expect((await readiness()).status).toBe(403); expect((await plan()).status).toBe(403); expect(read).not.toHaveBeenCalled();
  });
  it("allows the verified owner to read both even before admin activation", async () => {
    identity.mockResolvedValue({ ok: true, userId: "owner" });
    read.mockResolvedValue({ snapshotDate: "2027-01-01", checkedAt: "2027-01-01T00:00:00Z", environment: "local", liveConfigured: false, migrations: [], systems: [] });
    const response = await readiness(); expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    const project = await plan(); expect(project.headers.get("Cache-Control")).toBe("private, no-store");
    expect((await project.json()).corporate.remaining).toHaveLength(41);
  });
});
