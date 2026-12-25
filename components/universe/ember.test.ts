import { describe, expect, it } from "vitest";
import { foldIntoEmber, handOverEmber, heartTop } from "./ember";

describe("the way back to the Universe", () => {
  it("puts the light where the heart of the stone will be", () => {
    expect(heartTop(1440, 860)).toBeCloseTo(44.75, 2);
    expect(heartTop(390, 844)).toBeCloseTo(46.92, 1);
  });

  it("plays nothing without a page to fold: the link works as usual", () => {
    expect(foldIntoEmber(null, () => undefined)).toBe(false);
    handOverEmber();
    expect(document.querySelector("[data-testid=universe-ember]")).toBeNull();
  });
});
