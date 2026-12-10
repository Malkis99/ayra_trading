import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { StatisticsActivity } from "./StatisticsActivity";
import { ru } from "@/lib/i18n/dictionaries/ru";
import { en } from "@/lib/i18n/dictionaries/en";
import type { DailyStatRecord } from "@/lib/stats";
const state=vi.hoisted(()=>({lang:"ru",dailyStats:{} as Record<string,DailyStatRecord>}));
vi.mock("@/lib/context",()=>({useApp:()=>({dict:state.lang==="ru"?ru:en,lang:state.lang})}));
vi.mock("@/lib/game-context",()=>({useGame:()=>({gameState:{dailyStats:state.dailyStats}})}));
afterEach(()=>{cleanup();state.dailyStats={};state.lang="ru";vi.restoreAllMocks();});
const row=(quests:number,xp:number)=>({totalQuestsCompleted:quests,xpGained:xp} as DailyStatRecord);
const props={period:"7d" as const,timezone:"UTC",asOf:"2026-12-05T12:00:00Z"};
it.each(["ru","en"])("%s: dates and real values remain accessible independently of colour, without writes",lang=>{
  state.lang=lang;state.dailyStats={"2026-12-03":row(0,0),"2026-12-04":row(2,40)};
  const dict=lang==="ru"?ru:en,before=JSON.stringify(state.dailyStats),write=vi.spyOn(Storage.prototype,"setItem");render(<StatisticsActivity {...props}/>);
  const days=within(screen.getByTestId("statistics-activity-grid")).getAllByRole("button");expect(days).toHaveLength(7);
  expect(screen.getByTestId("statistics-activity-value").textContent).toBe("2");expect(days[4].getAttribute("data-value")).toBe("0");expect(days[6].getAttribute("data-value")).toBe("unknown");
  fireEvent.click(days[4]);expect(days[4].getAttribute("aria-pressed")).toBe("true");expect(screen.getByTestId("activity-selected-day").textContent).toContain("0");
  fireEvent.click(screen.getByRole("button",{name:dict.profile.statisticsV2.questXP}));expect(screen.getByTestId("statistics-activity-value").textContent).toBe("40");expect(days[5].getAttribute("data-value")).toBe("40");
  expect(screen.getByTestId("activity-legend").textContent).toContain(dict.profile.activityCalendar.unknown);expect(write).not.toHaveBeenCalled();expect(JSON.stringify(state.dailyStats)).toBe(before);
});
it("invalid context is unavailable, not zero; empty periods keep unknown days",()=>{
  const view=render(<StatisticsActivity {...props}/>);expect(screen.getByTestId("statistics-activity-value").textContent).toBe("—");expect(screen.getByText(ru.profile.activityCalendar.empty)).toBeTruthy();
  view.rerender(<StatisticsActivity {...props} timezone="bad/zone"/>);expect(screen.queryByTestId("statistics-activity-grid")).toBeNull();expect(screen.getByRole("status").textContent).toBe(ru.profile.activityCalendar.unavailable);
});
it("history pages navigate without duplication and metric selection survives paging",()=>{
  state.dailyStats={"2026-09-01":row(3,60),"2026-12-04":row(2,40)};render(<StatisticsActivity {...props} period="all"/>);
  fireEvent.click(screen.getByRole("button",{name:ru.profile.statisticsV2.questXP}));
  const grid=screen.getByTestId("statistics-activity-grid"),latest=grid.firstElementChild!.getAttribute("data-date");
  fireEvent.click(screen.getByRole("button",{name:ru.profile.statisticsV2.previous}));expect(grid.firstElementChild!.getAttribute("data-date")).not.toBe(latest);
  fireEvent.click(screen.getByRole("button",{name:ru.profile.statisticsV2.next}));expect(grid.firstElementChild!.getAttribute("data-date")).toBe(latest);expect(screen.getByTestId("statistics-activity-value").textContent).toBe("100");
});

