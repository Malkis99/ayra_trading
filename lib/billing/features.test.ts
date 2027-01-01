import { describe, expect, it } from "vitest";
import { billingCapabilities, billingFeatures, featureAccess } from "./features";
import type { Plan } from "./entitlement";

describe("billing feature catalog", () => {
  it.each(["Free", "Pro", "Elite"] as const)("preserves released Free features for %s", plan => {
    expect(featureAccess(plan, "journal")).toEqual({ entitled: true, allowed: true, reason: "available" });
    expect(featureAccess(plan, "dailyQuests").allowed).toBe(true);
  });
  it("inherits Pro features in Elite without releasing unfinished content", () => {
    expect(featureAccess("Free", "authorQuests")).toMatchObject({ entitled: false, allowed: false, reason: "upgrade_required" });
    expect(featureAccess("Pro", "authorQuests")).toMatchObject({ entitled: true, allowed: false, reason: "not_released" });
    expect(featureAccess("Elite", "authorQuests")).toEqual(featureAccess("Pro", "authorQuests"));
    expect(featureAccess("Pro", "legendaryQuests").entitled).toBe(false);
    expect(featureAccess("Elite", "legendaryQuests").entitled).toBe(true);
  });
  it.each(["unknown", "constructor", "__proto__", "toString"])("denies unregistered feature %s", feature => {
    expect(featureAccess("Elite", feature)).toEqual({ entitled: false, allowed: false, reason: "unknown_feature" });
  });
  it.each(["Free", "Pro", "Elite"] as Plan[])("returns a complete consistent access snapshot for %s", plan => {
    const result = billingCapabilities(plan);
    expect(Object.keys(result)).toEqual(Object.keys(billingFeatures));
    for (const feature of Object.keys(billingFeatures)) expect(result[feature as keyof typeof result]).toEqual(featureAccess(plan, feature));
  });
});
