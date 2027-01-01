import { describe, expect, it } from "vitest";
import { canWearMembershipStyle, isMembershipStyle } from "./universe-appearance";

describe("membership appearances", () => {
  it("preserves tier inheritance and denies Free", () => {
    expect(canWearMembershipStyle("Free", "pro")).toBe(false);
    expect(canWearMembershipStyle("Free", "elite")).toBe(false);
    expect(canWearMembershipStyle("Pro", "pro")).toBe(true);
    expect(canWearMembershipStyle("Pro", "elite")).toBe(false);
    expect(canWearMembershipStyle("Elite", "pro")).toBe(true);
    expect(canWearMembershipStyle("Elite", "elite")).toBe(true);
    expect(isMembershipStyle("__proto__")).toBe(false);
  });
});
