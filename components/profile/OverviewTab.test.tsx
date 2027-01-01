import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { INITIAL_GAME_STATE } from "@/lib/game";
import type { EconomyView } from "@/lib/game-context";
import { ru } from "@/lib/i18n/dictionaries/ru";
import { en } from "@/lib/i18n/dictionaries/en";
import { OverviewTab } from "./OverviewTab";
const fake=vi.hoisted(()=>({lang:"ru",authenticated:false,plan:"Free" as "Free"|"Pro"|"Elite",gameOverride:null as typeof INITIAL_GAME_STATE | null,loaded:true,spaceReady:true,economy:{mode:"local",basis:"unconfirmed",gameSync:false,notice:null} as EconomyView}));
vi.mock("@/lib/context",()=>({useApp:()=>({dict:fake.lang==="ru"?ru:en,lang:fake.lang})}));
vi.mock("@/lib/game-context",()=>({useGame:()=>({gameState:fake.gameOverride??INITIAL_GAME_STATE,gameDay:"2026-12-04",economy:fake.economy,isLoaded:fake.loaded})}));
vi.mock("@/lib/billing/context",()=>({useBilling:()=>({plan:fake.plan,status:"ready"})}));
vi.mock("@/lib/auth/auth-context",()=>({useAuth:()=>({authState:fake.authenticated?"authenticated":"guest",isSpaceReady:fake.spaceReady})}));
vi.mock("./SocialStats",()=>({SocialStats:()=>null}));
vi.mock("./OverviewPlan",()=>({OverviewPlan:()=>null}));
vi.mock("./JournalActivity",()=>({JournalActivity:()=>null}));
afterEach(()=>{cleanup();fake.lang="ru";fake.authenticated=false;fake.plan="Free";fake.gameOverride=null;fake.loaded=true;fake.spaceReady=true;fake.economy={mode:"local",basis:"unconfirmed",gameSync:false,notice:null};});
it.each(["ru","en"])("%s: shows actual known zero Coins and XP without writes",lang=>{
  fake.lang=lang;const writes=vi.spyOn(Storage.prototype,"setItem");const view=render(<OverviewTab onOpenAchievements={()=>{}} onEditProfile={()=>{}}/>);
  expect(screen.getByTestId("overview-coins").textContent).toBe(String(INITIAL_GAME_STATE.coins));
  expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe(String(INITIAL_GAME_STATE.xp));
  expect(screen.getByTestId("overview-achievements").textContent).toContain((lang==="ru"?ru:en).profile.overviewV3.noAchievements);
  expect(writes).not.toHaveBeenCalled();view.unmount();writes.mockRestore();
});
it("does not turn an unloaded owner into known zero values",()=>{fake.spaceReady=false;render(<OverviewTab onOpenAchievements={()=>{}} onEditProfile={()=>{}}/>);expect(screen.queryByTestId("overview-coins")).toBeNull();expect(screen.getByRole("status").textContent).toBe(ru.profile.overviewV3.loading);});
it("waits for server achievement authority and keeps pending distinct",()=>{
  fake.economy.mode="cloud_active";const view=render(<OverviewTab onOpenAchievements={()=>{}} onEditProfile={()=>{}}/>);const block=screen.getByTestId("overview-achievements");
  expect(within(block).getByRole("status").textContent).toBe(ru.profile.overviewV3.loading);expect(block.textContent).not.toContain(ru.profile.overviewV3.noAchievements);
  fake.economy.achievements={transferred:true,items:[{id:"firstTrade",family:"profile",status:"pending_review",detail:{},recordedAt:"2026-12-04T12:00:00Z"}]};
  view.rerender(<OverviewTab onOpenAchievements={()=>{}} onEditProfile={()=>{}}/>);
  expect(block.textContent).toContain(ru.profile.achievementsV2.pendingReview);
});

it.each(["ru","en"])("%s: long nickname, Pro access and full values retain their sources and settings action",lang=>{
  fake.lang=lang;fake.authenticated=true;fake.plan="Pro";fake.gameOverride={...INITIAL_GAME_STATE,name:"MaxLengthTraderName_1234",plan:"Elite",coins:1234567890123,xp:80};
  const open=vi.fn();render(<OverviewTab onOpenAchievements={()=>{}} onEditProfile={open}/>);
  expect(screen.getByRole("heading",{name:fake.gameOverride.name})).toBeTruthy();
  expect(screen.getByRole("link",{name:"Pro"}).getAttribute("href")).toBe("/plans");
  expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("80");
  expect(screen.getByRole("progressbar").getAttribute("aria-valuemax")).toBe("120");
  expect(screen.getByTestId("overview-coins").textContent).toBe(new Intl.NumberFormat(lang==="ru"?"ru-RU":"en-US").format(1234567890123));
  fireEvent.click(screen.getByTestId("profile-settings"));expect(open).toHaveBeenCalledTimes(1);
});
