import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { TodayPanel } from "./TodayPanel";
import { ru } from "@/lib/i18n/dictionaries/ru";
import { en } from "@/lib/i18n/dictionaries/en";
import type { TradingPlan } from "@/lib/journal/types";

const keys = ["bias_defined", "key_levels_marked", "events_checked", "risk_limits_checked", "ready_to_follow_plan"];
const plan = (): TradingPlan => ({ date: "2026-11-29", bias: [], levels: [], events: [], limits: { maxDailyLoss: { type: "percent", value: .5 } }, checklist: keys.map(key => ({ key, done: false })), createdAt: "2026-11-29T08:00:00Z", updatedAt: "2026-11-29T08:00:00Z" });
const props = () => ({ trades: [], plan: plan(), onSavePlan: vi.fn(), tz: "Asia/Tbilisi", dict: ru, lang: "ru", formatTradeValue: () => "—", onAddTrade: vi.fn(), onAddNoTrade: vi.fn(), onAddNote: vi.fn(), onOpenPlan: vi.fn(), onOpenTrade: vi.fn() });
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-29T12:00:00Z")); });
afterEach(() => { cleanup(); vi.useRealTimers(); });
it("restores all five real checkboxes and saves the existing plan without mutating it", () => {
  const p = props(), before = structuredClone(p.plan);
  render(<TodayPanel {...p}/>);
  expect(screen.getAllByRole("checkbox")).toHaveLength(5);
  for (const key of keys) fireEvent.click(screen.getByRole("checkbox", { name: ru.journal.tradingPlan.checklistItems[key as keyof typeof ru.journal.tradingPlan.checklistItems] }));
  expect(p.onSavePlan).toHaveBeenCalledTimes(5);
  p.onSavePlan.mock.calls.forEach(([saved], index) => {
    expect(saved.date).toBe("2026-11-29"); expect(saved.checklist[index].done).toBe(true);
    expect(saved.limits).toEqual(before.limits); expect(saved.checklist.filter((item: { done: boolean }) => item.done)).toHaveLength(1);
  });
  expect(p.plan).toEqual(before); expect(screen.getByTestId("daily-risk").textContent).toBe("0.5 %");
});
it("keeps saved custom labels/marks and offers an honest empty state without manufacturing a checklist", () => {
  const p = props(); p.plan.checklist = [{ text: "My saved custom check", done: true }];
  const { rerender } = render(<TodayPanel {...p}/>);
  expect((screen.getByRole("checkbox", { name: "My saved custom check" }) as HTMLInputElement).checked).toBe(true);
  fireEvent.click(screen.getByRole("checkbox")); expect(p.onSavePlan.mock.calls[0][0].checklist).toEqual([{ text: "My saved custom check", done: false }]);
  rerender(<TodayPanel {...p} plan={null}/>);
  expect(screen.queryAllByRole("checkbox")).toHaveLength(0); expect(screen.getByText(ru.journal.dashboard2.emptyChecklist)).toBeTruthy();
  expect(screen.getByTestId("daily-risk").textContent).toBe(ru.journal.dashboard2.noRiskLimit);
});
it("does not save an old date after timezone midnight or permit demo editing", () => {
  const p = props(); const { rerender } = render(<TodayPanel {...p}/>);
  vi.setSystemTime(new Date("2026-11-29T20:01:00Z")); fireEvent.click(screen.getAllByRole("checkbox")[0]);
  expect(p.onSavePlan).not.toHaveBeenCalled();
  rerender(<TodayPanel {...p} readOnly/>);
  expect((screen.getAllByRole("checkbox")[0] as HTMLInputElement).disabled).toBe(true);
  expect(screen.queryByRole("button", { name: ru.journal.overview.addTrade })).toBeNull();
});
it("localizes the timezone date and retains all original actions in RU and EN", () => {
  const p = props(); const { rerender } = render(<TodayPanel {...p}/>);
  expect(screen.getByText("воскресенье, 29 ноября")).toBeTruthy();
  fireEvent.click(screen.getAllByRole("button", { name: ru.journal.overview.openPlan })[0]); expect(p.onOpenPlan).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: ru.journal.overview.addTrade })); expect(p.onAddTrade).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: ru.journal.overview.addNoTrade })); expect(p.onAddNoTrade).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole("button", { name: ru.journal.overview.addNote })); expect(p.onAddNote).toHaveBeenCalledOnce();
  rerender(<TodayPanel {...p} dict={en} lang="en"/>);
  expect(screen.getByText("Sunday, November 29")).toBeTruthy(); expect(screen.getAllByRole("checkbox")).toHaveLength(5);
});

it("keeps an async check pending until the local write confirms; failure restores saved state", async () => {
  const p = props(); let resolve!: (value: boolean) => void;
  const save = vi.fn(() => new Promise<boolean>(done => { resolve = done; }));
  render(<TodayPanel {...p} onSavePlan={save}/>);
  fireEvent.click(screen.getAllByRole('checkbox')[0]);
  const box = screen.getAllByRole('checkbox')[0] as HTMLInputElement;
  expect(box.checked).toBe(true); expect(box.disabled).toBe(true); expect(screen.getByRole('status').textContent).toBe(ru.journal.planWorkspace.saving);
  await act(async () => { resolve(false); });
  expect(box.checked).toBe(false); expect(box.disabled).toBe(false); expect(screen.getByRole('alert').textContent).toBe(ru.journal.planWorkspace.error);
});

// TIMEZONE-SAFETY (#306): an unknown or damaged saved zone shows the date in the device zone, never a RangeError
it.each(["Mars/Olympus_Mons", "", " UTC"])("renders with the unknown or damaged zone %j: date in the device zone, checklist write untouched", (tz) => {
  const p = { ...props(), tz };
  expect(() => render(<TodayPanel {...p}/>)).not.toThrow();
  const device = new Intl.DateTimeFormat("ru", { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  expect(screen.getByText(device)).toBeTruthy();
  expect(screen.getAllByRole("checkbox")).toHaveLength(5);
});
it("shows a known zone unchanged next to the device zone (Asia/Tbilisi vs America/New_York at 02:00 UTC)", () => {
  vi.setSystemTime(new Date("2026-11-30T02:00:00Z"));
  const { rerender } = render(<TodayPanel {...props()} plan={null} tz="Asia/Tbilisi"/>);
  expect(screen.getByText("понедельник, 30 ноября")).toBeTruthy();
  rerender(<TodayPanel {...props()} plan={null} tz="America/New_York"/>);
  expect(screen.getByText("воскресенье, 29 ноября")).toBeTruthy();
});
