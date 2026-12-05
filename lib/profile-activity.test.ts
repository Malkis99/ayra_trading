import { describe, expect, it } from "vitest";
import { activityWindow, profileActivity } from "./profile-activity";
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
