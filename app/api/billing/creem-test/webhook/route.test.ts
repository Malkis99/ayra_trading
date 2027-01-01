import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const handleTestEvent = vi.hoisted(() => vi.fn());
vi.mock("@/lib/billing/creem-test-ledger", () => ({ testLedger: () => ({}), handleTestEvent }));
vi.mock("@/lib/billing/creem-test", () => ({ testConfig: () => ({ userId: "owner" }) }));

const secret = "sandbox-secret-with-at-least-32-characters";
const raw = JSON.stringify({ id: "evt_Test", eventType: "subscription.paid", created_at: 1798790400000, object: { id: "sub_Test", mode: "test" } });
function request(body = raw, signature = createHmac("sha256", secret).update(body).digest("hex")) {
  return new Request("http://localhost/api/billing/creem-test/webhook", { method: "POST", body, headers: { "creem-signature": signature } });
}
beforeEach(() => {
  vi.stubEnv("CREEM_TEST_LEDGER_ENABLED", "1");
  vi.stubEnv("CREEM_TEST_WEBHOOK_SECRET", secret);
  handleTestEvent.mockReset();
  handleTestEvent.mockResolvedValue(undefined);
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("sandbox webhook delivery", () => {
  it("accepts only a signed test event and calls reconciliation", async () => {
    expect((await POST(request())).status).toBe(200);
    expect(handleTestEvent).toHaveBeenCalledTimes(1);
    expect(handleTestEvent.mock.calls[0][3]).toBe(raw);
  });
  it("rejects a tampered or live event before ledger access", async () => {
    expect((await POST(request(raw, "0".repeat(64)))).status).toBe(401);
    expect((await POST(request(raw.replace('"test"', '"prod"')))).status).toBe(401);
    expect(handleTestEvent).not.toHaveBeenCalled();
  });
  it("returns a retryable status if the ledger or provider fails", async () => {
    handleTestEvent.mockRejectedValue(new Error("Binding not ready"));
    expect((await POST(request())).status).toBe(503);
  });
  it("leaves the endpoint disabled by default", async () => {
    vi.stubEnv("CREEM_TEST_LEDGER_ENABLED", "0");
    expect((await POST(request())).status).toBe(404);
    expect(handleTestEvent).not.toHaveBeenCalled();
  });
});
