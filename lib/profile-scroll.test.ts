import { describe, expect, it } from "vitest";
import { profileScrollKey, readProfileScroll } from "./profile-scroll";

describe("profile view-only scroll preferences", () => {
  it("isolates owner, tab and viewport without sharing guest preferences", () => {
    const keys = ["guest", "account:A", "account:B"].flatMap((owner) =>
      ["stats", "coins", "stage"].flatMap((tab) => [true, false].map((desktop) => profileScrollKey(owner, tab, desktop))));
    expect(new Set(keys).size).toBe(18);
    expect(profileScrollKey("account:A:mobile", "stats", true)).not.toBe(profileScrollKey("account:A", "mobile:stats", true));
  });
  it.each([null, "", " ", "NaN", "Infinity", "-1", "{}"])("rejects invalid position %s", (raw) => {
    expect(readProfileScroll(raw)).toBe(0);
  });
  it("keeps known zero and fractional scroll positions", () => {
    expect(readProfileScroll("0")).toBe(0);
    expect(readProfileScroll("604.5")).toBe(604.5);
  });
});
