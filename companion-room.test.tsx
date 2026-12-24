// @vitest-environment jsdom
import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_WINDOW, normalizeWindow } from "@/lib/companion/model";
import { isBack, planStreak, reactionTo, type Pulse } from "@/lib/companion/reactions";
import { runs, stopsBefore } from "@/lib/companion/reserve";
import { windowRu } from "@/lib/companion/window-messages";
import { newDayPlan } from "@/lib/journal/checklist";
import { isOpenKeys } from "@/components/companion/ui-event";
import { BreathTool } from "@/components/companion/ExtraTools";
import type { PageProps } from "@/components/companion/parts";

afterEach(() => { cleanup(); vi.useRealTimers(); });
const NOW = Date.UTC(2026, 11, 23, 12);
const base: Pulse = { day: "2026-12-23", status: "active", listDone: false, trades: 4, made: NOW - 3_600_000, reviewed: 2, questsDone: 1, questsTotal: 3, level: 3, planDays: 2 };
const to = (p: Partial<Pulse>, from: Partial<Pulse> = {}) => reactionTo({ ...base, ...from }, { ...base, ...p }, NOW);

describe("answers to real events", () => {
  it("notices what the person has just done", () => {
    expect(to({ status: "closed" })).toBe("closed");
    expect(to({ level: 4 })).toBe("level");
    expect(to({ listDone: true })).toBe("list");
    expect(to({ questsDone: 3 }, { questsDone: 2 })).toBe("quests");
    expect(to({ reviewed: 3 })).toBe("review");
    expect(to({ trades: 5, made: NOW - 5000 })).toBe("trade");
  });
  it("is silent about what did not just happen", () => {
    expect(to({})).toBeNull();
    expect(to({ trades: 5 })).toBeNull(); // an old trade from another device
    expect(to({ trades: 30, made: NOW })).toBeNull(); // an import
    expect(to({ trades: 3, reviewed: 1 })).toBeNull(); // a removed trade
    expect(to({ level: 9 })).toBeNull(); // the account has loaded
    expect(to({ listDone: false }, { listDone: true })).toBeNull();
    expect(to({ questsDone: 0, questsTotal: 0 }, { questsTotal: 0, questsDone: 0 })).toBeNull();
    expect(to({ day: "2026-12-24", listDone: true, status: "closed" })).toBeNull();
    expect(to({ status: "closed" }, { status: "closed" })).toBeNull();
  });
  it("greets after days away only", () => {
    expect(isBack(0, NOW)).toBe(false);
    expect(isBack(NOW - 2 * 86_400_000, NOW)).toBe(false);
    expect(isBack(NOW - 3 * 86_400_000, NOW)).toBe(true);
  });
  it("counts working days with a plan, over a weekend, and does not blame for today", () => {
    const on = (...days: string[]) => days.map((d) => newDayPlan(d, new Date(NOW)));
    const week = on("2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22"); // Thursday, Friday, Monday, Tuesday
    expect(planStreak(week, "2026-12-23")).toBe(4);
    expect(planStreak([...week, ...on("2026-12-23", "2026-12-24")], "2026-12-23")).toBe(5); // a plan for tomorrow is not counted yet
    expect(planStreak(week, "2026-12-24")).toBe(0);
    expect(planStreak([...week.slice(0, 3), { ...week[3], deletedAt: "2026-12-22T10:00:00Z" }], "2026-12-23")).toBe(0);
    expect(planStreak(on("2026-12-18"), "2026-12-20")).toBe(1); // Sunday
    expect(planStreak([], "2026-12-23")).toBe(0);
  });
});

describe("the safety margin", () => {
  it("compounds a run of losses and says what it takes to come back", () => {
    const [three, , ten] = runs(1);
    expect(three.lost).toBeCloseTo(2.9701, 4);
    expect(ten.lost).toBeCloseTo(9.5618, 4);
    expect(ten.back).toBeCloseTo(10.5727, 3);
    for (const bad of [undefined, 0, -1, 100, NaN]) expect(runs(bad)).toEqual([]);
  });
  it("counts only the stops that stay before the limit", () => {
    expect(stopsBefore(500, 100)).toBe(4); // the fifth reaches it
    expect(stopsBefore(501, 100)).toBe(5);
    expect(stopsBefore(0.3, 0.1)).toBe(2);
    expect(stopsBefore(50, 100)).toBe(0);
    expect(stopsBefore(-20, 100)).toBe(0);
    expect(stopsBefore(undefined, 100)).toBeNull();
    expect(stopsBefore(500, undefined)).toBeNull();
  });
});

describe("the window", () => {
  it("keeps a valid height; a record saved before it gets the usual one", () => {
    expect(normalizeWindow({ ...DEFAULT_WINDOW, height: undefined }).height).toBe("m");
    expect(normalizeWindow({ height: "l" }).height).toBe("l");
    expect(normalizeWindow({ height: 900 }).height).toBe("m");
  });
  it("opens by the place of the key in every layout, and by nothing similar", () => {
    const key = (p: KeyboardEventInit) => isOpenKeys(new KeyboardEvent("keydown", { code: "KeyA", altKey: true, ...p }));
    expect(key({ key: "ф" })).toBe(true);
    for (const p of [{ altKey: false }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { repeat: true }, { code: "KeyS" }]) expect(key(p)).toBe(false);
  });
});

it("a minute of breathing goes in, out and ends by itself", () => {
  vi.useFakeTimers({ now: NOW });
  const go = vi.fn(), b = windowRu.breath;
  render(<BreathTool {...({ w: windowRu, go } as unknown as PageProps)} />);
  const state = () => screen.getByTestId("companion-breath").dataset.state, pass = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
  fireEvent.click(screen.getByRole("button", { name: b.start }));
  expect(state()).toBe("in");
  pass(4200);
  expect(state()).toBe("out");
  pass(6000);
  expect(state()).toBe("in");
  pass(50_000);
  expect(state()).toBe("over");
  fireEvent.click(screen.getByRole("button", { name: b.toDay }));
  expect(go).toHaveBeenCalledWith("day");
  fireEvent.click(screen.getByRole("button", { name: b.again }));
  fireEvent.click(screen.getByRole("button", { name: b.stop }));
  expect(state()).toBe("wait");
});
