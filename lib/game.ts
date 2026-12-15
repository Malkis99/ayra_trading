import type { ProfileDetails } from "./profile";
import { GAME_CONFIG } from "./game-config";
import { dayKeyInZone, mondayOfKey } from "./day-key";
import { FIRST_GAME_DAY, LAST_GAME_DAY, isGameDay } from "./game-calendar";
import { APP_CLOSED_QUESTS, JOURNAL_CONFIRMED, getTodaysQuests, pickReplacement, questById } from "./quests";
import {
  composeSwitchedSet,
  defaultModeFor,
  generateDaySet,
  legacyDaySet,
  poolForMode,
  QUEST_CATALOG,
  studyFirstFor,
  type DayMode,
  type BossId,
  type DaySet,
  type WeekChallenge,
} from "./quest-engine";
import { readWeekTrophies, trophiesFromWeeks, trophyFor, withWeekTrophy, type WeekTrophy } from "./week-trophies";
import { abandonRun, completeRun, createRun, keepHeldRuns, markSelfDay, readAchievements, readLedger, readPersonalRuns, restartRun, runInCalendar, runsInPlay, saveDayNote, withAchievement, type AbandonFailure, type CompleteFailure, type MarkFailure, type NoteFailure, type PQAchievements, type PQCategoryId, type PQLedgerEntry, type PQRank, type PQNoteField, type PQResult, type PQRun, type PQStartInput, type RestartFailure, type StartFailure } from "./personal-quests";
import { allocateAppMarks, journalRecordCheck } from "./personal-quest-days";
import { MAX_CORE_MISSIONS_PER_DAY, MISSION_IDS, candidateSources, checkMissions, explainMission, isMissionId, type MissionCheck, type MissionData, type MissionId, type MissionLedger, type MissionReason } from "./missions";
import {
  addDaySnapshot,
  addWeekSnapshot,
  buildDaySnapshot,
  buildWeekSnapshot,
  readDaySnapshots,
  readWeekSnapshots,
  pruneWeekSnapshots,
  startTracking,
  trackModeChange,
  trackReplacement,
  withBossResult,
  type DaySnapshot,
  type WeekSnapshot,
} from "./day-snapshots";
import { ITEMS } from "./items";
import { TITLES_CATALOG } from "./titles";
import {
  transliterateNickname,
  isValidLatinNickname,
  recordDailyStatEvent,
  DailyStatRecord,
} from "./stats";
import {
  AvatarAppearance,
  DEFAULT_AVATAR_APPEARANCE,
  validateAvatarAppearance,
} from "./avatar";
import {
  OnboardingState,
  INITIAL_ONBOARDING_STATE,
} from "./awakening";

export const DAILY_REWARDS = GAME_CONFIG.DAILY_REWARD_VALUES;
export const QUEST_XP = GAME_CONFIG.QUEST_XP;
export const QUEST_COINS = GAME_CONFIG.QUEST_COINS;

export type ChronicleEventType =
  | { type: "characterCreated" }
  | { type: "questDone"; title: string; xp: number }
  | { type: "levelUp"; level: number }
  | { type: "dailyReward"; coins: number }
  | { type: "planChanged"; plan: "Free" | "Pro" | "Elite" }
  | { type: "itemEquipped"; itemId: number; name?: string }
  | { type: "itemUnequipped"; slot: string; itemId?: number }
  | { type: "titleSelected"; titleId: string }
  | { type: "titleUnlocked"; titleId: string }
  | { type: "achievementUnlocked"; achievementId: string; title?: string }
  | { type: "postPublished" }
  | { type: "profileUpdated" }
  | { type: "legacy"; text: string }
  /** One-time reward for the first action of a kind on this account (docs/economy-coins-plan.md). */
  | { type: "firstAction"; kind: FirstActionKind; coins: number; xp: number }
  /** A won week challenge (QH-7): a trophy, no XP or Coins. */
  | { type: "weekTrophy"; boss: BossId; week: string }
  /** A completed personal path (QH-8.5): its category, rank, confirmed days and the XP actually paid (once per run). */
  | { type: "personalPath"; runId: string; category: PQCategoryId; rank: PQRank | null; days: number; xp: number };

export type FirstActionKind = keyof typeof GAME_CONFIG.FIRST_ACTION_REWARDS;

export type ChronicleEntry = ChronicleEventType | string;

export interface CustomGoal {
  id: string;
  title: string;
  category: string;
  createdAt: string;
}

export interface StatSnapshot {
  date: string; // YYYY-MM-DD
  values: Record<string, number>;
}

export interface ProfileState {
  appearance: AvatarAppearance;
  minorMode: boolean;
  timezone: string;
}

export interface GameState {
  name: string;
  bio: string | null;
  path: string;
  level: number;
  xp: number;
  coins: number;
  createdAt: string; // ISO YYYY-MM-DD
  completedQuestsToday: Record<string, boolean>;
  passedQuestsToday: Record<string, boolean>;
  replacementsUsedToday: number;
  /** Replaced quest id → the quest shown instead of it today (reset with the day). */
  questReplacements?: Record<string, string>;
  lastQuestDate: string; // YYYY-MM-DD, the game day (account time zone)
  weeklyQuestCount: number;
  lastWeeklyResetDate: string; // YYYY-MM-DD of Monday
  dailyRewardIndex: number; // 0..6
  lastRewardClaimDate: string; // YYYY-MM-DD
  plan: "Free" | "Pro" | "Elite";
  equipment: Record<string, number>;
  frame: number;
  title: number; // legacy title id
  unlockedTitles: string[];
  selectedTitle: string;
  background: number;
  loadouts: Record<string, Record<string, number>>;
  activeLoadout: string;
  itemsEquippedCount: number;
  achievements: Record<string, boolean>;
  rewardedScreenshotHashes?: string[];
  posts: string[];
  chronicle: ChronicleEntry[];
  currentStreak: number;
  bestStreak: number;
  streakShieldsAvailable: number;
  lastShieldResetDate: string; // YYYY-MM-DD of Monday
  isRestDay: boolean;
  history: Array<{
    questId: string;
    questTitle: string;
    category: string;
    xp: number;
    coins: number;
    completedAt: string; // game day YYYY-MM-DD
    /** Exact time (ISO); older entries have only the day. */
    at?: string;
  }>;
  customGoals: CustomGoal[];
  statSnapshots: StatSnapshot[];
  dailyStats: Record<string, DailyStatRecord>;
  onboarding: OnboardingState;
  profile: ProfileState;
  aiConsent: boolean;
  /** Optional profile fields (country, socials, …) kept locally until cloud sync. */
  profileDetails?: ProfileDetails;
  /** Latest time this device has seen (ms): the clock moved back → no rewards until real time catches up. */
  lastSeenAt?: number;
  /** First actions already rewarded on this device (kind → ISO time). */
  firstActions?: Partial<Record<FirstActionKind, string>>;
  /** Coins earned on this device, newest first (the «Coins» tab). Kept since `coinLogSince`: earlier coins are only in the balance. */
  coinLog?: CoinLogEntry[];
  /** When this device started keeping the coin history (ISO). */
  coinLogSince?: string;
  /** The day's quest set, generated once per game day (Q2, lib/quest-engine.ts). */
  questDay?: DaySet;
  /**
   * The game day of the journal's earliest live trade (null: the journal has no trades), reported by the journal when it
   * is read (recordJournalTrades). It decides the first study mission of a new day (catalog 3). Absent until reported.
   */
  journalFirstTradeDay?: string | null;
  /**
   * Which record confirmed each mission of the game day (QH-6.4, lib/missions.ts): one record pays one mission, a mission
   * is paid once, never more than three a day. Kept for the day it names; another day starts empty.
   */
  missionLedger?: MissionLedger;
  /**
   * The missions the person accepted on the game day it names (QH-6.6), with the time of acceptance. Only an accepted
   * mission can be verified and paid; accepting gives nothing. Another day starts empty.
   */
  questAccepted?: { day: string; at: Partial<Record<MissionId, string>> };
  /** The week challenge, chosen once per week (Q2; no rewards yet). */
  questWeek?: WeekChallenge;
  /** Closed game days as they were (QH-3, lib/day-snapshots.ts): written once at the day change, read-only, newest first. */
  questDays?: DaySnapshot[];
  /** Closed weeks (QH-3): written once at the week change, the challenge result once in the next week; no rewards. */
  questWeeks?: WeekSnapshot[];
  /** Won week challenges (QH-7, lib/week-trophies.ts): one per week, never pruned or changed, newest first; no rewards. */
  weekTrophies?: WeekTrophy[];
  /** Trading days, 0 = Monday … 6 = Sunday (empty or missing: every day). A change applies to the next generated day. */
  tradingDays?: number[];
  /**
   * Personal quests «My path» (QH-8.2, lib/personal-quests.ts): every run ever started, newest first — active, abandoned
   * and (from QH-8.4) completed. Never pruned: it is the history. Kept on this device until Q4; gives nothing yet.
   */
  personalRuns?: PQRun[];
  /** Completed personal quests (QH-8.4), one entry per run, never changed: the rank and days, at 0 XP (no rewards yet). */
  personalLedger?: PQLedgerEntry[];
  /** The best rank of each category achievement (QH-8.4): raised by a better run, never lowered or duplicated. */
  personalAchievements?: PQAchievements;
  /** Grows with every saved change: the freshest copy wins between tabs (lib/game-store.ts). */
  rev?: number;
}

/** One coin credit: what gave it, when, how much. */
export type CoinLogEntry =
  | { at: string; source: "quest"; amount: number; questId: string; title: string }
  | { at: string; source: "dailyReward"; amount: number }
  | { at: string; source: "firstAction"; amount: number; kind: FirstActionKind };

export const COIN_LOG_LIMIT = 500;

/** Adds a credit to the coin history (nothing for 0 coins). */
export function withCoinLog(state: GameState, entry: CoinLogEntry): GameState {
  if (entry.amount <= 0) return state;
  return { ...state, coinLog: [entry, ...(state.coinLog || [])].slice(0, COIN_LOG_LIMIT) };
}

/* ---------------------------------------------------------- economy on this device (until 0007) */

/**
 * The saved game day is set but is not a game day of the calendar contract (lib/game-calendar.ts): not a calendar day
 * (storage, cloud or an old save), before 0001-01-01, or so close to 9999-12-31 that the dates derived from it leave the
 * range. Empty means «no day yet», as before.
 */
export function savedGameDayDamaged(state: Partial<Pick<GameState, "lastQuestDate">>): boolean {
  const day: unknown = state.lastQuestDate;
  if (day === undefined || day === null || day === "") return false;
  return !isGameDay(day);
}

/** The device day cannot become a game day (a clock set outside 0001-01-01 … 9999-12-02): it is never written. */
export function clockDayOutOfRange(state: Partial<Pick<GameState, "profile">>, currentDate: Date): boolean {
  return !isGameDay(dayKeyInZone(currentDate, state.profile?.timezone));
}

/**
 * The device clock is behind the latest time it has seen (moved back): rewards wait. A damaged saved game day, or a device
 * day outside the game's range, is held the same way: no new day, no rewards and nothing saved is changed.
 */
export function isClockBehind(state: Pick<GameState, "lastSeenAt"> & Partial<Pick<GameState, "lastQuestDate" | "profile">>, currentDate: Date): boolean {
  if (savedGameDayDamaged(state) || clockDayOutOfRange(state, currentDate)) return true;
  return typeof state.lastSeenAt === "number" && currentDate.getTime() < state.lastSeenAt - GAME_CONFIG.CLOCK_BACK_TOLERANCE_MS;
}

/** Coins quests and the daily reward may still give today (the daily cap). */
export function remainingDailyCoins(state: Pick<GameState, "dailyStats">, todayStr: string): number {
  return Math.max(0, GAME_CONFIG.DAILY_COIN_CAP - (state.dailyStats?.[todayStr]?.coinsGained || 0));
}

/**
 * One-time reward for the first action of a kind on this account. The caller decides it is the first (the account's
 * journal had no record of this kind, deleted ones included); this device also remembers it. Not limited by the daily
 * cap or the clock: it can happen only once.
 */
export function grantFirstAction(state: GameState, kind: FirstActionKind, currentDate: Date = new Date()): { state: GameState; coins: number; xp: number } {
  if (state.firstActions?.[kind]) return { state, coins: 0, xp: 0 };
  const { coins, xp } = GAME_CONFIG.FIRST_ACTION_REWARDS[kind];
  let newXp = state.xp + xp;
  let level = state.level;
  let chronicle = addChronicleEvent(state.chronicle, { type: "firstAction", kind, coins, xp });
  while (newXp >= xpForNextLevel(level)) {
    newXp -= xpForNextLevel(level);
    level++;
    chronicle = addChronicleEvent(chronicle, { type: "levelUp", level });
  }
  const next = { ...state, xp: newXp, level, coins: state.coins + coins, chronicle, firstActions: { ...state.firstActions, [kind]: currentDate.toISOString() } };
  return { state: withCoinLog(next, { at: currentDate.toISOString(), source: "firstAction", amount: coins, kind }), coins, xp };
}

export function getIsoDateString(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export const INITIAL_GAME_STATE: GameState = {
  name: "TraderOne",
  bio: null,
  path: "Discipline",
  level: 1,
  xp: 0,
  coins: 0,
  createdAt: getIsoDateString(new Date()),
  completedQuestsToday: {},
  passedQuestsToday: {},
  replacementsUsedToday: 0,
  lastQuestDate: "",
  weeklyQuestCount: 0,
  lastWeeklyResetDate: "",
  dailyRewardIndex: 0,
  lastRewardClaimDate: "",
  plan: "Free",
  equipment: {
    Верх: 0, // Starter Shirt
    Низ: 3,  // Starter Pants
    Обувь: 5 // Starter Sneakers
  },
  frame: 1,
  title: 1,
  unlockedTitles: ["novice"],
  selectedTitle: "novice",
  background: 0,
  loadouts: {
    session: {},
    community: {},
  },
  activeLoadout: "session",
  itemsEquippedCount: 0,
  achievements: {},
  rewardedScreenshotHashes: [],
  posts: [],
  chronicle: [{ type: "characterCreated" }],
  currentStreak: 0,
  bestStreak: 0,
  streakShieldsAvailable: 1,
  lastShieldResetDate: "",
  isRestDay: false,
  history: [],
  customGoals: [],
  statSnapshots: [],
  dailyStats: {},
  onboarding: INITIAL_ONBOARDING_STATE,
  profile: {
    appearance: DEFAULT_AVATAR_APPEARANCE,
    minorMode: false,
    timezone: typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" : "UTC",
  },
  aiConsent: false,
};

export function xpForNextLevel(level: number): number {
  return 80 + level * 40;
}

export function getCharacterStatus(
  completedQuestsTodayCount: number,
  isRestDay: boolean
): "Training" | "Resting" {
  if (isRestDay) return "Resting";
  return completedQuestsTodayCount >= 1 ? "Training" : "Resting";
}

export function getMondayIsoDateString(date: Date): string {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(d.setDate(diff));
  return getIsoDateString(monday);
}

export function addChronicleEvent(
  chronicle: ChronicleEntry[],
  event: ChronicleEventType
): ChronicleEntry[] {
  const next = [event, ...chronicle];
  if (next.length > 30) {
    return next.slice(0, 30);
  }
  return next;
}

export function migrateState(rawState: any): GameState {
  if (!rawState || typeof rawState !== "object") return INITIAL_GAME_STATE;

  let bio = rawState.bio;
  if (
    bio === "Мой путь — дисциплина и процесс." ||
    bio === "My path is discipline and process" ||
    bio === "My path is discipline and process."
  ) {
    bio = null;
  }

  let name = rawState.name || INITIAL_GAME_STATE.name;
  if (!isValidLatinNickname(name)) {
    name = transliterateNickname(name);
  }

  let loadouts = rawState.loadouts;
  if (loadouts && typeof loadouts === "object") {
    const newLoadouts: Record<string, Record<string, number>> = {};
    Object.entries(loadouts).forEach(([k, v]) => {
      const newKey = k === "Сессия" ? "session" : k === "Сообщество" ? "community" : k;
      newLoadouts[newKey] = v as Record<string, number>;
    });
    loadouts = newLoadouts;
  } else {
    loadouts = INITIAL_GAME_STATE.loadouts;
  }

  let activeLoadout = rawState.activeLoadout || "session";
  if (activeLoadout === "Сессия") activeLoadout = "session";
  if (activeLoadout === "Сообщество") activeLoadout = "community";

  const unlockedTitles = new Set<string>(
    Array.isArray(rawState.unlockedTitles) ? rawState.unlockedTitles : ["novice"]
  );
  unlockedTitles.add("novice");

  const currentLevel = rawState.level || 1;
  const currentAch = rawState.achievements || {};

  TITLES_CATALOG.forEach((t) => {
    if (t.source === "level" && t.reqLevel && currentLevel >= t.reqLevel) {
      unlockedTitles.add(t.id);
    }
    if (t.source === "achievement" && t.reqAchievement && currentAch[t.reqAchievement]) {
      unlockedTitles.add(t.id);
    }
  });

  const selectedTitle =
    rawState.selectedTitle && unlockedTitles.has(rawState.selectedTitle)
      ? rawState.selectedTitle
      : "novice";

  const chronicleMigrated: ChronicleEntry[] = Array.isArray(rawState.chronicle)
    ? rawState.chronicle.map((item: any) => {
        if (typeof item === "string") {
          return { type: "legacy", text: item };
        }
        return item;
      })
    : INITIAL_GAME_STATE.chronicle;

  const createdAt = rawState.createdAt || getIsoDateString(new Date());
  const dailyStats =
    rawState.dailyStats && typeof rawState.dailyStats === "object"
      ? rawState.dailyStats
      : {};

  let onboarding: OnboardingState;
  if (!rawState.onboarding) {
    onboarding = {
      status: "legacy",
      step: 1,
      subStep: 0,
      answers: {},
      legacyDismissed: false,
    };
  } else {
    onboarding = {
      status: rawState.onboarding.status || "none",
      step: rawState.onboarding.step || 1,
      subStep: rawState.onboarding.subStep || 0,
      answers: rawState.onboarding.answers || {},
      startedAt: rawState.onboarding.startedAt,
      finishedAt: rawState.onboarding.finishedAt,
      legacyDismissed: !!rawState.onboarding.legacyDismissed,
    };
  }

  const isMinor =
    !!rawState.profile?.minorMode ||
    !!rawState.minorMode ||
    onboarding.answers?.ageRange === "16-17";

  const profile: ProfileState = {
    appearance: validateAvatarAppearance(rawState.profile?.appearance || rawState.appearance),
    minorMode: isMinor,
    timezone:
      rawState.profile?.timezone ||
      rawState.timezone ||
      (typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC" : "UTC"),
  };

  const aiConsent = !!rawState.aiConsent;

  return {
    ...INITIAL_GAME_STATE,
    ...rawState,
    name,
    bio,
    createdAt,
    loadouts,
    activeLoadout,
    unlockedTitles: Array.from(unlockedTitles),
    selectedTitle,
    itemsEquippedCount: rawState.itemsEquippedCount || 0,
    achievements: rawState.achievements || {},
    posts: rawState.posts || [],
    chronicle: chronicleMigrated,
    completedQuestsToday: rawState.completedQuestsToday || {},
    passedQuestsToday: rawState.passedQuestsToday || {},
    questReplacements: rawState.questReplacements && typeof rawState.questReplacements === "object" ? rawState.questReplacements : {},
    history: rawState.history || [],
    customGoals: rawState.customGoals || [],
    statSnapshots: Array.isArray(rawState.statSnapshots) ? rawState.statSnapshots : [],
    dailyStats,
    onboarding,
    profile,
    aiConsent,
    coinLog: Array.isArray(rawState.coinLog) ? rawState.coinLog : [],
    // snapshots of closed days and weeks (QH-3): an old save has none; damaged entries are dropped, never guessed
    questDays: readDaySnapshots(rawState.questDays),
    questWeeks: readWeekSnapshots(rawState.questWeeks),
    // trophies (QH-7): saved ones, plus a trophy for every win already written in a kept week snapshot (never recomputed)
    weekTrophies: trophiesFromWeeks(readWeekTrophies(rawState.weekTrophies), readWeekSnapshots(rawState.questWeeks)),
    // personal quests (QH-8.2): an old save has none; damaged entries are dropped, never guessed
    personalRuns: readPersonalRuns(rawState.personalRuns),
    personalLedger: readLedger(rawState.personalLedger),
    personalAchievements: readAchievements(rawState.personalAchievements),
    // the history starts when this version first runs on the device (earlier coins are in the balance only)
    coinLogSince: typeof rawState.coinLogSince === "string" ? rawState.coinLogSince : new Date().toISOString(),
  };
}

/**
 * The game day: the calendar date in the account's time zone, never earlier than the day already started
 * (docs/quests-2.0-plan.md, 4.2). A closed day is never opened again: after midnight, a time zone change,
 * a restart or in another tab. A damaged saved day is not used: the calculations take the real day (and isClockBehind
 * holds the game until the saved day is valid).
 */
export function gameDayKey(state: Pick<GameState, "lastQuestDate" | "profile">, currentDate: Date): string {
  const key = dayKeyInZone(currentDate, state.profile?.timezone);
  const saved = state.lastQuestDate && !savedGameDayDamaged(state) ? state.lastQuestDate : "";
  // a device day outside the range is held (isClockBehind): the calculations keep the saved day, else the nearest edge
  if (!isGameDay(key)) return saved || (currentDate.getTime() > 0 ? LAST_GAME_DAY : FIRST_GAME_DAY);
  return saved && key < saved ? saved : key;
}

export function checkAndApplyDateResets(
  state: GameState,
  currentDate: Date
): GameState {
  let updated = migrateState(state);
  // Clock moved back: no new day (quests and the daily reward are not renewed) until real time catches up
  if (isClockBehind(updated, currentDate)) return updated;
  updated.lastSeenAt = Math.max(updated.lastSeenAt || 0, currentDate.getTime());

  // A time zone «behind» the current game day keeps that day (its quests stay open); the next day starts when the date
  // in the new zone passes it. A zone «ahead» starts the next day as usual.
  const todayStr = gameDayKey(updated, currentDate);
  const mondayStr = mondayOfKey(todayStr);

  // the day had begun on this device before this call (Q1 or earlier): its quest set is kept as it was
  const dayAlreadyStarted = !!updated.lastQuestDate && updated.lastQuestDate === todayStr;

  if (updated.lastQuestDate && updated.lastQuestDate !== todayStr) {
    const yesterdayDoneCount = Object.keys(updated.completedQuestsToday).length;
    const wasActive = yesterdayDoneCount >= 1;
    // A rest day keeps the streak but does not grow it and does not spend a shield (owner decision 2026-11-12)
    const restedOnly = !wasActive && updated.isRestDay;

    let newStreak = updated.currentStreak;
    let newShields = updated.streakShieldsAvailable;
    let shieldSpent = false;

    if (wasActive) {
      newStreak += 1;
    } else if (restedOnly) {
      // the streak stays as it is
    } else {
      if (newShields > 0) {
        newShields -= 1;
        shieldSpent = true;
        updated.dailyStats = recordDailyStatEvent(updated.dailyStats, updated.lastQuestDate, {
          type: "shieldUsed",
        });
      } else {
        newStreak = 0;
      }
    }

    const newBest = Math.max(updated.bestStreak, newStreak);

    updated.currentStreak = newStreak;
    updated.bestStreak = newBest;
    updated.streakShieldsAvailable = newShields;
    // the closing day as it was, written once before it is cleared (an existing snapshot of that day is kept).
    // Days that were not opened get no snapshot; the streak rule for them is unchanged here (owner decision В4).
    updated.questDays = addDaySnapshot(updated.questDays, buildDaySnapshot(updated, shieldSpent, currentDate), todayStr);
    if (updated.questWeeks?.length) updated.questWeeks = pruneWeekSnapshots(updated.questWeeks, todayStr);
    updated.completedQuestsToday = {};
    updated.passedQuestsToday = {};
    updated.questReplacements = {};
    updated.replacementsUsedToday = 0;
    updated.isRestDay = false;
    updated.lastQuestDate = todayStr;
  } else if (!updated.lastQuestDate) {
    updated.lastQuestDate = todayStr;
  }

  // The day's quest set: generated once for the game day and saved, so a reload, another tab or a time zone change
  // shows the same set. A day that had begun before Q2 keeps the set Q1 showed for it.
  if (!updated.questDay || updated.questDay.day !== todayStr) {
    const mode: DayMode = defaultModeFor(todayStr, updated.tradingDays);
    // a new set starts tracking what the day offers; a day that began before Q2 keeps the Q1 set, untracked
    const set = dayAlreadyStarted && !updated.questDay ? legacyDaySet(todayStr, mode) : startTracking(generateDaySet(updated, todayStr, mode));
    updated.questDay = updated.isRestDay ? { ...set, mode: "rest", modeBeforeRest: mode } : set;
  }

  if (updated.lastWeeklyResetDate !== mondayStr) {
    // the closing week as it was (once; a first run has no closing week)
    const closing = updated.lastWeeklyResetDate;
    if (closing && closing < mondayStr) {
      const week = buildWeekSnapshot({ week: closing, questWeek: updated.questWeek, dailyStats: updated.dailyStats, questDays: updated.questDays || [] }, currentDate);
      updated.questWeeks = addWeekSnapshot(updated.questWeeks, week, todayStr);
    }
    updated.weeklyQuestCount = 0;
    updated.lastWeeklyResetDate = mondayStr;
    updated.streakShieldsAvailable = GAME_CONFIG.STREAK_SHIELDS_PER_WEEK;
    updated.lastShieldResetDate = mondayStr;
  }

  return updated;
}

export function recordPropRulesSaved(state: GameState): {
  state: GameState;
  newlyUnlocked: string[];
} {
  let newState = migrateState(state);
  const newlyUnlocked: string[] = [];

  if (!newState.achievements["firstPropRules"]) {
    newState.achievements = { ...newState.achievements, firstPropRules: true };
    newState.chronicle = addChronicleEvent(newState.chronicle, {
      type: "achievementUnlocked",
      achievementId: "firstPropRules",
    });
    newlyUnlocked.push("firstPropRules");
  }

  const { state: finalState, newlyUnlocked: achUnlocked } = checkAchievements(newState);
  return {
    state: finalState,
    newlyUnlocked: Array.from(new Set([...newlyUnlocked, ...achUnlocked])),
  };
}

/** Achievement ids that turned on from `before` to `after` (checkAchievements also lists some that were already on). */
export function unlockedBetween(before: GameState, after: GameState): string[] {
  return Object.keys(after.achievements).filter((id) => after.achievements[id] && !before.achievements[id]);
}

/**
 * The day-plan achievements (firstPlan, firstReview, plans7) by their own rule in checkAchievements, with the Journal's
 * day plans as they are now (the one just saved included). Nothing is paid: achievements give no XP or Coins. The state
 * comes back unchanged when no achievement turned on.
 */
export function recordPlanAchievements(state: GameState, allPlans: any[]): { state: GameState; newlyUnlocked: string[] } {
  const { state: next } = checkAchievements(state, allPlans, []);
  const newlyUnlocked = unlockedBetween(state, next);
  return newlyUnlocked.length > 0 ? { state: next, newlyUnlocked } : { state, newlyUnlocked: [] };
}

export interface PropDisciplineRewardResult {
  state: GameState;
  xpAwarded: number;
  leveledUp: boolean;
  newLevel?: number;
  newlyUnlocked: string[];
}

export function recordPropDisciplineDay(
  state: GameState,
  accountId: string,
  dayKey: string,
  hasTradeToday: boolean,
  hasPlanWithLimitsToday: boolean,
  isWithinLimits: boolean,
  currentDate: Date = new Date()
): PropDisciplineRewardResult {
  let newState = checkAndApplyDateResets(state, currentDate);
  const todayStr = gameDayKey(newState, currentDate);

  const todayRecord = newState.dailyStats[todayStr];
  const planDisciplineXp = todayRecord?.questsCompleted?.["discipline_plan"] || 0;
  const noTradeDisciplineXp = todayRecord?.questsCompleted?.["discipline_no_trade"] || 0;
  const propDayDisciplineXp = todayRecord?.questsCompleted?.["discipline_prop_day"] || 0;

  const currentTotalDisciplineXp = planDisciplineXp + noTradeDisciplineXp + propDayDisciplineXp;
  const maxAllowance = Math.max(
    0,
    GAME_CONFIG.JOURNAL_DISCIPLINE_DAILY_XP_CAP - currentTotalDisciplineXp
  );

  let isEligible =
    !isClockBehind(newState, currentDate) &&
    isWithinLimits &&
    hasTradeToday &&
    hasPlanWithLimitsToday &&
    propDayDisciplineXp === 0 &&
    maxAllowance > 0;

  let xpAwarded = 0;
  let leveledUp = false;
  let newLevel: number | undefined;

  if (isEligible) {
    xpAwarded = Math.min(GAME_CONFIG.PROP_DISCIPLINE_XP, maxAllowance);

    let newXp = newState.xp + xpAwarded;
    let currentLvl = newState.level;
    let chronicle = newState.chronicle;

    while (newXp >= xpForNextLevel(currentLvl)) {
      newXp -= xpForNextLevel(currentLvl);
      currentLvl++;
      leveledUp = true;
      chronicle = addChronicleEvent(chronicle, {
        type: "levelUp",
        level: currentLvl,
      });
    }

    const updatedDailyStats = recordDailyStatEvent(newState.dailyStats, todayStr, {
      type: "questDone",
      category: "discipline_prop_day",
      xp: xpAwarded,
      coins: 0,
    });

    newState = {
      ...newState,
      xp: newXp,
      level: currentLvl,
      chronicle,
      dailyStats: updatedDailyStats,
    };

    if (leveledUp) {
      newLevel = currentLvl;
    }
  }

  // Count total discipline prop days across dailyStats
  let totalPropDaysCount = 0;
  Object.values(newState.dailyStats).forEach((ds) => {
    if (ds.questsCompleted?.["discipline_prop_day"]) {
      totalPropDaysCount++;
    }
  });

  if (totalPropDaysCount >= 5 && !newState.achievements["propDisciplined5"]) {
    newState.achievements = { ...newState.achievements, propDisciplined5: true };
    newState.chronicle = addChronicleEvent(newState.chronicle, {
      type: "achievementUnlocked",
      achievementId: "propDisciplined5",
    });
  }

  const { state: finalState, newlyUnlocked } = checkAchievements(newState);

  return {
    state: finalState,
    xpAwarded,
    leveledUp,
    newLevel,
    newlyUnlocked,
  };
}

export function checkAchievements(
  state: GameState,
  allPlans: any[] = [],
  allNotes: any[] = []
): { state: GameState; newlyUnlocked: string[] } {
  const newlyUnlocked: string[] = [];
  let updatedState = { ...state };
  let chronicle = [...updatedState.chronicle];

  const hasFirstQuest =
    updatedState.history.length >= 1 ||
    Object.keys(updatedState.completedQuestsToday).length >= 1 ||
    updatedState.weeklyQuestCount >= 1;

  if (hasFirstQuest && !updatedState.achievements["firstQuest"]) {
    updatedState.achievements = { ...updatedState.achievements, firstQuest: true };
    chronicle = addChronicleEvent(chronicle, {
      type: "achievementUnlocked",
      achievementId: "firstQuest",
    });
    newlyUnlocked.push("firstQuest");
  }

  const hasStylist =
    updatedState.itemsEquippedCount >= 1 ||
    Object.keys(updatedState.equipment).length >= 1;

  if (hasStylist && !updatedState.achievements["stylist"]) {
    updatedState.achievements = { ...updatedState.achievements, stylist: true };
    chronicle = addChronicleEvent(chronicle, {
      type: "achievementUnlocked",
      achievementId: "stylist",
    });
    newlyUnlocked.push("stylist");
  }

  const hasStreakDay = Object.keys(updatedState.completedQuestsToday).length >= 3;

  if (hasStreakDay && !updatedState.achievements["streakDay"]) {
    updatedState.achievements = { ...updatedState.achievements, streakDay: true };
    chronicle = addChronicleEvent(chronicle, {
      type: "achievementUnlocked",
      achievementId: "streakDay",
    });
    newlyUnlocked.push("streakDay");
  }

  const hasLevel3 = updatedState.level >= 3;

  if (hasLevel3 && !updatedState.achievements["level3"]) {
    updatedState.achievements = { ...updatedState.achievements, level3: true };
    chronicle = addChronicleEvent(chronicle, {
      type: "achievementUnlocked",
      achievementId: "level3",
    });
    newlyUnlocked.push("level3");
  }

  const hasAuthor = updatedState.posts.length >= 1;

  if (hasAuthor && !updatedState.achievements["author"]) {
    updatedState.achievements = { ...updatedState.achievements, author: true };
    chronicle = addChronicleEvent(chronicle, {
      type: "achievementUnlocked",
      achievementId: "author",
    });
    newlyUnlocked.push("author");
  }

  const hasFirstTrade =
    updatedState.history.some((h) => h.questId === "q_tradelog") ||
    updatedState.achievements["firstTrade"];

  if (hasFirstTrade && !updatedState.achievements["firstTrade"]) {
    updatedState.achievements = { ...updatedState.achievements, firstTrade: true };
    chronicle = addChronicleEvent(chronicle, {
      type: "achievementUnlocked",
      achievementId: "firstTrade",
    });
    newlyUnlocked.push("firstTrade");
  }

  if (updatedState.achievements["consciousRefusal"]) {
    newlyUnlocked.push("consciousRefusal");
  }

  // T6c-2a achievements
  const hasFirstPlan = allPlans.length >= 1 || updatedState.achievements["firstPlan"];
  if (hasFirstPlan && !updatedState.achievements["firstPlan"]) {
    updatedState.achievements = { ...updatedState.achievements, firstPlan: true };
    chronicle = addChronicleEvent(chronicle, {
      type: "achievementUnlocked",
      achievementId: "firstPlan",
    });
    newlyUnlocked.push("firstPlan");
  }

  const hasFirstReview =
    allPlans.some((p) => p.review?.completedAt != null) ||
    updatedState.achievements["firstReview"];
  if (hasFirstReview && !updatedState.achievements["firstReview"]) {
    updatedState.achievements = { ...updatedState.achievements, firstReview: true };
    chronicle = addChronicleEvent(chronicle, {
      type: "achievementUnlocked",
      achievementId: "firstReview",
    });
    newlyUnlocked.push("firstReview");
  }

  const hasFirstNote = allNotes.length >= 1 || updatedState.achievements["firstNote"];
  if (hasFirstNote && !updatedState.achievements["firstNote"]) {
    updatedState.achievements = { ...updatedState.achievements, firstNote: true };
    chronicle = addChronicleEvent(chronicle, {
      type: "achievementUnlocked",
      achievementId: "firstNote",
    });
    newlyUnlocked.push("firstNote");
  }

  const hasPlans7 = allPlans.length >= 7 || updatedState.achievements["plans7"];
  if (hasPlans7 && !updatedState.achievements["plans7"]) {
    updatedState.achievements = { ...updatedState.achievements, plans7: true };
    chronicle = addChronicleEvent(chronicle, {
      type: "achievementUnlocked",
      achievementId: "plans7",
    });
    newlyUnlocked.push("plans7");
  }

  const hasFirstScreenshot =
    (updatedState.rewardedScreenshotHashes &&
      updatedState.rewardedScreenshotHashes.length > 0) ||
    updatedState.achievements["firstScreenshot"];
  if (hasFirstScreenshot && !updatedState.achievements["firstScreenshot"]) {
    updatedState.achievements = { ...updatedState.achievements, firstScreenshot: true };
    chronicle = addChronicleEvent(chronicle, {
      type: "achievementUnlocked",
      achievementId: "firstScreenshot",
    });
    newlyUnlocked.push("firstScreenshot");
  }

  updatedState.chronicle = chronicle;
  return { state: updatedState, newlyUnlocked };
}

export interface ScreenshotRewardResult {
  state: GameState;
  xpAwarded: number;
  leveledUp: boolean;
  newLevel?: number;
  newlyUnlocked: string[];
}

export function recordScreenshotAdded(
  state: GameState,
  screenshot: {
    hash: string;
    width: number;
    height: number;
    tradeOpenedAt?: string;
  },
  currentDate: Date = new Date()
): ScreenshotRewardResult {
  let newState = checkAndApplyDateResets(state, currentDate);
  const todayStr = gameDayKey(newState, currentDate);

  let isPlausible = !isClockBehind(newState, currentDate);

  // 1. Min dimension check
  const minDim = Math.min(screenshot.width, screenshot.height);
  if (minDim < GAME_CONFIG.SCREENSHOT_MIN_DIMENSION) {
    isPlausible = false;
  }

  // 2. Future date check
  if (screenshot.tradeOpenedAt) {
    const tradeOpenedMs = new Date(screenshot.tradeOpenedAt).getTime();
    if (isNaN(tradeOpenedMs) || tradeOpenedMs > currentDate.getTime() + 24 * 60 * 60 * 1000) {
      isPlausible = false;
    }
  }

  // 3. Duplicate hash check
  const rewardedHashes = newState.rewardedScreenshotHashes || [];
  if (rewardedHashes.includes(screenshot.hash)) {
    isPlausible = false;
  }

  // 4. Daily cap check
  const todayRecord = newState.dailyStats[todayStr];
  const screenshotsTodayCount = todayRecord?.questsCompleted?.["trading_screenshot"] || 0;
  if (screenshotsTodayCount >= GAME_CONFIG.SCREENSHOT_DAILY_XP_CAP) {
    isPlausible = false;
  }

  let xpAwarded = 0;
  let leveledUp = false;
  let newLevel: number | undefined;
  const newlyUnlocked: string[] = [];

  if (isPlausible) {
    xpAwarded = GAME_CONFIG.SCREENSHOT_XP;

    let newXp = newState.xp + xpAwarded;
    let currentLvl = newState.level;
    let chronicle = newState.chronicle;

    while (newXp >= xpForNextLevel(currentLvl)) {
      newXp -= xpForNextLevel(currentLvl);
      currentLvl++;
      leveledUp = true;
      chronicle = addChronicleEvent(chronicle, {
        type: "levelUp",
        level: currentLvl,
      });
    }

    const updatedDailyStats = recordDailyStatEvent(newState.dailyStats, todayStr, {
      type: "questDone",
      category: "trading_screenshot",
      xp: xpAwarded,
      coins: 0,
    });

    const newRewardedHashes = [...rewardedHashes, screenshot.hash];

    newState = {
      ...newState,
      xp: newXp,
      level: currentLvl,
      chronicle,
      dailyStats: updatedDailyStats,
      rewardedScreenshotHashes: newRewardedHashes,
    };

    if (leveledUp) {
      newLevel = currentLvl;
    }
  }

  const evalResult = checkAchievements(newState);
  newState = evalResult.state;
  newlyUnlocked.push(...evalResult.newlyUnlocked);

  return {
    state: newState,
    xpAwarded,
    leveledUp,
    newLevel,
    newlyUnlocked,
  };
}

export function evaluatePlanQuestClosure(
  state: GameState,
  plan: any,
  todayTrades: any[],
  allPlans: any[] = [],
  allNotes: any[] = [],
  currentDate: Date = new Date()
): {
  state: GameState;
  closedQuests: string[];
  xpAwarded: number;
  newlyUnlocked: string[];
} {
  let newState = checkAndApplyDateResets(state, currentDate);
  const todayStr = gameDayKey(newState, currentDate);

  // Only close quests if plan date is today
  if (plan.date !== todayStr) {
    return { state: newState, closedQuests: [], xpAwarded: 0, newlyUnlocked: [] };
  }

  const closedQuests: string[] = [];
  let xpAwarded = 0;

  // The three trading missions close by the checks of lib/missions.ts (catalog 3, docs/quest-hub-qh6-spec.md, 6.1): a real
  // direction and a level, in a plan made today or confirmed today (В7, В16); valid limits and the standard «limits
  // checked» item (В9); the day review. The rates are unchanged. The plan-discipline and review XP below keep their rules.
  const missionData: MissionData = {
    plans: [plan, ...(allPlans || []).filter((p: any) => p && p.date !== plan.date)],
    notes: allNotes || [],
    trades: [],
    timezone: newState.profile?.timezone,
  };
  const missionDone = (id: "q_bias" | "q_riskcheck" | "q_reflect") => candidateSources(id, missionData, todayStr).length > 0;

  // catalog 3: the day's missions are paid only when the person verifies an accepted mission (QH-6.6, claimMissions
  // with its set, its ledger and three a day at most); saving the plan pays none of them by itself
  const catalog3 = newState.questDay?.day === todayStr && (newState.questDay.catalogVersion ?? 0) >= 3;

  // 1. q_daily_bias (or q_bias)
  const hasBiasWithInst =
    Array.isArray(plan.bias) &&
    plan.bias.some((b: any) => b.instrument && b.instrument.trim().length > 0);

  if (!catalog3 && missionDone("q_bias") && !newState.completedQuestsToday["q_bias"]) {
    const res = completeQuest(
      newState,
      "q_bias",
      "Daily Bias перед сессией",
      "trading",
      QUEST_XP,
      QUEST_COINS,
      currentDate
    );
    newState = res.state;
    closedQuests.push("q_bias");
  }

  // 2. q_risk_limits_check (or q_riskcheck)
  const hasLimitFilled =
    plan.limits?.maxRiskPerTrade?.value != null ||
    plan.limits?.maxDailyLoss?.value != null ||
    plan.limits?.maxTrades != null;

  if (!catalog3 && missionDone("q_riskcheck") && !newState.completedQuestsToday["q_riskcheck"]) {
    const res = completeQuest(
      newState,
      "q_riskcheck",
      "Проверка дневного лимита риска",
      "trading",
      QUEST_XP,
      QUEST_COINS,
      currentDate
    );
    newState = res.state;
    closedQuests.push("q_riskcheck");
  }

  // 3. q_reflect (reflection): the review completed today (40+ characters) or today's «Session review» note (80+)
  if (!catalog3 && missionDone("q_reflect") && !newState.completedQuestsToday["q_reflect"]) {
    const res = completeQuest(
      newState,
      "q_reflect",
      "10 минут рефлексии",
      "psychology",
      QUEST_XP,
      QUEST_COINS,
      currentDate
    );
    newState = res.state;
    closedQuests.push("q_reflect");
  }

  // Discipline XP for Plan created before first trade with bias & limits
  const firstTradeOpenedMs =
    todayTrades.length > 0
      ? Math.min(...todayTrades.map((t: any) => new Date(t.openedAt).getTime()))
      : null;

  const planCreatedMs = new Date(plan.createdAt).getTime();
  const isCreatedBeforeFirstTrade =
    firstTradeOpenedMs == null || planCreatedMs <= firstTradeOpenedMs;

  const todayRecord = newState.dailyStats[todayStr];
  const planXpCountToday = todayRecord?.questsCompleted?.["discipline_plan"] || 0;

  if (
    hasBiasWithInst &&
    hasLimitFilled &&
    isCreatedBeforeFirstTrade &&
    planXpCountToday < 1 &&
    !isClockBehind(newState, currentDate)
  ) {
    const planXp = GAME_CONFIG.PLAN_DISCIPLINE_XP;
    xpAwarded += planXp;
    let newXp = newState.xp + planXp;
    let newLevel = newState.level;
    let chronicle = newState.chronicle;

    while (newXp >= xpForNextLevel(newLevel)) {
      newXp -= xpForNextLevel(newLevel);
      newLevel++;
      chronicle = addChronicleEvent(chronicle, { type: "levelUp", level: newLevel });
    }

    const updatedDailyStats = recordDailyStatEvent(newState.dailyStats, todayStr, {
      type: "questDone",
      category: "discipline_plan",
      xp: planXp,
      coins: 0,
    });

    newState = {
      ...newState,
      xp: newXp,
      level: newLevel,
      chronicle,
      dailyStats: updatedDailyStats,
    };
  }

  // Psychology XP for completed review
  const reviewXpCountToday = todayRecord?.questsCompleted?.["psychology_review"] || 0;

  if (plan.review?.completedAt != null && reviewXpCountToday < 1) {
    const reviewXp = GAME_CONFIG.REVIEW_PSYCHOLOGY_XP;
    xpAwarded += reviewXp;
    let newXp = newState.xp + reviewXp;
    let newLevel = newState.level;
    let chronicle = newState.chronicle;

    while (newXp >= xpForNextLevel(newLevel)) {
      newXp -= xpForNextLevel(newLevel);
      newLevel++;
      chronicle = addChronicleEvent(chronicle, { type: "levelUp", level: newLevel });
    }

    const updatedDailyStats = recordDailyStatEvent(newState.dailyStats, todayStr, {
      type: "questDone",
      category: "psychology_review",
      xp: reviewXp,
      coins: 0,
    });

    newState = {
      ...newState,
      xp: newXp,
      level: newLevel,
      chronicle,
      dailyStats: updatedDailyStats,
    };
  }

  const { state: finalState, newlyUnlocked } = checkAchievements(newState, allPlans, allNotes);

  return {
    state: finalState,
    closedQuests,
    xpAwarded,
    newlyUnlocked,
  };
}

export interface NoTradeRewardResult {
  state: GameState;
  xpAwarded: number;
  leveledUp: boolean;
  newLevel?: number;
  newlyUnlocked: string[];
}

export function recordNoTradeEntry(
  state: GameState,
  entry: {
    id: string;
    date: string;
    reason: string;
    instrument?: string | null;
  },
  allNoTrades: any[],
  currentDate: Date = new Date()
): NoTradeRewardResult {
  let newState = checkAndApplyDateResets(state, currentDate);
  const todayStr = gameDayKey(newState, currentDate);

  let isPlausible = !isClockBehind(newState, currentDate);

  if (!entry.reason || !entry.reason.trim()) {
    isPlausible = false;
  }

  const entryDateMs = new Date(entry.date).getTime();
  const nowMs = currentDate.getTime();

  if (isNaN(entryDateMs) || entryDateMs > nowMs + 24 * 60 * 60 * 1000) {
    isPlausible = false;
  }

  if (nowMs - entryDateMs > 7 * 24 * 60 * 60 * 1000) {
    isPlausible = false;
  }

  const entryDateStr = entry.date.split("T")[0];
  const isDuplicate = allNoTrades.some((other) => {
    if (other.id === entry.id) return false;
    const otherDateStr = (other.date || "").split("T")[0];
    const sameInstrument = (other.instrument || "").toUpperCase() === (entry.instrument || "").toUpperCase();
    return otherDateStr === entryDateStr && other.reason === entry.reason && sameInstrument;
  });

  if (isDuplicate) {
    isPlausible = false;
  }

  const todayRecord = newState.dailyStats[todayStr];
  const noTradesTodayXpCount = todayRecord?.questsCompleted?.["discipline_no_trade"] || 0;
  if (noTradesTodayXpCount >= GAME_CONFIG.NO_TRADE_DAILY_CAP) {
    isPlausible = false;
  }

  let xpAwarded = 0;
  let leveledUp = false;
  let newLevel: number | undefined;

  if (isPlausible) {
    xpAwarded = GAME_CONFIG.NO_TRADE_XP;
    let newXp = newState.xp + xpAwarded;
    let currentLvl = newState.level;
    let chronicle = newState.chronicle;

    while (newXp >= xpForNextLevel(currentLvl)) {
      newXp -= xpForNextLevel(currentLvl);
      currentLvl++;
      leveledUp = true;
      chronicle = addChronicleEvent(chronicle, {
        type: "levelUp",
        level: currentLvl,
      });
    }

    const updatedDailyStats = recordDailyStatEvent(newState.dailyStats, todayStr, {
      type: "questDone",
      category: "discipline_no_trade",
      xp: xpAwarded,
      coins: 0,
    });

    newState = {
      ...newState,
      xp: newXp,
      level: currentLvl,
      chronicle,
      dailyStats: updatedDailyStats,
    };

    if (leveledUp) {
      newLevel = currentLvl;
    }
  }

  if (!newState.achievements["consciousRefusal"]) {
    newState.achievements = { ...newState.achievements, consciousRefusal: true };
    newState.chronicle = addChronicleEvent(newState.chronicle, {
      type: "achievementUnlocked",
      achievementId: "consciousRefusal",
    });
  }

  const { state: finalState, newlyUnlocked } = checkAchievements(newState);

  return {
    state: finalState,
    xpAwarded,
    leveledUp,
    newLevel,
    newlyUnlocked,
  };
}

export function completeQuest(
  state: GameState,
  questId: string,
  questTitle: string,
  category: string,
  xpAmount: number = QUEST_XP,
  coinsAmount: number = QUEST_COINS,
  currentDate: Date = new Date()
): {
  state: GameState;
  leveledUp: boolean;
  newLevel?: number;
  newlyUnlocked: string[];
} {
  let newState = checkAndApplyDateResets(state, currentDate);
  const todayStr = gameDayKey(newState, currentDate);

  // a replaced quest cannot be done any more today
  const replaced = !!newState.questReplacements && Object.prototype.hasOwnProperty.call(newState.questReplacements, questId);
  if (newState.completedQuestsToday[questId] || replaced || isClockBehind(newState, currentDate)) {
    return { state: newState, leveledUp: false, newlyUnlocked: [] };
  }
  coinsAmount = Math.min(coinsAmount, remainingDailyCoins(newState, todayStr));

  const updatedCompletedToday = {
    ...newState.completedQuestsToday,
    [questId]: true,
  };

  let newXp = newState.xp + xpAmount;
  let newCoins = newState.coins + coinsAmount;
  let newLevel = newState.level;
  let leveledUp = false;

  let chronicle = addChronicleEvent(newState.chronicle, {
    type: "questDone",
    title: questTitle,
    xp: xpAmount,
  });

  while (newXp >= xpForNextLevel(newLevel)) {
    newXp -= xpForNextLevel(newLevel);
    newLevel++;
    leveledUp = true;
    chronicle = addChronicleEvent(chronicle, {
      type: "levelUp",
      level: newLevel,
    });
  }

  const newHistory = [
    {
      questId,
      questTitle,
      category,
      xp: xpAmount,
      coins: coinsAmount,
      completedAt: todayStr,
      at: currentDate.toISOString(),
    },
    ...newState.history,
  ];

  const updatedDailyStats = recordDailyStatEvent(newState.dailyStats, todayStr, {
    type: "questDone",
    category,
    xp: xpAmount,
    coins: coinsAmount,
  });

  newState = withCoinLog(
    {
      ...newState,
      completedQuestsToday: updatedCompletedToday,
      xp: newXp,
      coins: newCoins,
      level: newLevel,
      weeklyQuestCount: newState.weeklyQuestCount + 1,
      chronicle,
      history: newHistory,
      dailyStats: updatedDailyStats,
    },
    { at: currentDate.toISOString(), source: "quest", amount: coinsAmount, questId, title: questTitle }
  );

  const { state: finalState, newlyUnlocked } = checkAchievements(newState);

  return {
    state: finalState,
    leveledUp,
    newLevel: leveledUp ? newLevel : undefined,
    newlyUnlocked,
  };
}

/** XP given today for self-reported quests (from the quest history of the game day). */
export function selfReportXpOn(state: Pick<GameState, "history">, dayKey: string): number {
  return (state.history || []).reduce((n, h) => (h.completedAt === dayKey && !APP_CLOSED_QUESTS.has(h.questId) ? n + (h.xp || 0) : n), 0);
}

/**
 * A quest the person ticks (self-report): done as before, but its XP counts only up to the daily cap for self-reports
 * (GAME_CONFIG.SELF_REPORT_DAILY_XP_CAP, owner decision 2026-11-13). Over the cap the quest is still done (the day and
 * the streak count), with the XP that is left (possibly 0). Never coins. Journal-checked quests are not affected.
 * Only catalog quests confirmed by a self-report go this way, never above their catalog XP: journal quests and
 * composite missions (which have no reward of their own) cannot be ticked, nor a quest outside the active mode set.
 */
export function completeSelfReportQuest(
  state: GameState,
  questId: string,
  questTitle: string,
  category: string,
  xpAmount: number,
  currentDate: Date = new Date()
): ReturnType<typeof completeQuest> & { xpGiven: number; capped: boolean } {
  const fresh = checkAndApplyDateResets(state, currentDate);
  const def = QUEST_CATALOG.find((d) => d.id === questId && d.kind === "daily" && d.confirmation === "self");
  if (!def || APP_CLOSED_QUESTS.has(questId)) return { state: fresh, leveledUp: false, newlyUnlocked: [], xpGiven: 0, capped: false };
  const today = gameDayKey(fresh, currentDate);
  // only a quest of the active mode set can be ticked (a viewed mode, a rest day or a stale tab cannot add one)
  const shown = shownSet(fresh, today);
  if (fresh.isRestDay || (!shown.core.includes(questId) && !shown.bonus.includes(questId))) {
    return { state: fresh, leveledUp: false, newlyUnlocked: [], xpGiven: 0, capped: false };
  }
  const asked = Math.max(0, Math.min(xpAmount, def.template?.xpReward ?? 0));
  const left = Math.max(0, GAME_CONFIG.SELF_REPORT_DAILY_XP_CAP - selfReportXpOn(fresh, today));
  const xp = Math.min(asked, left);
  const res = completeQuest(fresh, questId, questTitle, category, xp, 0, currentDate);
  return { ...res, xpGiven: res.state.completedQuestsToday[questId] && !fresh.completedQuestsToday[questId] ? xp : 0, capped: xp < asked };
}

export function passQuest(
  state: GameState,
  questId: string,
  currentDate: Date = new Date()
): GameState {
  let newState = checkAndApplyDateResets(state, currentDate);
  const todayStr = gameDayKey(newState, currentDate);
  const updatedDailyStats = recordDailyStatEvent(newState.dailyStats, todayStr, {
    type: "questSkipped",
  });

  return {
    ...newState,
    passedQuestsToday: {
      ...newState.passedQuestsToday,
      [questId]: true,
    },
    dailyStats: updatedDailyStats,
  };
}

export type ReplaceQuestFailure = "limit" | "notReplaceable" | "noAlternative";

/**
 * Replaces a quest of today by another one from the pool: not already shown today, not one the app closes from the
 * journal, with no more XP than the replaced one (lib/quests.ts: pickReplacement). The choice is stable for the day.
 * Quests the app closes cannot be replaced: they keep closing from the journal anyway, so a swap would add a quest.
 */
export function replaceQuest(
  state: GameState,
  questId: string,
  shownQuestIds: string[],
  currentDate: Date = new Date()
): { state: GameState; success: boolean; replacementId?: string; reason?: ReplaceQuestFailure } {
  let newState = checkAndApplyDateResets(state, currentDate);
  const todayStr = gameDayKey(newState, currentDate);

  if (newState.replacementsUsedToday >= GAME_CONFIG.QUEST_REPLACEMENTS_PER_DAY) {
    return { state: newState, success: false, reason: "limit" };
  }
  const replacements = newState.questReplacements || {};
  if (
    JOURNAL_CONFIRMED.has(questId) ||
    newState.completedQuestsToday[questId] ||
    Object.prototype.hasOwnProperty.call(replacements, questId) ||
    isClockBehind(newState, currentDate)
  ) {
    return { state: newState, success: false, reason: "notReplaceable" };
  }
  const excluded = new Set<string>([
    ...shownQuestIds,
    ...Object.keys(replacements),
    ...Object.values(replacements),
    ...Object.keys(newState.completedQuestsToday),
  ]);
  const mode = newState.isRestDay ? "rest" : newState.questDay?.mode ?? "trading";
  const replacement = pickReplacement(todayStr, questId, excluded, poolForMode(mode));
  if (!replacement) return { state: newState, success: false, reason: "noAlternative" };

  const updatedDailyStats = recordDailyStatEvent(newState.dailyStats, todayStr, {
    type: "questReplaced",
  });

  newState = {
    ...newState,
    replacementsUsedToday: newState.replacementsUsedToday + 1,
    questReplacements: { ...replacements, [questId]: replacement.id },
    // the day snapshot keeps the replacement and the new quest as offered (QH-3)
    questDay: newState.questDay?.day === todayStr ? trackReplacement(newState.questDay, questId, replacement.id) : newState.questDay,
    passedQuestsToday: {
      ...newState.passedQuestsToday,
      [questId]: true,
    },
    dailyStats: updatedDailyStats,
  };

  return { state: newState, success: true, replacementId: replacement.id };
}

/** Rest on, or back to the mode the day had before the rest (Q1 behaviour, now through the day modes). */
export function toggleRestDay(
  state: GameState,
  currentDate: Date = new Date()
): GameState {
  const s = checkAndApplyDateResets(state, currentDate);
  const target: DayMode = s.isRestDay ? s.questDay?.modeBeforeRest ?? "trading" : "rest";
  return setDayMode(s, target, currentDate).state;
}

/** Something was given today (a quest, XP or coins). */
export function rewardedToday(state: Pick<GameState, "completedQuestsToday" | "dailyStats">, dayKey: string): boolean {
  const rec = state.dailyStats?.[dayKey];
  return Object.keys(state.completedQuestsToday || {}).length > 0 || (rec?.xpGained || 0) > 0 || (rec?.coinsGained || 0) > 0;
}

/** Kept for callers of the Q2 API: a mode change no longer fails (docs/quests-ux-3.0-plan.md, 6). */
export type DayModeFailure = never;

/** The day set as shown now: stored ids with today's replacements followed (what the person sees and can tick). */
function shownSet(s: GameState, today: string): { core: string[]; bonus: string[] } {
  const set = getTodaysQuests(today, s.questReplacements || {}, s.questDay?.day === today ? s.questDay : null);
  return { core: set.core.map((q) => q.id), bonus: set.bonus.map((q) => q.id) };
}

/**
 * The set a mode would have now (the same function a mode change saves). Pure: viewing a mode changes nothing.
 * Rest has no quests; going back from a rest to the mode before it gives that day set back.
 */
export function modeSetPreview(state: GameState, mode: DayMode, currentDate: Date = new Date()): DaySet {
  const s = checkAndApplyDateResets(state, currentDate);
  const today = gameDayKey(s, currentDate);
  const day = s.questDay && s.questDay.day === today ? s.questDay : generateDaySet(s, today, defaultModeFor(today, s.tradingDays));
  const current: DayMode = s.isRestDay ? "rest" : day.mode;
  const before = day.modeBeforeRest ?? (current === "rest" ? defaultModeFor(today, s.tradingDays) : current);
  // the study choice made for the day stays for the whole day (a set from before catalog 3 has none: chosen now)
  // (a choice still waiting for the journal stays waiting: it is settled once, when the journal reports)
  const fresh = (m: DayMode) => generateDaySet(s, today, m, day.studyPending ? undefined : day.studyFirst);
  const shown = shownSet(s, today);
  if (mode === "rest") return { ...day, mode: "rest", core: [], bonus: [] };
  if (mode === current || (current === "rest" && mode === before)) {
    const { modeBeforeRest: _drop, ...rest } = day;
    return { ...rest, mode, core: shown.core, bonus: shown.bonus };
  }
  return composeSwitchedSet(
    { core: shown.core, mode: current === "rest" ? before : current, carried: day.carried, bonus: shown.bonus },
    fresh(mode),
    s.completedQuestsToday,
    s.passedQuestsToday
  );
}

/**
 * Changes the active mode of the game day (docs/quests-ux-3.0-plan.md, 6): allowed at any time. Done core quests keep
 * their slot and their reward (paid once); open slots take the new mode's quests (composeSwitchedSet). The same mode
 * gives the same set while nothing new is done. Rest keeps the streak without growing it. A change never gives a reward.
 */
export function setDayMode(
  state: GameState,
  mode: DayMode,
  currentDate: Date = new Date()
): { state: GameState; ok: boolean; reason?: DayModeFailure } {
  const s = checkAndApplyDateResets(state, currentDate);
  const today = gameDayKey(s, currentDate);
  const day = s.questDay && s.questDay.day === today ? s.questDay : generateDaySet(s, today, defaultModeFor(today, s.tradingDays));
  const current: DayMode = s.isRestDay ? "rest" : day.mode;
  if (mode === current) return { state: s, ok: true };

  if (mode === "rest") {
    return {
      ok: true,
      state: {
        ...s,
        isRestDay: true,
        questDay: trackModeChange(day, { ...day, mode: "rest", modeBeforeRest: current }, "rest", currentDate),
        dailyStats: recordDailyStatEvent(s.dailyStats, today, { type: "restDay" }),
      },
    };
  }

  const back = day.modeBeforeRest ?? defaultModeFor(today, s.tradingDays);
  const leavingRest = current === "rest";
  if (leavingRest && mode === back) {
    const { modeBeforeRest: _drop, ...rest } = day;
    return {
      ok: true,
      state: { ...s, isRestDay: false, questDay: trackModeChange(day, { ...rest, mode: back }, back, currentDate), dailyStats: recordDailyStatEvent(s.dailyStats, today, { type: "restDayOff" }) },
    };
  }
  const next = modeSetPreview(s, mode, currentDate);
  return {
    ok: true,
    state: {
      ...s,
      isRestDay: false,
      questDay: trackModeChange(day, next, mode, currentDate),
      // the shown ids are saved in the new set, so today's replacements are already applied
      questReplacements: {},
      dailyStats: leavingRest ? recordDailyStatEvent(s.dailyStats, today, { type: "restDayOff" }) : s.dailyStats,
    },
  };
}

/* ------------------------------------------------------------------ verifiable missions (QH-6.4) */

/** The day-statistics category a mission is counted in (the trading three keep the ones they always had). */
const MISSION_CATEGORY: Record<MissionId, string> = {
  q_bias: "trading",
  q_riskcheck: "trading",
  q_reflect: "psychology",
  m_trade_review: "trading",
  m_observation: "trading",
  m_backtest: "discipline",
  m_lesson: "discipline",
  m_day_state: "psychology",
  m_mistake: "psychology",
  m_plan_tomorrow: "discipline",
};

/**
 * The missions the saved journal confirms now and that are not paid yet (pure). Only the missions of today's active set
 * (catalog 3), never on a rest day or with the clock moved back. The day's ledger keeps what is already paid — a paid
 * mission, or one paid before the ledger existed, counts for the three and keeps its record.
 */
export function pendingMissionClaims(
  state: GameState,
  data: MissionData,
  currentDate: Date = new Date(),
  only?: readonly MissionId[]
): { state: GameState; day: string; fresh: MissionCheck[]; ledger: MissionLedger } | null {
  const s = checkAndApplyDateResets(state, currentDate);
  const today = gameDayKey(s, currentDate);
  const qd = s.questDay;
  if (!qd || qd.day !== today || (qd.catalogVersion ?? 0) < 3 || s.isRestDay || qd.mode === "rest" || isClockBehind(s, currentDate)) return null;
  // QH-6.6: only missions the person accepted today (and, for «Verify», only the one asked)
  const accepted = acceptedMissions(s, today);
  const ids = shownSet(s, today).core.filter(isMissionId).filter((id) => accepted.has(id) && (!only || only.includes(id)));
  if (ids.length === 0) return null;
  const claims: Partial<Record<MissionId, string>> = { ...(s.missionLedger?.day === today ? s.missionLedger.claims : {}) };
  for (const id of MISSION_IDS) if (s.completedQuestsToday[id] && !claims[id]) claims[id] = `paid:${id}`;
  const res = checkMissions(ids, { ...data, timezone: s.profile?.timezone }, today, { day: today, claims });
  return { state: s, day: today, fresh: res.checks.filter((c) => c.done && !c.claimed && !s.completedQuestsToday[c.id]), ledger: res.ledger };
}

/**
 * Pays the missions the saved journal confirms (QH-6.4; owner decision В14: 40 XP + 10 Coins each, the daily coin cap
 * applies). Only for missions the person accepted (QH-6.6) — called by «Verify» (verifyMission, under the lock shared by
 * all tabs); a journal save pays nothing by itself. A mission is paid once a day, one record pays one mission, at most three a day whatever the mode changes;
 * only records made today count, so old records, imported notes and other days are never paid. The confirmation time
 * and the reward go to the history (and so to the day snapshot); the record that confirmed it stays in the ledger.
 */
export function claimMissions(
  state: GameState,
  data: MissionData,
  currentDate: Date = new Date(),
  only?: readonly MissionId[]
): { state: GameState; claimed: MissionId[]; xp: number; coins: number; leveledUp: boolean; newLevel?: number; newlyUnlocked: string[] } {
  const pending = pendingMissionClaims(state, data, currentDate, only);
  if (!pending || pending.fresh.length === 0) {
    return { state: pending ? pending.state : checkAndApplyDateResets(state, currentDate), claimed: [], xp: 0, coins: 0, leveledUp: false, newlyUnlocked: [] };
  }
  let next = pending.state;
  const claimed: MissionId[] = [];
  const newlyUnlocked: string[] = [];
  let leveledUp = false;
  let newLevel: number | undefined;
  const xp0 = next.xp;
  const level0 = next.level;
  const coins0 = next.coins;
  for (const c of pending.fresh) {
    const tpl = questById(c.id);
    const r = completeQuest(next, c.id, tpl?.fallbackTitleRu || c.id, MISSION_CATEGORY[c.id], QUEST_XP, QUEST_COINS, currentDate);
    if (r.state.completedQuestsToday[c.id] && !next.completedQuestsToday[c.id]) claimed.push(c.id);
    if (r.leveledUp) {
      leveledUp = true;
      newLevel = r.newLevel;
    }
    newlyUnlocked.push(...r.newlyUnlocked);
    next = r.state;
  }
  // the ledger keeps only what is paid (a refused payment leaves its record free)
  const claims: Partial<Record<MissionId, string>> = {};
  for (const [id, src] of Object.entries(pending.ledger.claims) as Array<[MissionId, string]>) if (next.completedQuestsToday[id]) claims[id] = src;
  next = { ...next, missionLedger: { day: pending.day, claims } };
  let xp = next.xp - xp0;
  for (let lv = level0; lv < next.level; lv++) xp += xpForNextLevel(lv);
  return { state: next, claimed, xp, coins: next.coins - coins0, leveledUp, newLevel, newlyUnlocked };
}

/**
 * The state of each mission of today's set (QH-6.6), from the saved game and the saved journal (nothing is stored):
 * completed — confirmed and paid (kept whatever the acceptance: a mission paid before QH-6.6 stays done);
 * ready — accepted, and the journal confirms it now (a «Verify» would pay it);
 * accepted — accepted, the journal does not confirm it yet; available — not accepted.
 */
export type QuestState = "available" | "accepted" | "ready" | "completed";

export function questStates(state: GameState, data: MissionData, currentDate: Date = new Date()): Record<string, QuestState> {
  const s = checkAndApplyDateResets(state, currentDate);
  const today = gameDayKey(s, currentDate);
  const out: Record<string, QuestState> = {};
  const qd = s.questDay;
  if (!qd || qd.day !== today || (qd.catalogVersion ?? 0) < 3) return out;
  const accepted = acceptedMissions(s, today);
  const ready = new Set((pendingMissionClaims(s, data, currentDate)?.fresh || []).map((c) => c.id));
  for (const id of shownSet(s, today).core.filter(isMissionId)) {
    out[id] = s.completedQuestsToday[id] ? "completed" : ready.has(id) ? "ready" : accepted.has(id) ? "accepted" : "available";
  }
  return out;
}

/**
 * Why «Verify» paid nothing. Q4.4 adds the server-economy reasons: rewards paused (the progress is being moved, or the
 * server paused its rewards), server payouts not switched on yet, the server not reachable.
 */
export type VerifyFailure = {
  reason: MissionReason | "notAccepted" | "dayFull" | "sourceUsed" | "notAvailable" | "rewardsPaused" | "serverPayoutsOff" | "serverUnavailable" | "notSeenByServer";
  min?: number;
};

/**
 * «Verify» of one mission (QH-6.6): the same claimMissions, for this mission only — no second way to pay. Paid: the
 * mission, its record, the time and the reward are saved (40 XP + 10 Coins). Not paid: why, and what the journal needs.
 * A second «Verify» of a paid mission pays nothing.
 */
export function verifyMission(
  state: GameState,
  id: string,
  data: MissionData,
  currentDate: Date = new Date()
): { state: GameState; paid: boolean; xp: number; coins: number; leveledUp: boolean; newLevel?: number; failure?: VerifyFailure } {
  const s = checkAndApplyDateResets(state, currentDate);
  const today = gameDayKey(s, currentDate);
  if (!isMissionId(id)) return { state: s, paid: false, xp: 0, coins: 0, leveledUp: false, failure: { reason: "notAvailable" } };
  if (s.completedQuestsToday[id]) return { state: s, paid: false, xp: 0, coins: 0, leveledUp: false };
  if (!acceptedMissions(s, today).has(id)) return { state: s, paid: false, xp: 0, coins: 0, leveledUp: false, failure: { reason: "notAccepted" } };
  const r = claimMissions(s, data, currentDate, [id]);
  if (r.claimed.includes(id)) return { state: r.state, paid: true, xp: r.xp, coins: r.coins, leveledUp: r.leveledUp, newLevel: r.newLevel };
  const paidToday = MISSION_IDS.filter((m) => s.completedQuestsToday[m]).length;
  if (paidToday >= MAX_CORE_MISSIONS_PER_DAY) return { state: r.state, paid: false, xp: 0, coins: 0, leveledUp: false, failure: { reason: "dayFull" } };
  const why = explainMission(id, { ...data, timezone: s.profile?.timezone }, today);
  if (why) return { state: r.state, paid: false, xp: 0, coins: 0, leveledUp: false, failure: why };
  // the journal has a record for it, but that record already paid another mission today
  return { state: r.state, paid: false, xp: 0, coins: 0, leveledUp: false, failure: { reason: "sourceUsed" } };
}

/** The missions accepted on the game day (QH-6.6). */
export function acceptedMissions(state: Pick<GameState, "questAccepted">, dayKey: string): Set<MissionId> {
  const a = state.questAccepted;
  return new Set(a && a.day === dayKey ? (Object.keys(a.at) as MissionId[]) : []);
}

export type AcceptFailure = "notMission" | "notInSet" | "rest" | "done" | "notCatalog3" | "clockBehind";

/**
 * Accepts a mission of today's active set (QH-6.6): only a verifiable mission of a catalog-3 day, not on a rest day, not
 * one already paid. Gives nothing — no XP, no Coins, no history — and changes nothing else. Accepting again keeps the first
 * time. A mission of another mode cannot be accepted (its slot is not shown).
 */
export function acceptMission(state: GameState, id: string, currentDate: Date = new Date()): { state: GameState; ok: boolean; reason?: AcceptFailure } {
  const s = checkAndApplyDateResets(state, currentDate);
  const today = gameDayKey(s, currentDate);
  const qd = s.questDay;
  if (!isMissionId(id)) return { state: s, ok: false, reason: "notMission" };
  if (!qd || qd.day !== today || (qd.catalogVersion ?? 0) < 3) return { state: s, ok: false, reason: "notCatalog3" };
  if (s.isRestDay || qd.mode === "rest") return { state: s, ok: false, reason: "rest" };
  if (isClockBehind(s, currentDate)) return { state: s, ok: false, reason: "clockBehind" };
  if (!shownSet(s, today).core.includes(id)) return { state: s, ok: false, reason: "notInSet" };
  if (s.completedQuestsToday[id]) return { state: s, ok: false, reason: "done" };
  const at = s.questAccepted?.day === today ? s.questAccepted.at : {};
  if (at[id]) return { state: s, ok: true };
  return { state: { ...s, questAccepted: { day: today, at: { ...at, [id]: currentDate.toISOString() } } }, ok: true };
}

/**
 * The journal reports its trades (the game day of the earliest live trade, null when there is none), once it has been
 * read. Kept for the next day sets. A set made today before the journal ever reported (`studyPending`) gets its study
 * choice settled now, once; after that the choice stays for the day whatever the journal does (owner decision В11).
 * Changes nothing else and gives nothing.
 */
export function recordJournalTrades(state: GameState, firstTradeDay: string | null, currentDate: Date = new Date()): GameState {
  const s = checkAndApplyDateResets(state, currentDate);
  const today = gameDayKey(s, currentDate);
  let next: GameState = s.journalFirstTradeDay === firstTradeDay ? s : { ...s, journalFirstTradeDay: firstTradeDay };
  const day = next.questDay;
  if (day && day.day === today && day.studyPending) {
    const first = studyFirstFor(firstTradeDay !== null && firstTradeDay < today);
    const swap = (ids: string[]) => ids.map((id) => (id === "m_trade_review" || id === "m_observation" ? first : id));
    const { studyPending: _settled, ...rest } = day;
    next = { ...next, questDay: { ...rest, studyFirst: first, core: swap(day.core), ...(day.offered ? { offered: Array.from(new Set(swap(day.offered))) } : {}) } };
  }
  return next;
}

/** Trading days (0 = Monday … 6 = Sunday). Today's set stays; the choice applies from the next generated day. */
export function setTradingDays(state: GameState, days: number[]): GameState {
  const clean = Array.from(new Set(days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))).sort();
  return { ...state, tradingDays: clean };
}

/**
 * The result of a closed week challenge, written once into that week snapshot (QH-3). The journal is read by the page in
 * the next week; nothing is given for it (owner decision 5) and an existing result is never changed.
 */
export function recordWeekBossResult(state: GameState, week: string, result: NonNullable<WeekSnapshot["bossResult"]>, currentDate: Date = new Date()): GameState {
  const s = checkAndApplyDateResets(state, currentDate);
  const next = withBossResult(s.questWeeks, week, mondayOfKey(gameDayKey(s, currentDate)), result);
  if (!next) return s;
  // a won week leaves a trophy in the same write (QH-7): once per week, no XP or Coins
  const boss = next.find((w) => w.week === week)?.boss;
  const trophies = boss ? withWeekTrophy(s.weekTrophies, trophyFor(week, boss, result)) : null;
  if (!trophies || !boss) return { ...s, questWeeks: next };
  return { ...s, questWeeks: next, weekTrophies: trophies, chronicle: addChronicleEvent(s.chronicle, { type: "weekTrophy", boss, week }) };
}

/* ------------------------------------------------------------------ personal quests «My path» (QH-8.2) */

export type PersonalQuestFailure = StartFailure | AbandonFailure | RestartFailure | MarkFailure | NoteFailure | CompleteFailure | "badId" | "clockBehind" | "journalPending";

/**
 * Starts a personal quest on the account's game day (never another day). Only the run list changes: no XP, no Coins, no
 * history, no chronicle. The same `input.id` again returns the saved run (no double creation).
 */
export function createPersonalQuest(state: GameState, input: PQStartInput & { id: string }, currentDate: Date = new Date()): { state: GameState; ok: boolean; runId?: string; reason?: PersonalQuestFailure } {
  // a held calendar (damaged saved day, device day out of range) starts no 30-day period; the state is returned untouched
  if (savedGameDayDamaged(state) || clockDayOutOfRange(state, currentDate)) return { state, ok: false, reason: "outOfRange" };
  const s = checkAndApplyDateResets(state, currentDate);
  // a held run keeps its id: a new run never takes it
  if (heldIds(s).has(input.id)) return { state: s, ok: false, reason: "badId" };
  const res = createRun(runsInPlay(s.personalRuns ?? []), input, gameDayKey(s, currentDate), currentDate.toISOString());
  if ("failure" in res) return { state: res.failure === "outOfRange" ? state : s, ok: false, reason: res.failure };
  return { state: res.duplicate ? s : { ...s, personalRuns: keepHeldRuns(s.personalRuns ?? [], res.runs) }, ok: true, runId: res.run.id };
}

/** Ids of held runs (lib/personal-quests.ts runInCalendar): kept as saved, never reused by a new run. */
const heldIds = (s: GameState) => new Set((s.personalRuns ?? []).filter((r) => !runInCalendar(r)).map((r) => r.id));

/** Abandons a personal quest: kept in the history, its slot is free at once. Gives and takes nothing. */
export function abandonPersonalQuest(state: GameState, runId: string, currentDate: Date = new Date()): { state: GameState; ok: boolean; reason?: PersonalQuestFailure } {
  const s = checkAndApplyDateResets(state, currentDate);
  const res = abandonRun(runsInPlay(s.personalRuns ?? []), runId, gameDayKey(s, currentDate), currentDate.toISOString());
  if ("failure" in res) return { state: s, ok: false, reason: res.failure };
  return { state: { ...s, personalRuns: keepHeldRuns(s.personalRuns ?? [], res.runs) }, ok: true };
}

/** Starts an abandoned quest again (В-22): a new run with `newId`, its own 30 days from today, no progress. */
export function restartPersonalQuest(state: GameState, runId: string, newId: string, currentDate: Date = new Date()): { state: GameState; ok: boolean; runId?: string; reason?: PersonalQuestFailure } {
  if (savedGameDayDamaged(state) || clockDayOutOfRange(state, currentDate)) return { state, ok: false, reason: "outOfRange" };
  const s = checkAndApplyDateResets(state, currentDate);
  if (heldIds(s).has(newId)) return { state: s, ok: false, reason: "badId" };
  const res = restartRun(runsInPlay(s.personalRuns ?? []), runId, newId, gameDayKey(s, currentDate), currentDate.toISOString());
  if ("failure" in res) return { state: res.failure === "outOfRange" ? state : s, ok: false, reason: res.failure };
  return { state: res.duplicate ? s : { ...s, personalRuns: keepHeldRuns(s.personalRuns ?? [], res.runs) }, ok: true, runId: res.run.id };
}

/**
 * QH-8.3: «Mark done» of a self-reported quest — today's game day only, once (a second click or tab adds nothing). Not
 * while the device clock is behind the time already seen (no marks from a clock moved back). Gives nothing.
 */
export function markPersonalQuestDay(state: GameState, runId: string, currentDate: Date = new Date()): { state: GameState; ok: boolean; reason?: PersonalQuestFailure } {
  const s = checkAndApplyDateResets(state, currentDate);
  if (isClockBehind(s, currentDate)) return { state: s, ok: false, reason: "clockBehind" };
  const res = markSelfDay(runsInPlay(s.personalRuns ?? []), runId, gameDayKey(s, currentDate), currentDate.toISOString());
  if ("failure" in res) return { state: s, ok: false, reason: res.failure };
  return { state: res.duplicate ? s : { ...s, personalRuns: keepHeldRuns(s.personalRuns ?? [], res.runs) }, ok: true };
}

/** QH-8.3: the quest diary entry of today or yesterday (a note about yesterday never confirms it). Gives nothing. */
export function savePersonalQuestNote(
  state: GameState,
  runId: string,
  input: { day: string } & Partial<Record<PQNoteField, string>>,
  currentDate: Date = new Date()
): { state: GameState; ok: boolean; reason?: PersonalQuestFailure } {
  const s = checkAndApplyDateResets(state, currentDate);
  if (isClockBehind(s, currentDate)) return { state: s, ok: false, reason: "clockBehind" };
  const res = saveDayNote(runsInPlay(s.personalRuns ?? []), runId, input, gameDayKey(s, currentDate), currentDate.toISOString());
  if ("failure" in res) return { state: s, ok: false, reason: res.failure };
  return { state: { ...s, personalRuns: keepHeldRuns(s.personalRuns ?? [], res.runs) }, ok: true };
}

/**
 * QH-8.4 / QH-8.5: completes a personal quest from day 31 with the final report — once (a second click, tab or reload returns the
 * saved result). A data-confirmed run is counted from the Journal by the shared distribution (В-24) over all runs, the
 * records checked again; it waits while the Journal (or its cloud copy) is not read (`data` null). The result, the
 * report, the paid ledger entry, the XP and level, the category achievement (best rank) and one chronicle entry are all
 * saved in this one change (QH-8.5): it is applied under the lock shared by all tabs and only reported as given once it
 * is saved. The XP is variant C by rank and way of confirmation; no Coins, no daily stats, no mission history. A run
 * completed before QH-8.5 is never paid afterwards: completing it again returns its saved unpaid result.
 */
export function completePersonalQuest(
  state: GameState,
  runId: string,
  report: string,
  data: MissionData | null,
  currentDate: Date = new Date()
): {
  state: GameState;
  ok: boolean;
  result?: PQResult;
  upgraded?: boolean;
  duplicate?: boolean;
  /** XP paid by this completion (0 for a repeat or no rank). */
  xp?: number;
  leveledUp?: boolean;
  newLevel?: number;
  reason?: PersonalQuestFailure;
} {
  const s = checkAndApplyDateResets(state, currentDate);
  if (isClockBehind(s, currentDate)) return { state: s, ok: false, reason: "clockBehind" };
  const runs = runsInPlay(s.personalRuns ?? []);
  const run = runs.find((r) => r.id === runId);
  if (!run) return { state: s, ok: false, reason: "notFound" };
  const today = gameDayKey(s, currentDate);
  const tz = s.profile?.timezone;
  let marks = run.marks;
  let check = journalRecordCheck({ plans: [], notes: [], trades: [], timezone: tz });
  if (run.verification === "app" && run.status !== "completed") {
    if (!data) return { state: s, ok: false, reason: "journalPending" };
    marks = allocateAppMarks(runs, data, today, tz).marks.get(run.id) ?? [];
    check = journalRecordCheck(data);
  }
  const res = completeRun(runs, s.personalLedger ?? [], runId, report, marks, check, today, currentDate.toISOString());
  if ("failure" in res) return { state: s, ok: false, reason: res.failure };
  if (res.duplicate) return { state: s, ok: true, result: res.result, duplicate: true, upgraded: false, xp: 0, leveledUp: false };
  const ach = withAchievement(s.personalAchievements ?? {}, res.entry);
  // the XP of this run, once; level-ups as everywhere else
  const xp = res.entry.xp;
  let newXp = s.xp + xp;
  let level = s.level;
  let chronicle = addChronicleEvent(s.chronicle, { type: "personalPath", runId, category: res.entry.category, rank: res.entry.rank, days: res.entry.days, xp });
  while (newXp >= xpForNextLevel(level)) {
    newXp -= xpForNextLevel(level);
    level++;
    chronicle = addChronicleEvent(chronicle, { type: "levelUp", level });
  }
  return {
    state: { ...s, xp: newXp, level, chronicle, personalRuns: keepHeldRuns(s.personalRuns ?? [], res.runs), personalLedger: [...(s.personalLedger ?? []), res.entry], personalAchievements: ach.next },
    ok: true,
    result: res.result,
    upgraded: ach.upgraded,
    duplicate: false,
    xp,
    leveledUp: level > s.level,
    newLevel: level > s.level ? level : undefined,
  };
}

/** Saves the week challenge once per week (it does not change in the middle of a week). */
export function setWeekChallenge(state: GameState, challenge: WeekChallenge): GameState {
  if (state.questWeek && state.questWeek.week === challenge.week) return state;
  return { ...state, questWeek: challenge };
}

export function claimDailyReward(
  state: GameState,
  currentDate: Date = new Date()
): { state: GameState; claimedCoins: number } {
  let newState = checkAndApplyDateResets(state, currentDate);
  const todayStr = gameDayKey(newState, currentDate);

  // once a day; never for a day before the last claim; nothing while the clock is behind
  if (
    newState.lastRewardClaimDate === todayStr ||
    (newState.lastRewardClaimDate && todayStr < newState.lastRewardClaimDate) ||
    isClockBehind(newState, currentDate)
  ) {
    return { state: newState, claimedCoins: 0 };
  }

  const rewardIndex = newState.dailyRewardIndex % 7;
  const claimedCoins = Math.min(DAILY_REWARDS[rewardIndex], remainingDailyCoins(newState, todayStr));

  const chronicle = addChronicleEvent(newState.chronicle, {
    type: "dailyReward",
    coins: claimedCoins,
  });

  const updatedDailyStats = recordDailyStatEvent(newState.dailyStats, todayStr, {
    type: "rewardClaimed",
    coins: claimedCoins,
  });

  newState = withCoinLog(
    {
      ...newState,
      coins: newState.coins + claimedCoins,
      dailyRewardIndex: newState.dailyRewardIndex + 1,
      lastRewardClaimDate: todayStr,
      chronicle,
      dailyStats: updatedDailyStats,
    },
    { at: currentDate.toISOString(), source: "dailyReward", amount: claimedCoins }
  );

  return { state: newState, claimedCoins };
}

export function changePlan(
  state: GameState,
  plan: "Free" | "Pro" | "Elite"
): GameState {
  if (state.plan === plan) return state;

  const chronicle = addChronicleEvent(state.chronicle, {
    type: "planChanged",
    plan,
  });
  return {
    ...state,
    plan,
    chronicle,
  };
}

export function equipItem(
  state: GameState,
  itemId: number
): { state: GameState; newlyUnlocked: string[] } {
  const item = ITEMS[itemId];
  if (!item || state.level < item.reqLevel) {
    return { state, newlyUnlocked: [] };
  }

  const newEq = { ...state.equipment, [item.slot]: itemId };
  let chronicle = addChronicleEvent(state.chronicle, {
    type: "itemEquipped",
    itemId,
  });

  const nextState: GameState = {
    ...state,
    equipment: newEq,
    itemsEquippedCount: state.itemsEquippedCount + 1,
    chronicle,
  };

  return checkAchievements(nextState);
}

export function deletePost(state: GameState, postIndex: number): GameState {
  if (postIndex < 0 || postIndex >= state.posts.length) return state;
  const nextPosts = [...state.posts];
  nextPosts.splice(postIndex, 1);
  return {
    ...state,
    posts: nextPosts,
  };
}

export function unequipSlot(
  state: GameState,
  slot: string
): { state: GameState; newlyUnlocked: string[] } {
  if (state.equipment[slot] == null) {
    return { state, newlyUnlocked: [] };
  }

  const itemId = state.equipment[slot];
  const newEq = { ...state.equipment };
  delete newEq[slot];

  let chronicle = addChronicleEvent(state.chronicle, {
    type: "itemUnequipped",
    slot,
    itemId,
  });

  const nextState: GameState = {
    ...state,
    equipment: newEq,
    chronicle,
  };

  return checkAchievements(nextState);
}

export function applyLoadout(
  state: GameState,
  loadoutName: string
): { state: GameState; newlyUnlocked: string[] } {
  const targetEq = state.loadouts[loadoutName] || {};
  const nextState: GameState = {
    ...state,
    equipment: { ...targetEq },
    activeLoadout: loadoutName,
  };

  return checkAchievements(nextState);
}

export function saveLoadout(state: GameState, loadoutName: string): GameState {
  return {
    ...state,
    loadouts: {
      ...state.loadouts,
      [loadoutName]: { ...state.equipment },
    },
    activeLoadout: loadoutName,
  };
}

export function addPost(
  state: GameState,
  content: string
): { state: GameState; newlyUnlocked: string[] } {
  const trimmed = content.trim();
  if (!trimmed || trimmed.length > 280) {
    return { state, newlyUnlocked: [] };
  }

  let chronicle = addChronicleEvent(state.chronicle, {
    type: "postPublished",
  });

  const nextState: GameState = {
    ...state,
    posts: [trimmed, ...state.posts],
    chronicle,
  };

  return checkAchievements(nextState);
}

export function selectTitle(
  state: GameState,
  titleId: string
): GameState {
  if (!state.unlockedTitles.includes(titleId) || state.selectedTitle === titleId) {
    return state;
  }
  const chronicle = addChronicleEvent(state.chronicle, {
    type: "titleSelected",
    titleId,
  });
  return {
    ...state,
    selectedTitle: titleId,
    chronicle,
  };
}

export function checkAndUnlockTitles(
  state: GameState
): { state: GameState; newlyUnlockedTitles: string[] } {
  const newlyUnlockedTitles: string[] = [];
  const currentUnlocked = new Set(state.unlockedTitles);
  let chronicle = state.chronicle;

  TITLES_CATALOG.forEach((t) => {
    if (currentUnlocked.has(t.id)) return;

    let unlock = false;
    if (t.source === "level" && t.reqLevel && state.level >= t.reqLevel) {
      unlock = true;
    }
    if (t.source === "achievement" && t.reqAchievement && state.achievements[t.reqAchievement]) {
      unlock = true;
    }

    if (unlock) {
      currentUnlocked.add(t.id);
      newlyUnlockedTitles.push(t.id);
      chronicle = addChronicleEvent(chronicle, {
        type: "titleUnlocked",
        titleId: t.id,
      });
    }
  });

  if (newlyUnlockedTitles.length === 0) {
    return { state, newlyUnlockedTitles: [] };
  }

  return {
    state: {
      ...state,
      unlockedTitles: Array.from(currentUnlocked),
      chronicle,
    },
    newlyUnlockedTitles,
  };
}

export function updateProfileInfo(
  state: GameState,
  name: string,
  bio: string
): GameState {
  const trimmedName = name.trim();
  const finalName =
    trimmedName && isValidLatinNickname(trimmedName) ? trimmedName : state.name;
  const finalBio = bio.trim() ? bio.slice(0, 160) : null;

  const changed = finalName !== state.name || finalBio !== state.bio;
  let chronicle = state.chronicle;

  if (changed) {
    chronicle = addChronicleEvent(chronicle, { type: "profileUpdated" });
  }

  return {
    ...state,
    name: finalName,
    bio: finalBio,
    chronicle,
  };
}

/** Trims, joins repeated spaces; null when empty or longer than the limit (owner decision 2026-11-12: 80). */
export function normalizeGoalTitle(title: string): string | null {
  const t = (title || "").replace(/\s+/g, " ").trim();
  if (!t || t.length > GAME_CONFIG.CUSTOM_GOAL_TITLE_MAX) return null;
  return t;
}

function newGoalId(): string {
  const c = typeof globalThis !== "undefined" ? (globalThis as { crypto?: Crypto }).crypto : undefined;
  if (c?.randomUUID) return `goal_${c.randomUUID()}`;
  return `goal_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function addCustomGoal(
  state: GameState,
  title: string,
  category: string,
  currentDate: Date = new Date()
): GameState {
  if (state.customGoals.length >= GAME_CONFIG.MAX_CUSTOM_GOALS) return state;
  const clean = normalizeGoalTitle(title);
  if (!clean) return state;
  const newGoal: CustomGoal = {
    id: newGoalId(),
    title: clean,
    category,
    createdAt: gameDayKey(state, currentDate),
  };
  return {
    ...state,
    customGoals: [...state.customGoals, newGoal],
  };
}

export function removeCustomGoal(state: GameState, goalId: string): GameState {
  return {
    ...state,
    customGoals: state.customGoals.filter((g) => g.id !== goalId),
  };
}

export interface NoteRewardResult {
  state: GameState;
  xpAwarded: number;
  leveledUp: boolean;
  newLevel?: number;
  newlyUnlocked: string[];
}

export function recordNoteSaved(
  state: GameState,
  note: any,
  allNotes: any[],
  currentDate: Date = new Date()
): NoteRewardResult {
  let newState = checkAndApplyDateResets(state, currentDate);
  const todayStr = gameDayKey(newState, currentDate);

  let isPlausible = !isClockBehind(newState, currentDate);
  const bodyText = (note.body || "").trim();

  if (bodyText.length < 80) {
    isPlausible = false;
  }

  // Duplicate body check
  const isDuplicate = allNotes.some(
    (other) => other.id !== note.id && (other.body || "").trim() === bodyText
  );
  if (isDuplicate) {
    isPlausible = false;
  }

  // Daily cap check (max 1 per day for Knowledge XP)
  const todayRecord = newState.dailyStats[todayStr];
  const notesTodayXpCount = todayRecord?.questsCompleted?.["knowledge_note"] || 0;
  if (notesTodayXpCount >= 1) {
    isPlausible = false;
  }

  let xpAwarded = 0;
  let leveledUp = false;
  let newLevel: number | undefined;

  if (isPlausible) {
    xpAwarded = GAME_CONFIG.NOTE_KNOWLEDGE_XP;
    let newXp = newState.xp + xpAwarded;
    let currentLvl = newState.level;
    let chronicle = newState.chronicle;

    while (newXp >= xpForNextLevel(currentLvl)) {
      newXp -= xpForNextLevel(currentLvl);
      currentLvl++;
      leveledUp = true;
      chronicle = addChronicleEvent(chronicle, {
        type: "levelUp",
        level: currentLvl,
      });
    }

    const updatedDailyStats = recordDailyStatEvent(newState.dailyStats, todayStr, {
      type: "questDone",
      category: "knowledge_note",
      xp: xpAwarded,
      coins: 0,
    });

    newState = {
      ...newState,
      xp: newXp,
      level: currentLvl,
      chronicle,
      dailyStats: updatedDailyStats,
    };

    if (leveledUp) {
      newLevel = currentLvl;
    }
  }

  // Session Review template note body >= 80 chars auto-closes q_reflect — only for a day set from before catalog 3.
  // On a catalog-3 day «Day review» is a mission: it is paid only by claimMissions (the active set, the ledger of
  // sources, three a day, the QH-6.2 text rules), never here (found by the new-user acceptance test).
  const catalog3Day = newState.questDay?.day === todayStr && (newState.questDay.catalogVersion ?? 0) >= 3;
  if (
    !catalog3Day &&
    note.templateKey === "session_review" &&
    bodyText.length >= 80 &&
    !newState.completedQuestsToday["q_reflect"]
  ) {
    const res = completeQuest(
      newState,
      "q_reflect",
      "10 минут рефлексии",
      "psychology",
      QUEST_XP,
      QUEST_COINS,
      currentDate
    );
    newState = res.state;
  }

  // First note achievement
  if (!newState.achievements["firstNote"]) {
    newState.achievements = { ...newState.achievements, firstNote: true };
    newState.chronicle = addChronicleEvent(newState.chronicle, {
      type: "achievementUnlocked",
      achievementId: "firstNote",
    });
  }

  const { state: finalState, newlyUnlocked } = checkAchievements(
    newState,
    [],
    [...allNotes, note]
  );

  return {
    state: finalState,
    xpAwarded,
    leveledUp,
    newLevel,
    newlyUnlocked,
  };
}

export interface TradeRewardResult {
  state: GameState;
  xpAwarded: number;
  questClosed: boolean;
  leveledUp: boolean;
  newLevel?: number;
  newlyUnlocked: string[];
}

export function recordLoggedTrade(
  state: GameState,
  trade: {
    id: string;
    accountId: string;
    instrument: string;
    direction: string;
    openedAt: string;
    verification: string;
  },
  allTrades: any[],
  currentDate: Date = new Date()
): TradeRewardResult {
  let newState = checkAndApplyDateResets(state, currentDate);
  const todayStr = gameDayKey(newState, currentDate);

  // Trades from an import file never give rewards (no XP, no quest, no achievement): rewards are only for actions
  // inside AYRA, otherwise a level could be farmed by uploading a file (owner decision 2026-10-14).
  if (trade.verification === "imported") {
    return { state: newState, xpAwarded: 0, questClosed: false, leveledUp: false, newlyUnlocked: [] };
  }

  // 1. Anti-farm validation
  let isPlausible = !isClockBehind(newState, currentDate);

  const tradeOpenedMs = new Date(trade.openedAt).getTime();
  if (isNaN(tradeOpenedMs) || tradeOpenedMs > currentDate.getTime() + 24 * 60 * 60 * 1000) {
    isPlausible = false;
  }

  const isDuplicate = allTrades.some(
    (other) =>
      other.id !== trade.id &&
      other.accountId === trade.accountId &&
      other.instrument === trade.instrument &&
      other.direction === trade.direction &&
      Math.abs(new Date(other.openedAt).getTime() - tradeOpenedMs) < 60 * 1000
  );
  if (isDuplicate) {
    isPlausible = false;
  }

  const todayRecord = newState.dailyStats[todayStr];
  const tradesTodayXpCount = todayRecord?.questsCompleted?.["trading_trade"] || 0;
  if (tradesTodayXpCount >= GAME_CONFIG.MAX_DAILY_TRADE_XP_COUNT) {
    isPlausible = false;
  }

  let xpAwarded = 0;
  let leveledUp = false;
  let newLevel: number | undefined;

  if (isPlausible) {
    const multiplier =
      GAME_CONFIG.VERIFICATION_XP_MULTIPLIER[trade.verification] || 1.0;
    xpAwarded = Math.round(GAME_CONFIG.TRADE_BASE_XP * multiplier);

    let newXp = newState.xp + xpAwarded;
    let currentLvl = newState.level;

    let chronicle = newState.chronicle;

    while (newXp >= xpForNextLevel(currentLvl)) {
      newXp -= xpForNextLevel(currentLvl);
      currentLvl++;
      leveledUp = true;
      chronicle = addChronicleEvent(chronicle, {
        type: "levelUp",
        level: currentLvl,
      });
    }

    const updatedDailyStats = recordDailyStatEvent(newState.dailyStats, todayStr, {
      type: "questDone",
      category: "trading_trade",
      xp: xpAwarded,
      coins: 0,
    });

    newState = {
      ...newState,
      xp: newXp,
      level: currentLvl,
      chronicle,
      dailyStats: updatedDailyStats,
    };

    if (leveledUp) {
      newLevel = currentLvl;
    }
  }

  // 2. Auto-close q_tradelog quest idempotently, and only with a believable trade: not a duplicate, not dated in the
  // future (the daily XP cap above does not matter here: the quest closes once a day anyway)
  let questClosed = false;
  let questUnlocked: string[] = [];
  const isGenuineTrade = !isNaN(tradeOpenedMs) && tradeOpenedMs <= currentDate.getTime() + 24 * 60 * 60 * 1000 && !isDuplicate;

  if (isGenuineTrade && !newState.completedQuestsToday["q_tradelog"]) {
    const questRes = completeQuest(
      newState,
      "q_tradelog",
      "Запись сделки в журнал",
      "trading",
      QUEST_XP,
      QUEST_COINS,
      currentDate
    );
    newState = questRes.state;
    questClosed = true;
    if (questRes.leveledUp) {
      leveledUp = true;
      newLevel = questRes.newLevel;
    }
    questUnlocked = questRes.newlyUnlocked;
  }

  // 3. First trade achievement
  if (!newState.achievements["firstTrade"]) {
    newState.achievements = { ...newState.achievements, firstTrade: true };
    newState.chronicle = addChronicleEvent(newState.chronicle, {
      type: "achievementUnlocked",
      achievementId: "firstTrade",
    });
    questUnlocked.push("firstTrade");
  }

  const { state: finalState, newlyUnlocked: achUnlocked } = checkAchievements(newState);

  const allNewlyUnlocked = Array.from(
    new Set([...questUnlocked, ...achUnlocked])
  );

  return {
    state: finalState,
    xpAwarded,
    questClosed,
    leveledUp,
    newLevel,
    newlyUnlocked: allNewlyUnlocked,
  };
}
