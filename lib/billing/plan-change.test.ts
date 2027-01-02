import { describe, expect, it } from "vitest";
import { quotePlanChange } from "./plan-change";
const start = "2027-01-01T00:00:00Z", end = "2027-01-31T00:00:00Z";
const time = (date: string) => Date.parse(date);
describe("sandbox plan-change policy", () => {
  it("credits the unused Pro period and starts a new Elite cycle", () => {
    expect(quotePlanChange("Pro","Elite",start,end,time("2027-01-16T00:00:00Z"))).toMatchObject({ kind:"upgrade", credit:645, estimatedDue:1845, newMonthlyPrice:2490, currency:"USD" });
  });
  it("never charges today for downgrades or cancellations", () => {
    expect(quotePlanChange("Elite","Pro",start,end,time(start))).toMatchObject({ kind:"downgrade", effectiveAt:"2027-01-31T00:00:00.000Z", estimatedDue:0, newMonthlyPrice:1290 });
    expect(quotePlanChange("Elite","Free",start,end,time(start))).toMatchObject({ kind:"cancel", estimatedDue:0, newMonthlyPrice:0 });
  });
  it("rejects invalid, expired or unchanged periods", () => {
    expect(() => quotePlanChange("Pro","Pro",start,end,time(start))).toThrow();
    expect(() => quotePlanChange("Pro","Elite",start,end,time(end))).toThrow();
    expect(() => quotePlanChange("Pro","Elite",end,start,time(start))).toThrow();
  });
});
