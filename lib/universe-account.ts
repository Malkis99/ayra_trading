import type { GameState } from "@/lib/game";
import { xpForNextLevel } from "@/lib/game";
import { calculateStats, type StatKey } from "@/lib/stats";

/** The order of the characteristics on the scene's passport (public/universe-scene/data.js, STATS). */
export const UNIVERSE_STAT_ORDER: readonly StatKey[] = [
  "discipline",
  "trading",
  "intelligence",
  "focus",
  "psychology",
  "knowledge",
  "endurance",
  "strength",
];

/** What the 3D scene learns about the signed-in person: only what the passport shows, no e-mail, ids or tokens. */
export interface UniverseAccount {
  name: string;
  title: string;
  level: number;
  xp: number;
  xpNext: number;
  /** level of the characteristic and the part of the way to its next level (0…1) */
  stats: { level: number; part: number }[];
  /** trades in the journal, finished quests, days in the current streak */
  figures: [number, number, number];
}

type UniverseGameState = Pick<GameState, "level" | "xp" | "history" | "currentStreak">;

export function buildUniverseAccount(input: { nickname: string; title: string; state: UniverseGameState; tradesCount: number }): UniverseAccount {
  const { nickname, title, state, tradesCount } = input;
  const stats = calculateStats(state);
  return {
    name: nickname,
    title,
    level: state.level,
    xp: state.xp,
    xpNext: xpForNextLevel(state.level),
    stats: UNIVERSE_STAT_ORDER.map((key) => ({
      level: stats[key].level,
      part: stats[key].nextLevelXp > 0 ? Math.min(1, stats[key].currentLevelXp / stats[key].nextLevelXp) : 0,
    })),
    figures: [tradesCount, state.history.length, state.currentStreak],
  };
}

/**
 * Messages the scene sends to the page. Anything else is ignored. "shown": the first picture is on screen.
 * The flight into a world: "warp" (the portal opens), "enter" (the tunnel covers the whole screen, the page may change),
 * "opening" (the way out opens, the site is visible through it), "done" (the scene is no longer needed).
 */
const SCENE_MESSAGES = ["ready", "shown", "login", "exit", "warp", "enter", "opening", "done", "card", "nocard"] as const;
export type SceneMessage = (typeof SCENE_MESSAGES)[number];

export function readSceneMessage(data: unknown): SceneMessage | null {
  if (typeof data !== "object" || data === null) return null;
  const type = (data as { ayra?: unknown }).ayra;
  return SCENE_MESSAGES.find((known) => known === type) ?? null;
}
