import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { JournalProvider, useJournal } from "./context";
import { LocalStorageJournalRepository } from "./repository";
import { profileOverviewPlan } from "./profile-overview";
import { AppStorage, buildKey } from "@/lib/storage";
import { spaceTabChannel } from "@/lib/auth/space-channel";
const auth=vi.hoisted(()=>({authGeneration:0}));
vi.mock("@/lib/auth/auth-context",()=>({useOptionalAuth:()=>auth}));
afterEach(()=>{cleanup();AppStorage.setUserId(null);localStorage.clear();vi.restoreAllMocks();});
const A="00000000-0000-4000-8000-00000000000a",B="00000000-0000-4000-8000-00000000000b";
function Probe(){const j=useJournal();const data=profileOverviewPlan(j.evidenceSnapshot,{owner:AppStorage.getActiveSpaceId(),generation:auth.authGeneration,
  ownerReady:true,profileReady:true,ready:j.ready,cloudFlagKnown:j.cloudFlagKnown,cloudActive:j.cloudActive,cloudSettled:j.cloudSettled,online:j.online,cloudStatus:j.cloudStatus},"America/New_York","2026-11-02T02:00:00Z");
  return <output data-testid="week-probe">{JSON.stringify(data?{owner:j.evidenceSnapshot!.owner,goals:data.weekDetails?.goals??0}:null)}</output>;}
it("acquires weekly plans with owner/generation and reloads another device without writing",async()=>{
  for(const [user,n] of [[null,0],[A,1],[B,2]] as const){AppStorage.setUserId(user);AppStorage.setItem("ayra_journal_v1",JSON.stringify({schemaVersion:6,accounts:[],trades:[],plans:[],weekPlans:[{weekStartDate:"2026-10-26",goals:Array.from({length:n},(_,i)=>`Goal ${i}`),createdAt:"2026-10-26T10:00:00Z",updatedAt:"2026-10-26T10:00:00Z"}]}));}
  AppStorage.setUserId(null);auth.authGeneration=0;const repo=new LocalStorageJournalRepository();const view=render(<JournalProvider repository={repo}><Probe/></JournalProvider>);
  for(const [user,n] of [[null,0],[A,1],[B,2],[null,0],[A,1]] as const){const previous=AppStorage.getActiveSpaceId();await act(async()=>{AppStorage.setUserId(user);auth.authGeneration++;spaceTabChannel.notifyLocal(previous,AppStorage.getActiveSpaceId());});view.rerender(<JournalProvider repository={repo}><Probe/></JournalProvider>);
    await waitFor(()=>expect(JSON.parse(screen.getByTestId("week-probe").textContent!)).toEqual({owner:user?`account:${user}`:"guest",goals:n}));}
  const raw=JSON.parse(AppStorage.getItem("ayra_journal_v1")!);raw.weekPlans[0].goals=["Remote","Saved","Change"];AppStorage.setItem("ayra_journal_v1",JSON.stringify(raw));
  const writes=vi.spyOn(Storage.prototype,"setItem");act(()=>window.dispatchEvent(new StorageEvent("storage",{key:buildKey(AppStorage.resolveSpace(),"ayra_journal_v1")})));
  await waitFor(()=>expect(JSON.parse(screen.getByTestId("week-probe").textContent!).goals).toBe(3));expect(writes).not.toHaveBeenCalled();
});
