import { describe, expect, it } from "vitest";
import { bundledMembershipStyles, canWearMembershipStyle } from "./universe-appearance";

describe("membership appearances", () => {
  it("preserves tier inheritance and denies Free", () => {
    const [pro, elite] = bundledMembershipStyles;
    expect(canWearMembershipStyle("Free", pro)).toBe(false);
    expect(canWearMembershipStyle("Free", elite)).toBe(false);
    expect(canWearMembershipStyle("Pro", pro)).toBe(true);
    expect(canWearMembershipStyle("Pro", elite)).toBe(false);
    expect(canWearMembershipStyle("Elite", pro)).toBe(true);
    expect(canWearMembershipStyle("Elite", elite)).toBe(true);
  });
});
