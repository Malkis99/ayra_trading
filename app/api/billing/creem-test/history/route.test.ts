import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";
import { authorizedTestConfig } from "@/lib/billing/test-session";
import { readTestHistory, testLedger } from "@/lib/billing/creem-test-ledger";

vi.mock("@/lib/billing/test-session", () => ({ authorizedTestConfig: vi.fn() }));
vi.mock("@/lib/billing/creem-test-ledger", () => ({ testLedger: vi.fn(), readTestHistory: vi.fn() }));
const config = { userId: "owner", key: "creem_test_fixture", secret: "fixture", origin: "http://localhost", products: { Pro: "prod_Pro", Elite: "prod_Elite" } };
afterEach(() => { vi.resetAllMocks(); });
describe("sandbox history route", () => {
  it("refuses unauthorized access before reading the ledger", async () => {
    vi.mocked(authorizedTestConfig).mockResolvedValue(null);
    expect((await GET()).status).toBe(404);
    expect(testLedger).not.toHaveBeenCalled();
  });
  it("distinguishes a disabled ledger from an empty history", async () => {
    vi.mocked(authorizedTestConfig).mockResolvedValue(config);
    vi.mocked(testLedger).mockReturnValue(null);
    const response = await GET();
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({ userId: "owner", available: false, items: [], hasMore: false });
  });
  it("returns only the authenticated owner's normalized history", async () => {
    vi.mocked(authorizedTestConfig).mockResolvedValue(config);
    const db = {} as NonNullable<ReturnType<typeof testLedger>>;
    vi.mocked(testLedger).mockReturnValue(db);
    vi.mocked(readTestHistory).mockResolvedValue({ userId: "owner", available: true, items: [], hasMore: false });
    expect((await GET()).status).toBe(200);
    expect(readTestHistory).toHaveBeenCalledWith(db, config);
  });
  it("reports a temporary error instead of an empty ledger", async () => {
    vi.mocked(authorizedTestConfig).mockResolvedValue(config);
    vi.mocked(testLedger).mockImplementation(() => { throw Error("Unavailable"); });
    expect((await GET()).status).toBe(503);
  });
});
