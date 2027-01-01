import { describe, expect, it } from "vitest";
import { effectivePlan, type Subscription } from "./entitlement";

const now = Date.parse("2027-01-01T00:00:00Z");
const base: Subscription = { plan: "Pro", status: "active", paid_through: "2027-02-01T00:00:00Z" };

describe("confirmed subscription access", () => {
  it("defaults to Free without a paid record", () => expect(effectivePlan(null, now)).toBe("Free"));
  it.each(["Pro", "Elite"] as const)("supports %s during a paid period", plan => {
    expect(effectivePlan({ ...base, plan }, now)).toBe(plan);
  });
  it.each(["ending", "past_due"] as const)("honors the already paid period in %s state", status => {
    expect(effectivePlan({ ...base, status }, now)).toBe("Pro");
    expect(effectivePlan({ ...base, status }, Date.parse(base.paid_through))).toBe("Free");
  });
  it("never grants access for an expired, invalid or revoked record", () => {
    expect(effectivePlan({ ...base, status: "revoked" }, now)).toBe("Free");
    expect(effectivePlan({ ...base, paid_through: "not-a-date" }, now)).toBe("Free");
    expect(effectivePlan(base, Date.parse(base.paid_through))).toBe("Free");
  });
});
