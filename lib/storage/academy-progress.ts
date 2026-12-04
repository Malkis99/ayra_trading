import { AppStorage, buildKey, GUEST_SPACE_ID, parseKey, validateUserId, type StorageSpace } from "./index";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import { emptyProgress, readProgress, serializeProgress, type AcademyProgress, type ProgressReading } from "@/lib/academy/progress";

/**
 * AC-4a: Academy Learning Progress on this device, one record per storage space (guest, or account:<id>) under the space's
 * own key, so signing in, out or into another account never shows another space's progress. The keys start with «ayra_»:
 * the guest profile's export and erase and an account's erase on this device already take them.
 *
 * Writes are honest: a change is only reported saved after the browser stored it and it reads back the same. A full or
 * blocked storage, another active space, a deleted account or a record of a newer app version leave everything as it was.
 */
export const ACADEMY_PROGRESS_KEY = "ayra_academy_progress_v1";
/** One slot: a stored record this version could not read, kept aside before anything new is written over it. */
export const ACADEMY_PROGRESS_BACKUP_KEY = "ayra_academy_progress_unreadable";
const CHANGED_EVENT = "ayra:academy-progress";

function spaceOf(spaceId: string): StorageSpace {
  if (spaceId === GUEST_SPACE_ID) return { isGuest: true };
  if (!spaceId.startsWith("account:")) throw new Error(`Not a storage space: ${spaceId}`);
  const userId = spaceId.slice("account:".length);
  validateUserId(userId);
  return { isGuest: false, userId };
}

export interface ProgressSnapshot {
  space: string;
  /** False when the browser storage cannot be read at all (blocked, private mode limits, no window). */
  available: boolean;
  reading: ProgressReading;
}

const cache = new Map<string, { raw: string | null; snapshot: ProgressSnapshot }>();

/** The space's progress as stored now. The same object is returned while nothing changed (for useSyncExternalStore). */
export function readAcademyProgress(spaceId: string): ProgressSnapshot {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(buildKey(spaceOf(spaceId), ACADEMY_PROGRESS_KEY));
  } catch {
    const cached = cache.get(spaceId);
    if (cached && !cached.snapshot.available) return cached.snapshot;
    const snapshot: ProgressSnapshot = { space: spaceId, available: false, reading: { status: "empty", progress: emptyProgress() } };
    cache.set(spaceId, { raw: null, snapshot });
    return snapshot;
  }
  const cached = cache.get(spaceId);
  if (cached && cached.snapshot.available && cached.raw === raw) return cached.snapshot;
  const snapshot: ProgressSnapshot = { space: spaceId, available: true, reading: readProgress(raw) };
  cache.set(spaceId, { raw, snapshot });
  return snapshot;
}

export type ProgressWrite =
  | { ok: true; progress: AcademyProgress }
  | { ok: false; reason: "space" | "deleted" | "unavailable" | "future" | "full" };

/**
 * Reads the space's record, applies the change and stores it, in one synchronous step: another tab's change made in the
 * meantime is read first and kept. Refused unless the space is still the active one.
 */
export function updateAcademyProgress(spaceId: string, change: (progress: AcademyProgress) => AcademyProgress): ProgressWrite {
  if (typeof window === "undefined" || AppStorage.getActiveSpaceId() !== spaceId) return { ok: false, reason: "space" };
  const space = spaceOf(spaceId);
  if (!space.isGuest && AppStorage.isAccountDeleted(space.userId)) return { ok: false, reason: "deleted" };
  const key = buildKey(space, ACADEMY_PROGRESS_KEY);
  let storage: Storage;
  let raw: string | null;
  try {
    storage = window.localStorage;
    raw = storage.getItem(key);
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  const reading = readProgress(raw);
  if (reading.status === "future") return { ok: false, reason: "future" };
  if (reading.status === "corrupt" && raw !== null) {
    try {
      storage.setItem(buildKey(space, ACADEMY_PROGRESS_BACKUP_KEY), raw);
    } catch {
      return { ok: false, reason: "unavailable" };
    }
  }
  const next = change(reading.progress);
  const text = serializeProgress(next);
  if (text === null) return { ok: false, reason: "full" };
  try {
    storage.setItem(key, text);
    if (storage.getItem(key) !== text) return { ok: false, reason: "unavailable" };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
  window.dispatchEvent(new CustomEvent(CHANGED_EVENT, { detail: spaceId }));
  return { ok: true, progress: readProgress(text).progress };
}

/**
 * Calls back when the active space's progress may have changed: a write in this tab, a write in another tab (the browser's
 * storage event), a switch of space in this or another tab, or an erase of the stored keys.
 */
export function subscribeAcademyProgress(changed: () => void): () => void {
  const local = () => changed();
  const other = (event: StorageEvent) => {
    if (event.key === null || parseKey(event.key).keyName === ACADEMY_PROGRESS_KEY) changed();
  };
  window.addEventListener(CHANGED_EVENT, local);
  window.addEventListener("storage", other);
  const unsubscribe = spaceTabChannel.subscribe(() => changed());
  return () => {
    window.removeEventListener(CHANGED_EVENT, local);
    window.removeEventListener("storage", other);
    unsubscribe();
  };
}
