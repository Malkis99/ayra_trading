import { describe, expect, it } from "vitest";
import { activityCalendarPage, activityWindow, profileActivity } from "./profile-activity";
import type { DailyStatRecord } from "./stats";

const row = (quests: number, xp: number): DailyStatRecord => ({ totalQuestsCompleted: quests, xpGained: xp, coinsGained: 0, questsCompleted: {}, questsSkipped: 0, questsReplaced: 0, isRestDay: false, shieldUsed: false, rewardsClaimed: 0 });
describe("Profile saved activity presentation", () => {
  it("keeps known zero, missing and malformed observations distinct without mutating the source", () => {
    const records = { "2026-11-01": row(0, 0), "2026-10-31": row(2, NaN) }, before = JSON.stringify(records);
    const data = profileActivity(records, "7d", "America/New_York", "2026-11-02T02:00:00Z")!;
    expect(data.to).toBe("2026-11-01"); expect(data.quests).toEqual({value:2,known:2}); expect(data.xp).toEqual({value:0,known:1});
    const days = activityWindow(records, data.to, data.from, 3, "xp");
    expect(days.map(day=>day.value)).toEqual([null,null,0]); expect(JSON.stringify(records)).toBe(before);
  });
  it.each(["7d","30d","90d","all"] as const)("%s filters saved days, excludes future/invalid keys and never invents a completion rate", period => {
    const records = { "2026-11-01":row(2,40), "2026-09-01":row(1,20), "2027-01-01":row(99,999), "2026-02-30":row(99,999) };
    const data=profileActivity(records,period,"UTC","2026-11-02T12:00:00Z")!;
    expect(data.quests.value).toBe(period==="all"||period==="90d"?3:2);
    expect(profileActivity({},period,"UTC","2026-11-02T12:00:00Z")!.xp.value).toBeNull();
  });
  it("uses calendar periods across DST and preserves recorded day keys",()=>{
    const records={"2026-11-01":row(1,10),"2026-11-02":row(2,20)};
    expect(profileActivity(records,"7d","America/New_York","2026-11-02T02:00:00Z")!.quests.value).toBe(1);
    expect(profileActivity(records,"7d","Asia/Tbilisi","2026-11-02T02:00:00Z")!.quests.value).toBe(3);
    expect(profileActivity(records,"7d","bad/zone","2026-11-02T02:00:00Z")).toBeNull();
    expect(profileActivity(records,"all","UTC","invalid")).toBeNull();
  });
});


describe("Activity calendar paging and intensity (read-only)", () => {
  it.each(["7d", "30d", "90d", "all"] as const)("%s never invents values and pages cover exactly the calendar range", period => {
    const records = { "2026-09-01": row(0, 0), "2026-12-04": row(2, 40), "2027-01-01": row(99, 999) };
    const original = JSON.stringify(records), data = profileActivity(records, period, "UTC", "2026-12-05T12:00:00Z")!;
    const size = period === "7d" ? 7 : period === "30d" ? 30 : 28;
    const first = activityCalendarPage(records, data, "quests", 0, size), all = [];
    for (let page = 0; page < first.pageCount; page++) all.push(...activityCalendarPage(records, data, "quests", page, size).days);
    expect(all).toHaveLength(first.totalDays); expect(new Set(all.map(day => day.date)).size).toBe(all.length);
    expect(all.some(day => day.date > "2026-12-05")).toBe(false);
    expect(all.find(day => day.date === "2026-12-04")).toMatchObject({ value: 2, level: 3 });
    expect(all.find(day => day.date === "2026-12-05")).toMatchObject({ value: null, level: null });
    if (period === "all") expect(all.find(day => day.date === "2026-09-01")).toMatchObject({value:0,level:0});
    expect(JSON.stringify(records)).toBe(original);
  });
  it("uses numeric values for relative levels and keeps missing, zero and an invalid metric distinct", () => {
    const records = {"2026-12-01":row(1,NaN),"2026-12-02":row(2,20),"2026-12-03":row(3,60),"2026-12-04":row(0,0)};
    const data = profileActivity(records,"7d","UTC","2026-12-05T12:00:00Z")!;
    const quests=activityCalendarPage(records,data,"quests",0,7).days;
    expect(quests.slice(-5).map(day=>day.level)).toEqual([1,2,3,0,null]);
    const xp=activityCalendarPage(records,data,"xp",0,7).days;
    expect(xp.slice(-5).map(day=>day.value)).toEqual([null,20,60,0,null]);
    expect(activityCalendarPage(records,data,"xp",99,7).page).toBe(0);
  });
  it("empty finite periods retain honest unknown days; all-time has no invented start", () => {
    const data=profileActivity({},"7d","UTC","2026-12-05T12:00:00Z")!;
    expect(activityCalendarPage({},data,"quests",0,7).days.map(day=>day.value)).toEqual(Array(7).fill(null));
    expect(activityCalendarPage({},profileActivity({},"all","UTC","2026-12-05T12:00:00Z")!,"quests",0,28).days).toEqual([]);
  });
  it.each(["2026-03-09T03:30:00Z", "2026-11-02T04:30:00Z"])("DST %s has seven distinct civil days with the profile boundary", asOf => {
    for (const timezone of ["America/New_York","Asia/Tbilisi","Pacific/Honolulu"]) {
      const data=profileActivity({},"7d",timezone,asOf)!,days=activityCalendarPage({},data,"quests",0,7).days;
      expect(days).toHaveLength(7);expect(new Set(days.map(day=>day.date)).size).toBe(7);
      expect(days[0].date).toBe(data.from);expect(days[6].date).toBe(data.to);
    }
  });
});
