import { beforeEach, describe, expect, it } from "vitest";
import { INITIAL_GAME_STATE, abandonPersonalQuest, checkAndApplyDateResets, completePersonalQuest, createPersonalQuest, markPersonalQuestDay, migrateState, restartPersonalQuest, savePersonalQuestNote, setTradingDays, type GameState } from "./game";
import { addDaysToKey } from "./day-key";
import { AppStorage } from "./storage";
import { GAME_BACKUP_KEY } from "./game-context";
import { activeRuns, endDayOf, readPersonalRuns, runsInPlay, type PQRun } from "./personal-quests";
import { journeysOf } from "./personal-quest-days";

// DATA INTEGRITY FIX-02: invalid data is no permission to delete it. A stored run whose 30-day period leaves the calendar
// (start 9999-12-03) is kept exactly as saved through load, auto-save, reload, other changes and cloud copies; it takes
// no part in any calculation and earns nothing.
const KEY = "ayra_demo_v1";
const TODAY = "2026-12-14";
const START = "2026-11-10";
const now = (day = TODAY, hhmm = "10:00") => new Date(`${day}T${hhmm}:00.000Z`);
const REPORT = "Итог тридцати дней: что изменилось, что получилось, где сорвался и что делаю дальше — честно и по делу.";

const base = {
  questId: "pqq_held", category: "habits", verification: "self", title: "Old", goal: "g", dailyAction: "a", startState: "s", expectedResult: "e",
};
/** The run as an old version saved it: a mark, a note, a result, an unknown field, a malformed mark kept as is. */
const heldRaw = () => ({
  ...base, id: "pq_held_1", startDay: "9999-12-03", createdAt: "2026-01-01T08:00:00.000Z", status: "active",
  marks: [{ day: "9999-12-03", savedOn: "9999-12-03", at: "2026-01-01T19:00:00.000Z", source: "self" }, { day: 7 }],
  notes: [{ day: "9999-12-03", savedOn: "9999-12-03", at: "2026-01-01T19:00:00.000Z", text: "keep me" }],
  result: { rank: "gold", days: 30, at: "x" },
  futureField: { nested: [1, 2, 3] },
});
const okRun = (over: Partial<PQRun> = {}): PQRun => ({
  ...(base as Pick<PQRun, "questId" | "category" | "verification" | "title" | "goal" | "dailyAction" | "startState" | "expectedResult">),
  questId: "pqq_ok", id: "pq_ok_1", startDay: START, createdAt: `${START}T08:00:00.000Z`, status: "active",
  marks: Array.from({ length: 30 }, (_, i) => ({ day: addDaysToKey(START, i), savedOn: addDaysToKey(START, i), at: `${addDaysToKey(START, i)}T19:00:00.000Z`, source: "self" as const })),
  ...over,
});
const savedGame = () => ({
  ...INITIAL_GAME_STATE, name: "Trader", createdAt: "2026-01-01", lastQuestDate: TODAY, xp: 140, coins: 75, level: 4,
  profile: { ...INITIAL_GAME_STATE.profile, timezone: "UTC" }, personalRuns: [okRun({ startDay: "2026-12-01", marks: [] }), heldRaw()],
});
const heldIn = (raw: string | null) => (JSON.parse(raw!).personalRuns as unknown[]).find((r) => (r as { id: string }).id === "pq_held_1");
/** The app's load: the saved JSON through migrations and the day change (game-context parseSaved). */
const load = (day = TODAY) => checkAndApplyDateResets(JSON.parse(AppStorage.getItem(KEY)!), now(day));
/** The app's auto-save of a state. */
const save = (s: GameState) => AppStorage.setItem(KEY, JSON.stringify(s));
const economy = (s: GameState) => ({ xp: s.xp, coins: s.coins, level: s.level, ledger: s.personalLedger, ach: s.personalAchievements, chronicle: s.chronicle });

beforeEach(() => { localStorage.clear(); AppStorage.setUserId(null); });

describe("a stored run outside the calendar is kept, never deleted", () => {
  it("readPersonalRuns keeps it verbatim (all fields, unknown ones and malformed marks), valid runs as before", () => {
    const stored = [okRun(), heldRaw()];
    const read = readPersonalRuns(JSON.parse(JSON.stringify(stored)));
    expect(read).toHaveLength(2);
    expect(read[1]).toEqual(heldRaw());
    expect(read[0]).toEqual(okRun());
    expect(runsInPlay(read).map((r) => r.id)).toEqual(["pq_ok_1"]);
  });

  it("scenarios 1–7: load, auto-save, reload, another change, save and read again keep it; an old backup without it stays as it was", () => {
    // 1. the old run with a saved mark; 2. an existing old backup that does not contain it
    AppStorage.setItem(KEY, JSON.stringify(savedGame()));
    const backup = JSON.stringify({ ...savedGame(), personalRuns: [okRun({ startDay: "2026-12-01", marks: [] })] });
    AppStorage.setItem(GAME_BACKUP_KEY, backup);
    // 3. loading the game state
    const loaded = load();
    expect(loaded.personalRuns?.find((r) => r.id === "pq_held_1")).toEqual(heldRaw());
    // 4. the automatic save of the migrated state
    save(loaded);
    expect(heldIn(AppStorage.getItem(KEY))).toEqual(heldRaw());
    // 5. loading again
    const reloaded = load();
    expect(reloaded.personalRuns?.find((r) => r.id === "pq_held_1")).toEqual(heldRaw());
    // 6. an ordinary change of another part of the state (profile details, a mark of the valid run, a new run)
    let s = setTradingDays(reloaded, [1, 2, 3]);
    expect(s.tradingDays).toEqual([1, 2, 3]);
    const marked = markPersonalQuestDay(s, "pq_ok_1", now());
    expect(marked.ok).toBe(true);
    s = marked.state;
    const created = createPersonalQuest(s, { id: "pq_new_123", questId: "pqq_new_123", category: "learning", verification: "self", title: "New", goal: "g", dailyAction: "a", startState: "s", expectedResult: "e" } as never, now());
    expect(created.ok).toBe(true);
    s = created.state;
    expect(s.personalRuns?.find((r) => r.id === "pq_held_1")).toEqual(heldRaw());
    // 7. saving and reading again
    save(s);
    const final = load();
    expect(heldIn(AppStorage.getItem(KEY))).toEqual(heldRaw());
    expect(final.personalRuns?.map((r) => r.id)).toEqual(["pq_ok_1", "pq_held_1", "pq_new_123"]);
    expect(AppStorage.getItem(GAME_BACKUP_KEY)).toBe(backup);
    // nothing was paid for it at any step
    expect(economy(final)).toEqual(economy(loaded));
  });

  it("a cloud copy (the game state JSON) carries it unchanged both ways", () => {
    const cloud = JSON.parse(JSON.stringify(migrateState(savedGame())));
    expect(heldIn(JSON.stringify(cloud))).toEqual(heldRaw());
    expect(migrateState(cloud).personalRuns?.find((r) => r.id === "pq_held_1")).toEqual(heldRaw());
  });
});

describe("a held run takes no part in calculations and earns nothing", () => {
  const game = () => migrateState(savedGame());

  it("every action on it is refused as not found and leaves the state unchanged; no RangeError anywhere", () => {
    const s = game();
    for (const res of [
      markPersonalQuestDay(s, "pq_held_1", now()),
      savePersonalQuestNote(s, "pq_held_1", { day: TODAY, done: "x" } as never, now()),
      abandonPersonalQuest(s, "pq_held_1", now()),
      restartPersonalQuest(s, "pq_held_1", "pq_again_1", now()),
      completePersonalQuest(s, "pq_held_1", REPORT, null, now("9999-12-02")),
    ]) {
      expect(res.ok).toBe(false);
      expect(res.state.personalRuns?.find((r) => r.id === "pq_held_1")).toEqual(heldRaw());
      expect(economy(res.state)).toEqual(economy(s));
    }
  });

  it("the path view, its slots and journeys read only runs in play (the held run would throw a RangeError)", () => {
    const runs = game().personalRuns ?? [];
    expect(() => journeysOf(runs, TODAY, null, "UTC")).toThrow(RangeError);
    const inPlay = runsInPlay(runs);
    expect(() => journeysOf(inPlay, TODAY, null, "UTC")).not.toThrow();
    expect(activeRuns(inPlay, TODAY).map((r) => r.id)).toEqual(["pq_ok_1"]);
    expect(inPlay.map(endDayOf)).toEqual([addDaysToKey("2026-12-01", 29)]);
  });

  it("a held active run does not take a slot or its category; completing a valid run pays exactly as without it", () => {
    const withHeld = migrateState({ ...savedGame(), personalRuns: [okRun(), heldRaw()] });
    const without = migrateState({ ...savedGame(), personalRuns: [okRun()] });
    const day31 = now(addDaysToKey(START, 30));
    const a = completePersonalQuest(withHeld, "pq_ok_1", REPORT, null, day31);
    const b = completePersonalQuest(without, "pq_ok_1", REPORT, null, day31);
    expect(a.ok).toBe(true);
    expect(a.xp).toBe(b.xp);
    expect(economy(a.state)).toEqual(economy(b.state));
    expect(a.state.personalRuns?.find((r) => r.id === "pq_held_1")).toEqual(heldRaw());
    expect(a.state.personalLedger?.map((e) => e.runId)).toEqual(["pq_ok_1"]);
  });

  it("a new run cannot take the id of a held run", () => {
    const res = createPersonalQuest(game(), { ...base, id: "pq_held_1", questId: "pqq_other_1", category: "learning" } as never, now());
    expect(res.ok).toBe(false);
    expect(res.state.personalRuns?.filter((r) => r.id === "pq_held_1")).toEqual([heldRaw()]);
  });
});
