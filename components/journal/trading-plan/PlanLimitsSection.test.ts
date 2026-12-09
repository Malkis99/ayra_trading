import { describe, expect, it } from "vitest";
import { strategyRiskText } from "./PlanLimitsSection";

describe("strategyRiskText", () => {
  it("shows a percent limit with the percent sign, never the stored type code", () => {
    expect(strategyRiskText({ type: "percent", value: 1 })).toBe("1%");
    expect(strategyRiskText({ type: "percent", value: 0.5 })).toBe("0.5%");
  });

  it("shows an R limit with R", () => {
    expect(strategyRiskText({ type: "r", value: 2 })).toBe("2R");
  });
});
