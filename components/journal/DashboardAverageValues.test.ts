import { expect, it } from "vitest";
import { averageDisplay } from "./DashboardAverageValues";
it("keeps normal values exact and unknown sides distinct from zero",()=>{
  expect(averageDisplay(99.5,"money","USD","ru","full")).toMatch(/99,50/);
  expect(averageDisplay(-32.065,"money","USD","ru","full")).toMatch(/32,07/);
  expect(averageDisplay(.72,"R",null,"en","full")).toBe("+0.72 R");
  expect(averageDisplay(-.68,"R",null,"en","full")).toBe("-0.68 R");
  expect(averageDisplay(null,"R",null,"en","full")).toBe("—");
  expect(averageDisplay(0,"R",null,"en","full")).toBe("0.00 R");
});
it("shortens only presentation and retains sign/unit for large values",()=>{
  expect(averageDisplay(125000,"money","USD","en","compact")).toBe("+125K $");
  expect(averageDisplay(-95000,"money","USD","en","compact")).toBe("-95K $");
  expect(averageDisplay(125000,"money","USD","ru","full")).toContain("125");
  expect(averageDisplay(1e100,"percent",null,"en","scientific")).toBe("+1E100%");
});
