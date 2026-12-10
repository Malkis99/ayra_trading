/** SYNC-01 contracts only: importing this module performs no I/O and enables no adapter. */
import type { GameState, ProfileState } from "@/lib/game";
import type { JournalSnapshot } from "@/lib/journal/types";

export const SYNC_REGISTRY_VERSION = 1;
export const DOMAIN_CONTRACTS = Object.freeze({
  profile: { authority: "server-profile", write: "field-cas", required: true },
  preferences: { authority: "server-preferences", write: "field-cas", required: true },
  character: { authority: "server-catalog-and-selection", write: "validated-selection", required: true },
  economy: { authority: "server-ledger", write: "reward-intent", required: true },
  quests: { authority: "server-day", write: "state-transition", required: true },
  personal: { authority: "server-run", write: "state-transition", required: true },
  achievements: { authority: "server-achievement-evidence", write: "server-only", required: true },
  history: { authority: "server-events-and-legacy-archive", write: "server-only", required: true },
  journal: { authority: "server-journal-revisions", write: "record-cas", required: true },
  market: { authority: "server-market-user-data", write: "record-cas", required: true },
  academy: { authority: "server-attempts", write: "state-transition", required: true },
  notifications: { authority: "server-notification-preferences", write: "field-cas", required: true },
  legacy: { authority: "private-legacy-archive", write: "archive-only", required: true },
  entitlements: { authority: "verified-entitlement-or-unknown", write: "server-only", required: false },
  device: { authority: "device-only", write: "never-upload", required: false },
} as const);
export type SyncDomain = keyof typeof DOMAIN_CONTRACTS;
export const ACCOUNT_DOMAINS: readonly SyncDomain[] = Object.freeze(
  (Object.keys(DOMAIN_CONTRACTS) as SyncDomain[]).filter((d) => DOMAIN_CONTRACTS[d].required),
);
export function isSyncDomain(value: unknown): value is SyncDomain {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(DOMAIN_CONTRACTS, value);
}
export type FieldPolicy = "field-cas" | "catalog-selection" | "server-projection" | "state-transition" | "evidence" | "legacy-claim" | "composite" | "derived" | "device-only";
interface FieldContract { readonly domain: SyncDomain; readonly policy: FieldPolicy }
const field = (domain: SyncDomain, policy: FieldPolicy): FieldContract => Object.freeze({ domain, policy });
const profile = field("profile", "field-cas");
const projection = field("economy", "server-projection");
const quest = field("quests", "state-transition");
const character = field("character", "catalog-selection");
const evidence = field("achievements", "evidence");
const history = field("history", "evidence");
const personal = field("personal", "state-transition");
const legacy = field("legacy", "legacy-claim");
const device = field("device", "device-only");

/** Complete at compile time: a new GameState field needs an explicit authority decision. */
export const GAME_FIELD_CONTRACTS = Object.freeze({
  name: profile, bio: profile, path: profile,
  level: projection, xp: projection, coins: projection,
  createdAt: legacy,
  completedQuestsToday: quest, passedQuestsToday: quest, replacementsUsedToday: quest,
  questReplacements: quest, lastQuestDate: quest,
  weeklyQuestCount: projection, lastWeeklyResetDate: quest,
  dailyRewardIndex: projection, lastRewardClaimDate: projection,
  plan: field("entitlements", "server-projection"),
  equipment: character, frame: character, title: legacy, unlockedTitles: evidence,
  selectedTitle: character, background: character, loadouts: character, activeLoadout: character,
  // This counts equip actions, NOT occupied slots. Its unverifiable legacy baseline is a claim.
  itemsEquippedCount: field("character", "evidence"),
  achievements: evidence, rewardedScreenshotHashes: field("economy", "evidence"),
  posts: legacy, chronicle: history,
  currentStreak: projection, bestStreak: projection, streakShieldsAvailable: projection,
  lastShieldResetDate: projection, isRestDay: quest,
  history, customGoals: personal, statSnapshots: history, dailyStats: history,
  onboarding: field("profile", "composite"), profile: field("profile", "composite"),
  aiConsent: field("profile", "evidence"), profileDetails: profile,
  lastSeenAt: device, firstActions: field("economy", "evidence"),
  coinLog: history, coinLogSince: history, questDay: quest,
  journalFirstTradeDay: field("journal", "derived"), missionLedger: field("economy", "evidence"),
  questAccepted: quest, questWeek: quest, questDays: history, questWeeks: history,
  weekTrophies: evidence, tradingDays: quest,
  personalRuns: personal, personalLedger: field("personal", "evidence"), personalAchievements: evidence,
  rev: device,
} satisfies Record<keyof GameState, FieldContract>);

export const PROFILE_FIELD_CONTRACTS = Object.freeze({
  appearance: character,
  minorMode: field("profile", "server-projection"),
  timezone: field("preferences", "field-cas"),
} satisfies Record<keyof ProfileState, FieldContract>);

export const JOURNAL_FIELD_CONTRACTS = Object.freeze({
  schemaVersion: device,
  primaryPropAccountId: field("journal", "field-cas"),
  preferences: field("journal", "field-cas"),
  settingsUpdatedAt: field("journal", "evidence"),
  accounts: field("journal", "field-cas"), trades: field("journal", "field-cas"),
  strategies: field("journal", "field-cas"), noTrades: field("journal", "field-cas"),
  plans: field("journal", "field-cas"), weekPlans: field("journal", "field-cas"),
  notes: field("journal", "field-cas"), attachments: field("journal", "field-cas"),
} satisfies Record<keyof JournalSnapshot, FieldContract>);

/** No inferred/default classification for new or malformed paths. This does not authorize writes. */
export function gameFieldContract(path: string): FieldContract | null {
  const prefix = "GameState.";
  if (!path.startsWith(prefix)) return null;
  const key = path.slice(prefix.length);
  return Object.prototype.hasOwnProperty.call(GAME_FIELD_CONTRACTS, key)
    ? GAME_FIELD_CONTRACTS[key as keyof GameState] : null;
}
