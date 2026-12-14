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
  migrateState,
  restartPersonalQuest,
  markPersonalQuestDay,
  completePersonalQuest,
  recordLoggedTrade,
  savedGameDayDamaged,
  type GameState,
} from "./game";
import { weekDays } from "./quests-view";
import { candidateSources } from "./missions";
import { createRun, endDayOf, readPersonalRuns, restartRun, PQ_PERIOD_DAYS } from "./personal-quests";
import { LAST_GAME_DAY, LAST_QUEST_START_DAY } from "./game-calendar";
import { addDaysToKey } from "./day-key";
import { historyMap } from "./history-view";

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
  const damaged: unknown[] = ["9999-12-31", "9999-12-27", "9999-12-03", "0000-01-01", "0000-12-31", "zzzz", "2026-02-31", "2026-13-01", "10000-01-01", "2026-12-1", 20261214, {}];

  it("is recognised; valid days, empty and missing values are not", () => {
    for (const value of damaged) expect(savedGameDayDamaged({ lastQuestDate: value as string }), String(value)).toBe(true);
    for (const value of ["2026-12-13", "2026-12-14", "2026-12-15", "9999-12-02", "0001-01-01", "", undefined]) expect(savedGameDayDamaged({ lastQuestDate: value as string }), String(value)).toBe(false);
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
    for (const [value, expected] of [["2026-12-13", "2026-12-14"], ["2026-12-14", "2026-12-14"], ["2026-12-15", "2026-12-15"], ["9999-12-02", "9999-12-02"], ["0001-01-01", "2026-12-14"], ["", "2026-12-14"]] as const) {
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

// PLAN-SAFETY atomic state: a day that cannot be a game day is never written, and a personal quest is created only when
// its whole period fits the range, so every successful write survives serialization and the read contract.
describe("game day and personal quest creation at the edges of the range", () => {
  const input = { id: "pq_new_1", category: "physical", questId: "q_walk1", title: "Walk", goal: "Move", dailyAction: "Walk 20 min", startState: "Little", expectedResult: "Habit", verification: "self" } as const;
  const at = (iso: string) => new Date(`${iso}T12:00:00Z`);
  const onDay = (lastQuestDate: string) => ({ ...withDay(lastQuestDate), lastSeenAt: undefined, personalRuns: [] } as unknown as GameState);
  const reread = (s: GameState) => migrateState(JSON.parse(JSON.stringify(s)));

  it("Codex: saved 9999-12-02, clock 9999-12-03 — no unusable day is written, creation is refused, nothing changes", () => {
    const s = onDay("9999-12-02");
    const before = JSON.stringify(s);
    expect(isClockBehind(s, at("9999-12-03"))).toBe(true);
    expect(gameDayKey(s, at("9999-12-03"))).toBe("9999-12-02");
    const reset = checkAndApplyDateResets(s, at("9999-12-03"));
    expect(reset.lastQuestDate).toBe("9999-12-02");
    expect(savedGameDayDamaged(reset)).toBe(false);
    const created = createPersonalQuest(s, input, at("9999-12-03"));
    expect(created).toMatchObject({ ok: false, reason: "outOfRange" });
    expect(JSON.stringify(created.state)).toBe(before);
    const abandoned = { ...s, personalRuns: [{ ...input, id: "pq_old_1", startDay: "9999-11-01", createdAt: "x", marks: [], status: "abandoned" }] } as unknown as GameState;
    const restarted = restartPersonalQuest(abandoned, "pq_old_1", "pq_new_2", at("9999-12-03"));
    expect(restarted).toMatchObject({ ok: false, reason: "outOfRange" });
    expect(JSON.stringify(restarted.state)).toBe(JSON.stringify(abandoned));
    expect(JSON.stringify(s)).toBe(before);
  });

  it("the run contract: createRun and restartRun refuse a period that leaves the range; a fitting one round-trips", () => {
    const last = LAST_QUEST_START_DAY;
    for (const today of ["9999-11-03", "9999-12-02", "9999-12-03", "9999-12-31", "10000-01-01", "2026-02-31", "zzzz", "0000-12-31"]) {
      expect(createRun([], input, today, "t")).toEqual({ failure: "outOfRange" });
    }
    const ok = createRun([], input, last, "t");
    expect("run" in ok && ok.run.startDay).toBe(last);
    const runs = "runs" in ok ? ok.runs : [];
    expect(readPersonalRuns(JSON.parse(JSON.stringify(runs))).map((r) => r.id)).toEqual([input.id]);
    expect(endDayOf(runs[0])).toBe("9999-12-01");
    const old = [{ ...runs[0], id: "pq_old_1", status: "abandoned" as const }];
    expect(restartRun(old, "pq_old_1", "pq_new_2", "9999-11-03", "t")).toEqual({ failure: "outOfRange" });
    expect("run" in restartRun(old, "pq_old_1", "pq_new_2", last, "t")).toBe(true);
    expect(PQ_PERIOD_DAYS).toBe(30);
  });

  it("every successful reset and creation survives serialization and the read contract, clock at and past both edges", () => {
    const clocks = ["0001-01-01", "0001-01-02", "2026-12-14", "9999-12-01", "9999-12-02", "9999-12-03", "9999-12-31"];
    const saved = ["", "0001-01-01", "2026-12-13", "2026-12-15", "9999-12-01", "9999-12-02"];
    for (const clock of clocks) for (const day of saved) {
      const s = onDay(day), now = at(clock);
      const reset = checkAndApplyDateResets(s, now);
      expect(savedGameDayDamaged(reset), `${day} @ ${clock}`).toBe(false);
      expect(reread(reset).lastQuestDate).toBe(reset.lastQuestDate);
      const gd = gameDayKey(reset, now);
      expect(() => [weekDays(reset, gd), historyMap(reset, gd), candidateSources("m_plan_tomorrow", { plans: [], notes: [], trades: [], timezone: "UTC" } as never, gd)]).not.toThrow();
      const created = createPersonalQuest(s, input, now);
      if (created.ok) {
        const back = reread(created.state).personalRuns ?? [];
        expect(back.map((r) => r.id), `${day} @ ${clock}`).toContain(input.id);
        expect(() => endDayOf(back[0])).not.toThrow();
      } else {
        expect(created.reason).toBe("outOfRange");
        expect(JSON.stringify(created.state)).toBe(JSON.stringify(s));
      }
    }
  });
});

// FIX-02: the start contract is derived from the quest's own life: 30 days of marks, then the report and completion from
// day 31 (startDay + 30). Every one of those days must be a game day, so the last start is LAST_GAME_DAY - 30.
describe("a personal quest can always be lived to the end", () => {
  const self = { id: "pq_life_1", category: "physical", questId: "q_life1", title: "Walk", goal: "Move", dailyAction: "Walk 20 min", startState: "Little", expectedResult: "Habit", verification: "self" } as const;
  const report = "Итог тридцати дней: что изменилось, что получилось, где сорвался и что делаю дальше — честно и по делу.";
  const noon = (key: string) => new Date(`${key}T12:00:00Z`);
  const fresh = (start: string) => ({ ...checkAndApplyDateResets({ ...INITIAL_GAME_STATE, createdAt: "2026-01-01", profile: { ...INITIAL_GAME_STATE.profile, timezone: "UTC" } } as GameState, noon(addDaysToKey(start, -1))), lastSeenAt: undefined, personalRuns: [] } as unknown as GameState);
  const reread = (s: GameState) => migrateState(JSON.parse(JSON.stringify(s)));

  it("the boundary is exact: the report day of the last start is the last game day", () => {
    expect(LAST_GAME_DAY).toBe("9999-12-02");
    expect(LAST_QUEST_START_DAY).toBe("9999-11-02");
    expect(addDaysToKey(LAST_QUEST_START_DAY, PQ_PERIOD_DAYS)).toBe(LAST_GAME_DAY);
  });

  it("create and restart: the last start day succeeds, the next day is refused without any change", () => {
    const ok = createPersonalQuest(fresh(LAST_QUEST_START_DAY), self, noon(LAST_QUEST_START_DAY));
    expect(ok.ok).toBe(true);
    for (const day of ["9999-11-03", "9999-12-02"]) {
      const s = fresh(day), before = JSON.stringify(s);
      const res = createPersonalQuest(s, self, noon(day));
      expect(res).toMatchObject({ ok: false, reason: "outOfRange" });
      expect(JSON.stringify(res.state)).toBe(before);
      const abandoned = { ...s, personalRuns: [{ ...self, id: "pq_old_1", startDay: "9999-10-01", createdAt: "x", marks: [], status: "abandoned" }] } as unknown as GameState;
      const again = restartPersonalQuest(abandoned, "pq_old_1", "pq_new_2", noon(day));
      expect(again).toMatchObject({ ok: false, reason: "outOfRange" });
      expect(JSON.stringify(again.state)).toBe(JSON.stringify(abandoned));
    }
    const abandoned = { ...fresh(LAST_QUEST_START_DAY), personalRuns: [{ ...self, id: "pq_old_1", startDay: "9999-10-01", createdAt: "x", marks: [], status: "abandoned" }] } as unknown as GameState;
    expect(restartPersonalQuest(abandoned, "pq_old_1", "pq_new_2", noon(LAST_QUEST_START_DAY)).ok).toBe(true);
  });

  /** The whole life of a self-report quest: start, 30 daily marks (each saved and read back), report and completion. */
  function live(start: string) {
    let s = createPersonalQuest(fresh(start), self, noon(start)).state;
    for (let i = 0; i < PQ_PERIOD_DAYS; i++) {
      const day = addDaysToKey(start, i);
      const marked = markPersonalQuestDay(s, self.id, noon(day));
      expect(marked.ok, `mark ${day}`).toBe(true);
      s = reread(marked.state);
      expect(s.personalRuns?.[0]?.marks).toHaveLength(i + 1);
    }
    const reportDay = addDaysToKey(start, PQ_PERIOD_DAYS);
    const done = completePersonalQuest(s, self.id, report, null, noon(reportDay));
    expect(done.ok, `complete ${reportDay}: ${done.reason}`).toBe(true);
    const back = reread(done.state);
    expect(back.personalRuns?.[0]?.status).toBe("completed");
    return { before: fresh(start), after: back, done };
  }

  it("a quest started on the last start day is marked every day, completed with its report and survives re-reading", () => {
    const { after } = live(LAST_QUEST_START_DAY);
    expect(after.lastQuestDate).toBe(LAST_GAME_DAY);
  });

  it("XP, Coins, level and rank of the full life are the same as on an ordinary date", () => {
    const edge = live(LAST_QUEST_START_DAY), usual = live("2026-11-02");
    const gain = (r: ReturnType<typeof live>) => ({ xp: r.done.xp, level: r.after.level - r.before.level, coins: r.after.coins - r.before.coins, rank: r.done.result?.rank, days: r.done.result?.days });
    expect(gain(edge)).toEqual(gain(usual));
    expect(gain(usual).rank).not.toBeNull();
  });
});

