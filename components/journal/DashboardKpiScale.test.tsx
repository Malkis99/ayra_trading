import React from "react";
import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { DashboardKpiScale, comparisonScale, factorScale } from "./DashboardKpiScale";
import { dashboardFinance } from "@/lib/journal/dashboard-finance";
import { calculateJournalAnalytics } from "@/lib/journal/stats";
import { ru } from "@/lib/i18n/dictionaries/ru";
afterEach(cleanup);
it("caps only the PF visual scale, preserving its actual value and neutral marker", () => {
  expect(factorScale(7.5)).toEqual({ width: 100, actual: 7.5, max: 3 });
  expect(factorScale(1)?.width).toBeCloseTo(100 / 3);
  expect(factorScale(0)?.width).toBe(0);
  expect(factorScale(null)).toBeNull(); expect(factorScale(Infinity)).toBeNull();
});
it("compares actual absolute R values and does not turn a missing side into zero", () => {
  expect(comparisonScale(2.5, -1)).toBeCloseTo(2.5 / 3.5 * 100);
  expect(comparisonScale(1e308, -1e308)).toBe(50);
  expect(comparisonScale(null, -1)).toBeNull();
  expect(comparisonScale(2, null)).toBeNull(); expect(comparisonScale(0, 0)).toBeNull();
});
it("exposes real Process Score including zero, missing and loading without a synthetic rating", () => {
  const props = { metric: "process", analytics: calculateJournalAnalytics([], []), finance: dashboardFinance([],[],"R"), ready: true, dict: ru };
  const { rerender } = render(<DashboardKpiScale {...props} score={65}/>);
  expect(screen.getByRole("meter").getAttribute("aria-valuenow")).toBe("65");
  expect(screen.getByRole("meter").getAttribute("aria-valuemax")).toBe("100");
  expect(screen.getByRole("meter").querySelector("path")?.getAttribute("d")).toBe("M 12 64 A 48 48 0 0 1 108 64");
  rerender(<DashboardKpiScale {...props} score={0}/>);
  expect(screen.getByRole("meter").getAttribute("aria-valuenow")).toBe("0");
  rerender(<DashboardKpiScale {...props} score={null}/>); expect(screen.queryByRole("meter")).toBeNull();
  rerender(<DashboardKpiScale {...props} score={65} ready={false}/>); expect(screen.queryByRole("meter")).toBeNull();
});
it("renders the circular win rate from the existing aggregate, including real zero and no trades", () => {
  const analytics = { ...calculateJournalAnalytics([], []), totalTrades: 4, winRate: .75 };
  const props = { metric: "winrate", analytics, finance: dashboardFinance([],[],"R"), score: null, ready: true, dict: ru };
  const { rerender } = render(<DashboardKpiScale {...props}/>);
  expect(screen.getByRole("meter").getAttribute("aria-valuenow")).toBe("75");
  expect(screen.getByRole("meter").querySelectorAll("circle")).toHaveLength(2);
  expect(screen.getByRole("meter").querySelector("circle[pathLength]")?.getAttribute("stroke-dasharray")).toBe("75 100");
  rerender(<DashboardKpiScale {...props} analytics={{ ...analytics, winRate: 0 }}/>);
  expect(screen.getByRole("meter").getAttribute("aria-valuenow")).toBe("0");
  rerender(<DashboardKpiScale {...props} analytics={{ ...analytics, totalTrades: 0 }}/>);
  expect(screen.queryByRole("meter")).toBeNull();
});
it("keeps neutral gauge/scale frames without inventing measurements when empty or loading", () => {
  const props = { analytics: calculateJournalAnalytics([], []), finance: dashboardFinance([],[],"R"), score: null, ready: true, dict: ru };
  for (const metric of ["result", "winrate", "profitFactor", "avgWinLoss", "process"]) {
    const view = render(<DashboardKpiScale {...props} metric={metric}/>);
    expect(screen.queryByRole("meter")).toBeNull();
    expect(view.container.querySelector("polyline")).toBeNull();
    expect(view.container.querySelector('[aria-hidden="true"]')).toBeTruthy();
    view.rerender(<DashboardKpiScale {...props} metric={metric} ready={false}/>);
    expect(screen.queryByRole("meter")).toBeNull();
    view.unmount();
  }
});
