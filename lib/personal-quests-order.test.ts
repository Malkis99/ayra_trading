import { describe, expect, it } from "vitest";
import { INITIAL_GAME_STATE, abandonPersonalQuest, createPersonalQuest, markPersonalQuestDay, migrateState, restartPersonalQuest, type GameState } from "./game";
import { keepHeldRuns, runInCalendar, runsInPlay, type PQRun } from "./personal-quests";

// QUEST ORDER INTEGRITY: the list a quest operation returns keeps its order (the newest attempt of a quest first, the
// contract the path view reads); held runs (a period outside the calendar) stay as saved. Invariant:
// runsInPlay(keepHeldRuns(all, changed)) deep-equals changed, and the held runs of `all` come back unchanged, in order.
const TODAY = "2026-12-14";
const now = (hhmm = "10:00") => new Date(`${TODAY}T${hhmm}:00.000Z`);
const text = { goal: "g", dailyAction: "a", startState: "s", expectedResult: "e" };
const CATS = ["habits", "learning", "trading", "physical"] as const;

const held = (id: string): PQRun => ({
  id, questId: `pqq_${id}`, category: "habits", verification: "self", title: `Held ${id}`, ...text, startDay: "9999-12-03",
  createdAt: "2026-01-01T08:00:00.000Z", status: "active", marks: [{ day: "9999-12-03", savedOn: "9999-12-03", at: "x", source: "self" }],
  futureField: { id },
} as unknown as PQRun);
const game = (runs: PQRun[]): GameState =>
  migrateState({ ...INITIAL_GAME_STATE, createdAt: "2026-01-01", lastQuestDate: TODAY, profile: { ...INITIAL_GAME_STATE.profile, timezone: "UTC" }, personalRuns: runs });
const roundTrip = (s: GameState) => migrateState(JSON.parse(JSON.stringify(s)));
const heldOf = (runs: readonly PQRun[] | undefined) => (runs ?? []).filter((r) => !runInCalendar(r));
/** The newest attempt of a quest, as the path view finds it (PersonalPath RunHistory). */
const newest = (s: GameState, questId: string) => runsInPlay(s.personalRuns ?? []).find((r) => r.questId === questId);
const create = (s: GameState, id: string, questId: string, category: string) =>
  createPersonalQuest(s, { id, questId, category, verification: "self", title: `Quest ${questId}`, ...text } as never, now());

describe("Codex: held run, first attempt, restart, abandon the second, round trip, restart again", () => {
  for (const [where, place] of [["first", 0], ["last", 1]] as const) {
    it(`the new attempt restarts the second one, never the first (held run saved ${where})`, () => {
      const h = held("pq_held_1");
      // 1. a saved held run (start 9999-12-03); 2. an ordinary first attempt
      let s = create(game([h]), "pq_try_1", "pqq_q1", "learning").state;
      if (place === 1) s = { ...s, personalRuns: [...runsInPlay(s.personalRuns!), h] };
      s = abandonPersonalQuest(s, "pq_try_1", now("11:00")).state;
      // 3. restart
      const r2 = restartPersonalQuest(s, "pq_try_1", "pq_try_2", now("12:00"));
      expect(r2.ok).toBe(true);
      s = r2.state;
      expect(newest(s, "pqq_q1")?.id).toBe("pq_try_2");
      // 4. abandon the second attempt
      s = abandonPersonalQuest(s, "pq_try_2", now("13:00")).state;
      // 5. serialize and read again
      s = roundTrip(s);
      expect(newest(s, "pqq_q1")?.id).toBe("pq_try_2");
      // 6. restart again, from the newest attempt the view offers
      const target = newest(s, "pqq_q1")!;
      const r3 = restartPersonalQuest(s, target.id, "pq_try_3", now("14:00"));
      expect(r3.ok).toBe(true);
      s = roundTrip(r3.state);
      // 7. the new attempt points at the second one
      expect(s.personalRuns?.find((r) => r.id === "pq_try_3")?.restartOf).toBe("pq_try_2");
      expect(runsInPlay(s.personalRuns!).map((r) => r.id)).toEqual(["pq_try_3", "pq_try_2", "pq_try_1"]);
      expect(heldOf(s.personalRuns)).toEqual([h]);
    });
  }
});

/** A small deterministic generator (no dates, no randomness across runs). */
function rng(seed: number) {
  let x = seed >>> 0 || 1;
  return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

describe("keepHeldRuns: the order invariant", () => {
  const ok = (id: string): PQRun => ({ ...held(id), startDay: "2026-12-01", marks: [] } as PQRun);
  for (let seed = 1; seed <= 300; seed++) {
    it(`seed ${seed}: in-play order equals the changed list; held runs unchanged at any place`, () => {
      const rand = rng(seed);
      const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
      const all: PQRun[] = [];
      const n = Math.floor(rand() * 8);
      for (let i = 0; i < n; i++) all.splice(Math.floor(rand() * (all.length + 1)), 0, rand() < 0.4 ? held(`h${i}`) : ok(`r${i}`));
      const heldBefore = JSON.parse(JSON.stringify(heldOf(all)));
      // a change as the operations make it: map (edit), prepend (create, restart), or both, in any order
      let changed = runsInPlay(all).map((r) => (rand() < 0.3 ? { ...r, status: "abandoned" as const } : r));
      for (let k = Math.floor(rand() * 3); k > 0; k--) changed = pick([0, 1]) ? [ok(`new${seed}_${k}`), ...changed] : [...changed, ok(`new${seed}_${k}b`)];
      if (rand() < 0.2) changed = [...changed].reverse();
      const out = keepHeldRuns(all, changed);
      expect(runsInPlay(out)).toEqual(changed);
      expect(heldOf(out)).toEqual(heldBefore);
      expect(out).toHaveLength(changed.length + heldBefore.length);
      expect(new Set(out.map((r) => r.id)).size).toBe(out.length);
    });
  }

  it("held runs at the start, the middle and the end keep their places around unchanged neighbours", () => {
    const list = [held("h0"), ok("a"), held("h1"), ok("b"), held("h2")];
    expect(keepHeldRuns(list, runsInPlay(list)).map((r) => r.id)).toEqual(["h0", "a", "h1", "b", "h2"]);
    expect(keepHeldRuns(list, [ok("n"), ok("a"), ok("b")]).map((r) => r.id)).toEqual(["n", "h0", "a", "h1", "b", "h2"]);
  });
});

describe("ordinary quests behave the same with and without held runs", () => {
  for (let seed = 1; seed <= 60; seed++) {
    it(`seed ${seed}: a sequence of create, mark, abandon, restart and reloads gives the same in-play list`, () => {
      const rand = rng(seed * 7919);
      const helds = [held("pq_held_a"), held("pq_held_b"), held("pq_held_c")].slice(0, 1 + Math.floor(rand() * 3));
      const layout = Math.floor(rand() * 3); // held runs first, last or around a first run
      let plain = game([]);
      let mixed = game(layout === 1 ? [] : helds);
      let k = 0;
      for (let step = 0; step < 14; step++) {
        const op = Math.floor(rand() * 5);
        const runs = runsInPlay(plain.personalRuns ?? []);
        const any = runs.length ? runs[Math.floor(rand() * runs.length)] : null;
        const t = now(`${String(10 + Math.floor(step / 6)).padStart(2, "0")}:${String((step * 7) % 60).padStart(2, "0")}`);
        const q = Math.floor(rand() * 3);
        const apply = (s: GameState): { state: GameState; ok: boolean } => {
          if (op === 0 || !any) { return createPersonalQuest(s, { id: `pq_n_${seed}_${k}`, questId: `pqq_${q}_${k}`, category: CATS[q], verification: "self", title: "T", ...text } as never, t); }
          if (op === 1) return markPersonalQuestDay(s, any.id, t);
          if (op === 2) return abandonPersonalQuest(s, any.id, t);
          if (op === 3) return restartPersonalQuest(s, newest(s, any.questId)!.id, `pq_r_${seed}_${k}`, t);
          return { state: roundTrip(s), ok: true };
        };
        const a = apply(plain);
        const b = apply(mixed);
        k++;
        expect(b.ok).toBe(a.ok);
        plain = a.state;
        mixed = b.state;
        if (layout === 1 && step === 0) mixed = { ...mixed, personalRuns: [...(mixed.personalRuns ?? []), ...helds] };
        expect(runsInPlay(mixed.personalRuns ?? [])).toEqual(runsInPlay(plain.personalRuns ?? []));
        expect(heldOf(mixed.personalRuns)).toEqual(helds);
      }
      expect(runsInPlay(roundTrip(mixed).personalRuns ?? [])).toEqual(plain.personalRuns ?? []);
    });
  }
});
