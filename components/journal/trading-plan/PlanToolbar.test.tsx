import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { ru } from "@/lib/i18n/dictionaries/ru";
import { en } from "@/lib/i18n/dictionaries/en";
import { PlanToolbar } from "./PlanToolbar";
const state = vi.hoisted(() => ({ lang: "ru" }));
vi.mock("@/lib/context", () => ({
  useApp: () => ({ dict: state.lang === "ru" ? ru : en, lang: state.lang }),
  useOptionalApp: () => ({ dict: state.lang === "ru" ? ru : en, lang: state.lang }),
}));
afterEach(() => { cleanup(); state.lang = "ru"; });
const props = () => ({ mode: "day" as const, saveStatus: "saved" as const, dayStr: "2026-12-31", mondayStr: "2026-12-28", onModeChange: vi.fn(), onRetry: vi.fn(), onPickDay: vi.fn(), onPrevDay: vi.fn(), onNextDay: vi.fn(), onTodayDay: vi.fn(), onPrevWeek: vi.fn(), onNextWeek: vi.fn(), onThisWeek: vi.fn() });
for (const lang of ["ru", "en"]) {
  it(`retains day actions and a labelled calendar with Escape/focus (${lang})`, () => {
    state.lang = lang;
    const p = props(), d = lang === "ru" ? ru : en;
    render(<PlanToolbar {...p} />);
    fireEvent.click(screen.getByRole("button", { name: d.journal.prevBtn }));
    fireEvent.click(screen.getByRole("button", { name: d.journal.nextBtn }));
    fireEvent.click(screen.getByRole("button", { name: d.journal.today }));
    expect(p.onPrevDay).toHaveBeenCalledOnce(); expect(p.onNextDay).toHaveBeenCalledOnce(); expect(p.onTodayDay).toHaveBeenCalledOnce();
    const date = screen.getByLabelText(d.journal.planWorkspace.date);
    expect(date.getAttribute("data-value")).toBe("2026-12-31");
    fireEvent.click(date);
    fireEvent.keyDown(screen.getByRole("grid"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(date);
    expect(p.onPickDay).not.toHaveBeenCalled();
  });
  it(`keeps week callbacks and both years without displaying raw keys (${lang})`, () => {
    state.lang = lang;
    const p = props(), d = lang === "ru" ? ru : en;
    render(<PlanToolbar {...p} mode="week" />);
    expect(screen.getByTestId("plan-week-range").textContent).toContain("2026");
    expect(screen.getByTestId("plan-week-range").textContent).toContain("2027");
    expect(screen.getByTestId("plan-week-range").textContent).not.toContain("2026-12-28");
    fireEvent.click(screen.getByRole("button", { name: d.journal.prevBtn }));
    fireEvent.click(screen.getByRole("button", { name: d.journal.nextBtn }));
    fireEvent.click(screen.getByRole("button", { name: d.journal.tradingPlan.thisWeek }));
    expect(p.onPrevWeek).toHaveBeenCalledOnce(); expect(p.onNextWeek).toHaveBeenCalledOnce(); expect(p.onThisWeek).toHaveBeenCalledOnce();
  });
}

it("uses the supplied profile day for date-only Today without a device-day conversion", () => {
  const onChange = vi.fn();
  render(<PlanToolbar {...props()} todayStr="2026-03-07" onPickDay={onChange} />);
  fireEvent.click(screen.getByLabelText(ru.journal.planWorkspace.date));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: ru.forms.today }));
  expect(onChange).toHaveBeenCalledWith("2026-03-07");
});
