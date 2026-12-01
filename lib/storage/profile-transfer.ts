import { planDrafts } from "./plan-drafts";
import { AppStorage, parseKey, validateUserId, STORAGE_SCHEMA_KEY, GUEST_SPACE_ID } from "./index";
import { IndexedDBAttachmentRepository } from "./indexeddb-repository";
import { INITIAL_GAME_STATE } from "@/lib/game";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import { focusStorage, type FocusSnapshot } from "./market-focus";

const GAME_KEY = "ayra_demo_v1";
const JOURNAL_KEY = "ayra_journal_v1";

/**
 * Account-space key recording the decision made on /profile-select,
 * so the screen is offered at most once per account on this device.
 */
export const PROFILE_CHOICE_KEY = "ayra_profile_choice";
export type ProfileChoice = "copied" | "fresh";

export interface SpaceSummary {
  hasData: boolean;
  nickname: string | null;
  level: number;
  tradesCount: number;
  onboardingStatus: string;
  appearance: unknown;
  equipment: Record<string, number>;
}

function readJson(key: string, userId: string | null): any {
  try {
    const raw = AppStorage.getItem(key, userId);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Summarizes the game/journal data stored in a space (null = guest).
 * A space "has data" only if it differs from what a fresh app writes on first load.
 */
/** Live journal records of one kind (soft-deleted tombstones do not count as data). */
function liveCount(journal: Record<string, unknown> | null, key: string): number {
  const list = journal?.[key];
  return Array.isArray(list) ? list.filter((r) => !(r && typeof r === "object" && (r as { deletedAt?: unknown }).deletedAt)).length : 0;
}

export function summarizeSpace(userId: string | null): SpaceSummary {
  const game = readJson(GAME_KEY, userId);
  const journal = readJson(JOURNAL_KEY, userId);

  const onboardingStatus: string = game?.onboarding?.status || "none";
  const level = typeof game?.level === "number" ? game.level : 1;
  const name = typeof game?.name === "string" ? game.name.trim() : "";
  const tradesCount = liveCount(journal, "trades");
  const journalItems = tradesCount + liveCount(journal, "accounts") + liveCount(journal, "notes");

  const gameHasData =
    !!game &&
    (onboardingStatus !== "none" ||
      level > 1 ||
      (game.xp ?? 0) > 0 ||
      (game.coins ?? 0) > 0 ||
      (name !== "" && name !== INITIAL_GAME_STATE.name));

  return {
    hasData: gameHasData || journalItems > 0,
    nickname: name || null,
    level,
    tradesCount,
    onboardingStatus,
    appearance: game?.profile?.appearance ?? null,
    equipment: game?.equipment && typeof game.equipment === "object" ? game.equipment : {},
  };
}

export function getProfileChoice(userId: string): ProfileChoice | null {
  const value = AppStorage.getItem(PROFILE_CHOICE_KEY, userId);
  return value === "copied" || value === "fresh" ? value : null;
}

export function setProfileChoice(userId: string, choice: ProfileChoice): void {
  AppStorage.setItem(PROFILE_CHOICE_KEY, choice, userId);
}

/**
 * True when the account on this device has no progress beyond onboarding answers:
 * no levels, XP or Coins earned and no journal entries.
 */
export function accountHasProgress(userId: string): boolean {
  const game = readJson(GAME_KEY, userId);
  const journal = readJson(JOURNAL_KEY, userId);
  const journalItems = ["trades", "accounts", "notes"].reduce((sum, k) => sum + liveCount(journal, k), 0);
  const level = typeof game?.level === "number" ? game.level : 1;
  return journalItems > 0 || level > 1 || (game?.xp ?? 0) > 0 || (game?.coins ?? 0) > 0;
}

/**
 * True when the user may be offered to transfer the guest profile into the account
 * (/profile-select after onboarding, or "Copy to account" in Settings): the guest space holds
 * real data, no decision was recorded, and the account has no progress of its own yet.
 * It never applies before the account finished onboarding: a new account always starts at /awakening.
 */
export function shouldOfferProfileSelect(userId: string): boolean {
  if (typeof window === "undefined") return false;
  if (getProfileChoice(userId)) return false;
  if (accountHasProgress(userId)) return false;
  return summarizeSpace(null).hasData;
}

/** True when the account finished onboarding on this device. */
export function isAccountOnboarded(userId: string): boolean {
  return readJson(GAME_KEY, userId)?.onboarding?.status === "done";
}

/**
 * Lists guest-space app keys that belong to the guest profile (excludes device keys,
 * the schema tag and any non-AYRA keys such as auth session storage).
 */
export function listGuestDataKeys(): string[] {
  if (typeof window === "undefined") return [];
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k || !k.startsWith("ayra_") || k === STORAGE_SCHEMA_KEY) continue;
    const parsed = parseKey(k);
    if (parsed.isGuest && !parsed.isDevice) keys.push(k);
  }
  return keys;
}

/**
 * The guest's JOURNAL keys that move into the account (owner decision 2026-10-25, variant A): trades, accounts,
 * strategies, notes, plans, import history and the Journal's own view settings. The guest's level, XP, Coins,
 * quests, items, profile and onboarding (ayra_demo_v1) and social data stay with the guest.
 */
export const GUEST_JOURNAL_KEYS = [
  JOURNAL_KEY,
  "ayra_import_batches",
  "ayra_import_mappings",
  "ayra_journal_unit",
  "ayra_journal_last_account",
  "ayra_journal_last_instrument",
  "ayra_journal_kpi_period",
  "ayra_journal_density",
  "ayra_prop_toasts_v1",
] as const;

/**
 * Copies the guest JOURNAL (IndexedDB screenshots, then the journal keys) into the account space and reloads this
 * tab's providers from it. Level, XP and Coins of the guest are NOT copied. The copied records are written outside
 * the repository, so the caller hands them to the cloud queue (useJournal().adoptCopiedJournal) — they then go up
 * like any other change and the cloud badge tells the truth. Guest data is left untouched.
 * The account space must be the active space.
 */
export async function copyGuestToAccount(
  userId: string
): Promise<{ copiedKeys: number; copiedAttachments: number; failedAttachments: number }> {
  validateUserId(userId);
  if (AppStorage.getActiveSpaceId() !== `account:${userId}`) {
    throw new Error("copyGuestToAccount requires the target account to be the active space.");
  }

  let copiedAttachments = 0;
  let failedAttachments = 0;
  try {
    const guestRepo = new IndexedDBAttachmentRepository(null);
    const accountRepo = new IndexedDBAttachmentRepository(userId);
    const metadata = await guestRepo.getAllMetadata();
    for (const meta of metadata) {
      try {
        const record = await guestRepo.getAttachment(meta.id);
        if (!record) continue;
        const existing = await accountRepo.getAttachment(record.id);
        if (!existing) await accountRepo.addAttachment(record);
        copiedAttachments++;
      } catch {
        failedAttachments++;
      }
    }
  } catch {
    // IndexedDB unavailable: localStorage data is still copied
  }

  // Synchronous from here on: copy keys and reload providers before any provider can save
  // its in-memory (empty) account state over the copied data.
  const keys = listGuestDataKeys().filter((k) => (GUEST_JOURNAL_KEYS as readonly string[]).includes(k));
  for (const key of keys) {
    const value = AppStorage.getItem(key, null);
    if (value === null) continue;
    AppStorage.setItem(key, value, userId);
  }
  const spaceId = AppStorage.getActiveSpaceId();
  spaceTabChannel.notifyLocal(spaceId, spaceId);

  return { copiedKeys: keys.length, copiedAttachments, failedAttachments };
}


export interface GuestExport {
  app: "AYRA";
  kind: "guest-device-data";
  version: 1;
  exportedAt: string;
  attachmentsCount: number;
  data: Record<string, unknown>;
  marketFocus: FocusSnapshot;
}

/**
 * Builds a JSON export of the guest profile. Screenshot files are not included (binary);
 * only their count is reported.
 */
export async function exportGuestData(): Promise<GuestExport> {
  // Failure is explicit: never download a file pretending to include unreadable local Focus.
  const marketFocus = await focusStorage.exportSpace(GUEST_SPACE_ID);
  const data: Record<string, unknown> = {};
  for (const key of listGuestDataKeys()) {
    const raw = AppStorage.getItem(key, null);
    if (raw === null) continue;
    try {
      data[key] = JSON.parse(raw);
    } catch {
      data[key] = raw;
    }
  }

  let attachmentsCount = 0;
  try {
    attachmentsCount = (await new IndexedDBAttachmentRepository(null).getAllMetadata()).length;
  } catch {
    // IndexedDB unavailable
  }

  return {
    app: "AYRA",
    kind: "guest-device-data",
    version: 1,
    exportedAt: new Date().toISOString(),
    attachmentsCount,
    data,
    marketFocus,
  };
}

/**
 * Empties the attachments store of a space's database without creating the database
 * when it does not exist (a store-less database would break later opens).
 */
function clearAttachmentStore(dbName: string): Promise<void> {
  return new Promise((resolve) => {
    const idb = typeof window !== "undefined" ? window.indexedDB : undefined;
    if (!idb) {
      resolve();
      return;
    }
    const request = idb.open(dbName);
    request.onupgradeneeded = () => {
      request.transaction?.abort();
    };
    request.onerror = () => resolve();
    request.onsuccess = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("attachments")) {
        db.close();
        resolve();
        return;
      }
      const tx = db.transaction("attachments", "readwrite");
      tx.objectStore("attachments").clear();
      tx.oncomplete = tx.onerror = tx.onabort = () => {
        db.close();
        resolve();
      };
    };
  });
}

/**
 * Deletes the guest profile from this device. Only allowed while an account is active,
 * so no in-memory provider can write the guest data back.
 */
export async function deleteGuestData(): Promise<{ removedKeys: number }> {
  if (AppStorage.getActiveSpaceId() === GUEST_SPACE_ID) {
    throw new Error("deleteGuestData requires an account to be the active space.");
  }
  const keys = listGuestDataKeys();
  await focusStorage.clearSpace(GUEST_SPACE_ID);
  await planDrafts.clear(GUEST_SPACE_ID);
  for (const key of keys) AppStorage.removeItem(key, null);
  await clearAttachmentStore(AppStorage.getAttachmentDbName(null));
  return { removedKeys: keys.length };
}

/**
 * Deletes an account's data from this device (not from the cloud).
 * The account must no longer be the active space (sign out first).
 */
export async function deleteAccountDeviceData(userId: string): Promise<{ removedKeys: number }> {
  validateUserId(userId);
  if (AppStorage.getActiveSpaceId() === `account:${userId}`) {
    throw new Error("deleteAccountDeviceData requires signing out of the account first.");
  }
  const prefix = `ayra:${userId}:`;
  await focusStorage.clearSpace(`account:${userId}`);
  await planDrafts.clear(`account:${userId}`);
  const keys: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(prefix)) keys.push(k);
  }
  for (const k of keys) localStorage.removeItem(k);
  await clearAttachmentStore(AppStorage.getAttachmentDbName(userId));
  return { removedKeys: keys.length };
}
