import React from "react";
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { DashboardCurve, financeCoordinates, financePath } from "./DashboardCurve";
import { dashboardFinance } from "@/lib/journal/dashboard-finance";
import { financeAccount, financeFixture } from "@/lib/journal/__fixtures__/dashboard-finance";
import { ru } from "@/lib/i18n/dictionaries/ru";
afterEach(cleanup);
it("breaks the path at unknown observations instead of implying a zero result",()=>{
  const path=financePath(financeCoordinates([{date:"a",value:0,gap:false},{date:"b",value:1,gap:false},{date:"c",value:null,gap:true},{date:"d",value:3,gap:true},{date:"e",value:4,gap:false}],100,20));
  expect(path.match(/M/g)).toHaveLength(2);expect(path.match(/L/g)).toHaveLength(2);
  expect(path).not.toMatch(/null|NaN|Infinity/);
  expect(financePath(financeCoordinates([{date:"a",value:-1e308,gap:false},{date:"b",value:1e308,gap:false}],100,20))).not.toMatch(/NaN|Infinity/);
});
it("preserves coverage and the exact missing-R reason in the accessible chart",()=>{
  const finance=dashboardFinance(financeFixture(),[financeAccount],"R");
  render(<DashboardCurve finance={finance} dict={ru} lang="ru"/>);
  expect(screen.getByRole("img").getAttribute("aria-label")).toContain("7/18");
  expect(screen.getByText("Частично · 11/18")).toBeTruthy();
  expect(screen.getByTestId("dashboard-finance-path").getAttribute("d")).not.toMatch(/null|NaN/);
});
it("does not chart a fabricated zero when all R are missing",()=>{
  const finance=dashboardFinance(financeFixture().map(t=>({...t,rMultiple:undefined})),[financeAccount],"R");
  render(<DashboardCurve finance={finance} dict={ru} lang="ru"/>);
  expect(screen.queryByRole("img")).toBeNull();expect(screen.queryByTestId("dashboard-finance-path")).toBeNull();
  expect(screen.getByText(/Нет R: 18\/18/)).toBeTruthy();
});
