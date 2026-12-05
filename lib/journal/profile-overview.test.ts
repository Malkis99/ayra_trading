import { describe, expect, it } from "vitest";
import { profileOverviewPlan } from "./profile-overview";
import { profileJournalEvidence } from "./profile-evidence";
import type { EvidenceReadiness, JournalEvidenceSnapshot } from "./evidence-context";
import type { TradingPlan, WeekPlan } from "./types";

const now = "2026-11-02T02:00:00Z", at = "2026-11-01T12:00:00Z", date = "2026-11-01";
const ready: EvidenceReadiness = { owner:"guest", generation:0, ready:true, ownerReady:true, profileReady:true, cloudFlagKnown:true,
  cloudActive:false, cloudSettled:true, online:true, cloudStatus:{state:"local",pending:0,blocked:0,conflicts:0} };
const day = (over: Partial<TradingPlan> = {}): TradingPlan => ({ date, bias:[],levels:[],events:[],checklist:[],createdAt:at,updatedAt:at,...over });
const week = (over: Partial<WeekPlan> = {}): WeekPlan => ({ weekStartDate:"2026-10-26",goals:["Keep a plan"],createdAt:at,updatedAt:at,...over });
const source = (): JournalEvidenceSnapshot => ({owner:"guest",generation:0,trades:[],plans:[],weekPlans:[]});
const view = (s:JournalEvidenceSnapshot, r=ready, zone="America/New_York") => profileOverviewPlan(s,r,zone,now)!;

describe("Overview reuses Plan Facts 1.1 without inventing progress", () => {
  it("keeps no plan, unknown preparation, and absent weekly data distinct from known zero", () => {
    const s=source(), data=view(s);
    expect(data.today.exists.value).toBe(false);
    expect(data.today.preparationConfirmed.value).toBeNull();
    expect(data.today.reviewCompleted.value).toBeNull();
    expect(data.weekKnown).toBe(true); expect(data.weekExists).toBe(false);
    expect(data.weekly.plannedDays).toBe(0);
    delete s.weekPlans; expect(view(s).weekKnown).toBe(false);
    s.plans=[day({checklist:[{text:"Check",done:false}]})];
    expect(view(s).today.checklist.value).toEqual({done:0,total:1});
  });
  it("keeps completion, self-reported preparation and Review content separate", () => {
    const s=source(); s.plans=[day({prepConfirmedAt:at,review:{rating:0,followedPlan:"yes",emotions:[],completedAt:at}})];
    const data=view(s);
    expect(data.today.preparationConfirmed.evidence).toBe("self_reported");
    expect(data.today.reviewCompleted.value).toBe(true);
    expect(data.today.reviewCompleteness.coverage.assessed).toBe(0);
    expect(data.today.selfAssessment.value).toBeNull();
  });
  it("never turns weekly goals or a summary into completed goals", () => {
    const s=source();s.weekPlans=[week({goals:["One","Two"],focus:"Risk",summary:"Review"})];s.plans=[day({prepConfirmedAt:at})];
    const data=view(s);expect(data.weekExists).toBe(true);
    expect(data.weekDetails).toMatchObject({goals:2,focusFilled:true,summaryFilled:true,goalAchievement:"unknown"});
    expect(data.weekly).toMatchObject({plannedDays:1,confirmedPreparationDays:1,completedReviewDays:0});
  });
  it("uses profile timezone at DST and Sunday/Monday boundaries", () => {
    const s=source();s.weekPlans=[week(),week({weekStartDate:"2026-11-02"})];
    expect(view(s)).toMatchObject({date:"2026-11-01",monday:"2026-10-26",weekExists:true});
    expect(view(s,ready,"UTC")).toMatchObject({date:"2026-11-02",monday:"2026-11-02",weekExists:true});
    expect(profileOverviewPlan(s,ready,"invalid/zone",now)).toBeNull();
  });
  it.each([ {owner:"account:B"}, {generation:1}, {ownerReady:false}, {profileReady:false}, {ready:false}, {cloudFlagKnown:false} ])("refuses an unconfirmed context %j", patch => {
    expect(profileOverviewPlan(source(),{...ready,...patch},"UTC",now)).toBeNull();
  });
  it("excludes future and deleted plans and does not call pending cloud totals complete", () => {
    const s=source();s.plans=[day({date:"2026-11-02"}),day({deletedAt:at})];s.weekPlans=[week({deletedAt:at})];
    expect(view(s).weekly.plannedDays).toBe(0);expect(view(s).weekExists).toBe(false);
    expect(view(s,{...ready,cloudActive:true,online:false}).status).toBe("partial");
  });
  it("is pure and leaves existing financial projections unchanged", () => {
    const s=source();s.plans=[day({firstSavedAt:at})];s.weekPlans=[week()];
    const before=JSON.stringify(s), finance=profileJournalEvidence(s,ready,"30d","America/New_York",now);
    view(s);expect(JSON.stringify(s)).toBe(before);
    expect(profileJournalEvidence(s,ready,"30d","America/New_York",now)).toEqual(finance);
  });
});
