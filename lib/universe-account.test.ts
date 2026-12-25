import { describe, expect, it } from "vitest";
import { INITIAL_GAME_STATE, xpForNextLevel } from "@/lib/game";
import { buildUniverseAccount, readSceneMessage, UNIVERSE_STAT_ORDER } from "./universe-account";

describe("buildUniverseAccount", () => {
  const account = buildUniverseAccount({
    nickname: "MALKIS",
    title: "Strategist",
    state: { ...INITIAL_GAME_STATE, level: 5, xp: 120, currentStreak: 4 },
    tradesCount: 12,
  });

  it("carries the account's own level, XP and figures", () => {
    expect(account).toMatchObject({ name: "MALKIS", title: "Strategist", level: 5, xp: 120, xpNext: xpForNextLevel(5), figures: [12, 0, 4] });
  });

  it("gives the eight characteristics with a part between 0 and 1", () => {
    expect(account.stats).toHaveLength(UNIVERSE_STAT_ORDER.length);
    for (const s of account.stats) {
      expect(s.level).toBeGreaterThanOrEqual(1);
      expect(s.part).toBeGreaterThanOrEqual(0);
      expect(s.part).toBeLessThanOrEqual(1);
    }
  });

  it("sends nothing but what the passport shows", () => {
    expect(Object.keys(account).sort()).toEqual(["figures", "level", "name", "stats", "title", "xp", "xpNext"]);
  });
});

describe("readSceneMessage", () => {
  it("accepts the known messages only", () => {
    const known = ["ready", "shown", "login", "exit", "warp", "enter", "opening", "done"];
    expect(known.map((ayra) => readSceneMessage({ ayra }))).toEqual(known);
    for (const bad of [null, undefined, "login", 1, {}, { ayra: "account" }, { ayra: "reveal" }, { ayra: 1 }]) expect(readSceneMessage(bad)).toBeNull();
  });
});
