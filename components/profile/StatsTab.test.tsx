import React, { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { StatsTab } from "./StatsTab";
import { INITIAL_GAME_STATE } from "@/lib/game";
import { ru } from "@/lib/i18n/dictionaries/ru";
import { en } from "@/lib/i18n/dictionaries/en";
import type { EvidenceReadiness, JournalEvidenceSnapshot } from "@/lib/journal/evidence-context";
import type { ProfileJournalPeriod } from "@/lib/journal/profile-evidence";
import type { Trade } from "@/lib/journal/types";
const source=vi.hoisted(()=>({lang:"ru",snapshot:null as JournalEvidenceSnapshot|null,readiness:{owner:"guest",generation:0,ready:true,ownerReady:true,profileReady:true,cloudFlagKnown:true,cloudActive:false,cloudSettled:true,online:true,cloudStatus:{state:"local",pending:0,blocked:0,conflicts:0}} as EvidenceReadiness}));
vi.mock("@/lib/context",()=>({useApp:()=>({dict:source.lang==="ru"?ru:en,lang:source.lang})}));
vi.mock("@/lib/auth/auth-context",()=>({useAuth:()=>({isSpaceReady:true})}));
vi.mock("@/lib/game-context",()=>({useGame:()=>({isLoaded:true,gameState:{...INITIAL_GAME_STATE,dailyStats:{"2026-11-01":{totalQuestsCompleted:2,xpGained:40}}}})}));
vi.mock("@/lib/journal/use-evidence-source",()=>({useEvidenceSource:()=>({...source,timezone:"America/New_York"})}));
vi.mock("./ProfileProgress",()=>({ProfileProgress:()=>null}));
afterEach(()=>{cleanup();vi.useRealTimers();source.lang="ru";source.readiness.owner="guest";});
function seed(){vi.useFakeTimers({toFake:["Date"]});vi.setSystemTime(new Date("2026-11-02T02:00:00Z"));const trade:Trade={id:"zero",accountId:"usd",instrument:"EURUSD",status:"closed",direction:"long",result:"breakeven",openedAt:"2026-11-01T05:30:00Z",closedAt:"2026-11-01T07:00:00Z",createdAt:"2026-11-01T07:00:00Z",updatedAt:"2026-11-01T07:00:00Z",rMultiple:0,processScore:0,emotions:[],mistakes:[],source:"import",verification:"imported",schemaVersion:6};source.snapshot={owner:"guest",generation:0,plans:[],trades:[trade,{...trade,id:"unknown",accountId:"eur",rMultiple:undefined,processScore:undefined,result:"win"}]};}
it.each(["ru","en"])("%s: canonical zero/unknown and partial process stay separate; XP switch uses recorded values",lang=>{
  seed();source.lang=lang;const d=lang==="ru"?ru:en,before=JSON.stringify(source.snapshot),writes=vi.spyOn(Storage.prototype,"setItem");render(<StatsTab/>);
  expect(within(screen.getByTestId("profile-metric-closed")).getByText("2")).toBeTruthy();
  expect(screen.getByTestId("profile-metric-r").textContent).toContain("0.00 R");expect(screen.getByTestId("profile-metric-r").textContent).toContain(lang==="ru"?"1 из 2":"1 of 2");
  expect(screen.getByTestId("profile-metric-process").textContent).toContain("0/100");expect(screen.getByTestId("profile-metric-process").textContent).toContain(lang==="ru"?"1 из 2":"1 of 2");
  expect(screen.getByTestId("statistics-activity-value").textContent).toBe("2");fireEvent.click(screen.getByRole("button",{name:d.profile.statisticsV2.questXP}));expect(screen.getByTestId("statistics-activity-value").textContent).toBe("40");
  expect(JSON.stringify(source.snapshot)).toBe(before);expect(writes).not.toHaveBeenCalled();writes.mockRestore();
});
it("a different owner shows loading, never the previous financial records",()=>{seed();source.readiness.owner="account:B";render(<StatsTab/>);expect(screen.queryByTestId("profile-metric-closed")).toBeNull();expect(screen.getByTestId("profile-journal").getAttribute("data-state")).toBe("loading");});
it("empty scores stay unknown and controlled period changes keep canonical selection",()=>{
  seed();source.snapshot!.trades=[{...source.snapshot!.trades[0],openedAt:"2001-01-01T12:00:00Z",closedAt:"2001-01-01T13:00:00Z",processScore:undefined}];
  function View(){const[period,setPeriod]=useState<ProfileJournalPeriod>("30d");return <StatsTab period={period} onPeriodChange={setPeriod}/>;}
  render(<View/>);expect(screen.getByTestId("profile-metric-closed").textContent).toContain("0");expect(screen.getByTestId("profile-metric-process").textContent).toContain("—");
  fireEvent.click(screen.getByRole("button",{name:ru.profile.statsTab.periodSelector.all}));expect(screen.getByTestId("profile-journal").getAttribute("data-period")).toBe("all");expect(screen.getByTestId("profile-metric-closed").textContent).toContain("1");
});
