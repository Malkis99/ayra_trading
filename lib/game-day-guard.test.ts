import { describe, it, expect } from "vitest";
import {
  INITIAL_GAME_STATE,
  acceptMission,
  checkAndApplyDateResets,
  claimDailyReward,
  completeQuest,
  createPersonalQuest,
  gameDayKey,
  isClockBehind,
  recordLoggedTrade,
  savedGameDayDamaged,
  type GameState,
} from "./game";
import { weekDays } from "./quests-view";
import { candidateSources } from "./missions";

// PLAN-SAFETY final hardening: a saved game day (lastQuestDate) that is not a calendar day, or that is so close to
// 9999-12-31 that the dates the game derives from it (tomorrow, its week, a personal-quest period) leave the supported
// range, is treated like the existing «clock moved back» state: no new day, no rewards, nothing saved is changed, and
// every calendar computation uses the real day. Valid saved days keep the rules they had.

const now = new Date("2026-12-14T10:00:00Z");
const started = (): GameState =>
  checkAndApplyDateResets({ ...INITIAL_GAME_STATE, createdAt: "2026-10-01", profile: { ...INITIAL_GAME_STATE.profile, timezone: "UTC" } } as GameState, new Date("2026-12-13T10:00:00Z"));
const withDay = (lastQuestDate: unknown) => ({ ...started(), xp: 50, coins: 40, currentStreak: 4, bestStreak: 6, streakShieldsAvailable: 1, lastQuestDate } as unknown as GameState);
const saved = (s: GameState) => JSON.stringify({ ...s, lastSeenAt: undefined });
const trade = { id: "t1", accountId: "acc", instrument: "US30", direction: "long", openedAt: "2026-12-14T09:00:00Z", verification: "unverified" };

describe("a damaged saved game day", () => {
  const damaged: unknown[] = ["9999-12-31", "9999-12-27", "9999-12-03", "zzzz", "2026-02-31", "2026-13-01", "10000-01-01", "2026-12-1", 20261214, {}];

  it("is recognised; valid days, empty and missing values are not", () => {
    for (const value of damaged) expect(savedGameDayDamaged({ lastQuestDate: value as string }), String(value)).toBe(true);
    for (const value of ["2026-12-13", "2026-12-14", "2026-12-15", "9999-12-02", "0000-01-01", "", undefined]) expect(savedGameDayDamaged({ lastQuestDate: value as string }), String(value)).toBe(false);
  });

  for (const value of damaged) {
    it(`${JSON.stringify(value)}: real day for calculations, no new day, no rewards, nothing saved changes`, () => {
      const s = withDay(value);
      expect(gameDayKey(s, now)).toBe("2026-12-14");
      expect(isClockBehind(s, now)).toBe(true);
      const reset = checkAndApplyDateResets(s, now);
      expect(saved(reset)).toBe(saved({ ...s, lastSeenAt: reset.lastSeenAt } as GameState));
      const day = gameDayKey(s, now);
      expect(weekDays(s, day)).toHaveLength(7);
      expect(() => candidateSources("m_plan_tomorrow", { plans: [], notes: [], trades: [], timezone: "UTC" } as never, day)).not.toThrow();
      const reward = claimDailyReward(s, now);
      expect(reward.claimedCoins).toBe(0);
      expect(reward.state.coins).toBe(s.coins);
      const quest = completeQuest(s, "q_walk", "q", "Physical", 30, 5, now).state;
      expect([quest.xp, quest.coins, quest.level]).toEqual([s.xp, s.coins, s.level]);
      const logged = recordLoggedTrade(s, trade as never, [], now);
      expect(logged.xpAwarded).toBe(0);
      expect(acceptMission(s, s.questDay?.core?.[0] ?? "m_x", now).ok).toBe(false);
      for (const after of [reward.state, quest, logged.state]) {
        expect(after.lastQuestDate).toEqual(value);
        expect([after.currentStreak, after.bestStreak, after.streakShieldsAvailable]).toEqual([4, 6, 1]);
        expect(after.dailyStats).toEqual(s.dailyStats);
        expect(after.questDays).toEqual(s.questDays);
      }
      expect(() => createPersonalQuest(s, { id: "p1", category: "physical", questId: "q1", title: "T", goal: "G", dailyAction: "D", startState: "", expectedResult: "", verification: "self" } as never, now)).not.toThrow();
    });
  }
});

describe("valid saved game days keep their rules", () => {
  it("the game day is the saved day when it is later than the clock day, else the clock day", () => {
    for (const [value, expected] of [["2026-12-13", "2026-12-14"], ["2026-12-14", "2026-12-14"], ["2026-12-15", "2026-12-15"], ["9999-12-02", "9999-12-02"], ["0000-01-01", "2026-12-14"], ["", "2026-12-14"]] as const) {
      expect(gameDayKey(withDay(value), now)).toBe(expected);
      expect(isClockBehind(withDay(value), now)).toBe(false);
    }
  });

  it("a past day closes as before (streak, shields, snapshot) and a new day starts", () => {
    const reset = checkAndApplyDateResets(withDay("2026-12-13"), now);
    expect(reset.lastQuestDate).toBe("2026-12-14");
    expect(reset.questDay?.day).toBe("2026-12-14");
    expect(reset.currentStreak).toBe(4); // a shield was spent for the empty day (a new week then renews the shields)
    expect(reset.dailyStats["2026-12-13"]?.shieldUsed).toBe(true);
    expect(reset.questDays?.some((d) => d.day === "2026-12-13")).toBe(true);
  });
});
