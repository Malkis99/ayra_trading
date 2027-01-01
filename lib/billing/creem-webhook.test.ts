import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyCreemTestEvent } from "./creem-webhook";

const secret = "test-webhook-secret";
const raw = JSON.stringify({ id: "evt_Test", eventType: "subscription.paid", created_at: 1798790400000, object: { mode: "test", id: "sub_Test" } });
const sign = (body: string) => createHmac("sha256", secret).update(body).digest("hex");

describe("Creem signed test events", () => {
  it("authenticates the exact original bytes", () => {
    expect(verifyCreemTestEvent(raw, sign(raw), secret)?.eventType).toBe("subscription.paid");
    expect(verifyCreemTestEvent(raw + " ", sign(raw), secret)).toBeNull();
  });
  it("rejects missing, invalid or wrong-secret signatures", () => {
    expect(verifyCreemTestEvent(raw, null, secret)).toBeNull();
    expect(verifyCreemTestEvent(raw, "invalid", secret)).toBeNull();
    expect(verifyCreemTestEvent(raw, sign(raw), "other-secret")).toBeNull();
  });
  it("rejects signed live or malformed events", () => {
    const live = raw.replace('"mode":"test"', '"mode":"prod"');
    expect(verifyCreemTestEvent(live, sign(live), secret)).toBeNull();
    expect(verifyCreemTestEvent("{}", sign("{}"), secret)).toBeNull();
  });
});
