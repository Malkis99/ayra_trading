import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { OverviewPlan } from "./OverviewPlan";
import { ru } from "@/lib/i18n/dictionaries/ru";
import { en } from "@/lib/i18n/dictionaries/en";
import type { EvidenceReadiness, JournalEvidenceSnapshot } from "@/lib/journal/evidence-context";
const state=vi.hoisted(()=>({lang:"ru",snapshot:null as JournalEvidenceSnapshot|null,readiness:{owner:"guest",generation:0,ready:true,ownerReady:true,profileReady:true,cloudFlagKnown:true,cloudActive:false,cloudSettled:true,online:true,cloudStatus:{state:"local",pending:0,blocked:0,conflicts:0}} as EvidenceReadiness}));
vi.mock("@/lib/context",()=>({useApp:()=>({dict:state.lang==="ru"?ru:en,lang:state.lang})}));
vi.mock("@/lib/journal/use-evidence-source",()=>({useEvidenceSource:()=>({...state,timezone:"America/New_York"})}));
afterEach(()=>{cleanup();state.lang="ru";state.readiness.owner="guest";state.readiness.cloudActive=false;state.readiness.online=true;});
function seed(){state.snapshot={owner:"guest",generation:0,trades:[],weekPlans:[],plans:[{date:"2026-11-01",createdAt:"2026-11-01T12:00:00Z",updatedAt:"2026-11-01T12:00:00Z",bias:[],levels:[],events:[],checklist:[{text:"Check",done:false}],review:{rating:0,followedPlan:"yes",emotions:[],completedAt:"2026-11-01T12:00:00Z"}}]};}
const now=new Date("2026-11-02T02:00:00Z");
it.each(["ru","en"])("%s: known zero checklist and completed empty Review never imply preparation or weekly achievement",lang=>{
  seed();state.lang=lang;const t=(lang==="ru"?ru:en).profile.overviewV3;
  render(<OverviewPlan now={now}/>);
  expect(screen.getByTestId("overview-checklist").textContent).toBe(lang==="ru"?"0 из 1":"0 of 1");
  expect(screen.getByTestId("overview-preparation").textContent).toBe(t.unconfirmed);
  expect(screen.getByTestId("overview-review").textContent).toBe(t.completed);
  expect(screen.getByTestId("overview-review-fields").textContent).toContain(lang==="ru"?"0 из 6":"0 of 6");
  expect(screen.getByRole("link",{name:/→/}).getAttribute("href")).toBe("/journal?tab=plan&date=2026-11-01");
  expect(screen.getByTestId("overview-week").textContent).not.toContain("%");
  expect(screen.getByTestId("overview-plan").textContent).not.toMatch(/America\/|generation|epoch|sourceIds/);
});
it("does not display a previous owner's weekly data",()=>{seed();state.readiness.owner="account:B";render(<OverviewPlan now={now}/>);expect(screen.getByRole("status").textContent).toBe(ru.profile.overviewV3.loading);expect(screen.queryByTestId("overview-week")).toBeNull();});
it("labels an offline copy without fabricating a completed week",()=>{seed();state.readiness.cloudActive=true;state.readiness.online=false;render(<OverviewPlan now={now}/>);expect(screen.getByRole("status").textContent).toBe(ru.profile.journalEvidence.incomplete);expect(screen.getByTestId("overview-week").textContent).not.toContain("100%");});
