import { AppStorage, GUEST_SPACE_ID, validateUserId } from "./index";
import { FenceError, fenceHolds, fenceReadable, fenceWritable, readFenced, subscribeFence, writeFenced, type EraseState } from "./space-fence";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import { emptyProgress, ProgressConflict, ProgressFull, readProgress, serializeProgress, type AcademyProgress, type ProgressReading } from "@/lib/academy/progress";

/**
 * AC-4a: Academy Learning Progress on this device, one record per storage space (guest, or account:<id>), kept in the space
 * fence (lib/storage/space-fence.ts): one IndexedDB transaction reads the record, applies the change and stores it, for all
 * tabs one after another, and an erase of the space (account erase, guest delete) deletes it and refuses every write begun
 * before. Contract: docs/academy-ac4a-progress.md.
 *
 * Writes are honest: a change is reported saved only after its transaction committed. A missing browser feature, another
 * active space, a deleted or erased account, an erase of the space that did not finish, a conflict with another tab, a record of a newer app version or a full record
 * leave everything as it was and are reported as such.
 */
export const ACADEMY_RECORD = "academy-progress";
/** Stored texts a write could not keep as they were (unreadable, or partly unreadable), kept aside first. */
export const ACADEMY_BACKUPS = "academy-progress-backups";
export const MAX_BACKUPS = 2;
/** A stored text longer than this is not copied aside: the write is refused instead (nothing is lost silently). */
export const MAX_BACKUP_BYTES = 256 * 1024;

export interface ProgressBackup {
  at: string;
  raw: string;
}

function checkSpace(spaceId: string) {
  if (spaceId === GUEST_SPACE_ID) return;
  if (!spaceId.startsWith("account:")) throw new Error(`Not a storage space: ${spaceId}`);
  validateUserId(spaceId.slice("account:".length));
}

export type ProgressSupport = "ok" | "unsupported" | "unreadable" | "erasing";

export interface ProgressSnapshot {
  space: string;
  /** The epoch the space was read in: writes based on this snapshot name it (lib/storage/space-fence.ts). */
  epoch: number;
  /**
   * ok: read, and writes are possible; unsupported: this browser cannot keep progress reliably; unreadable: reading failed;
   * erasing: an erase of this space's device data stopped before it finished, and nothing is saved until it is repeated.
   */
  support: ProgressSupport;
  /** True when the record was read (whether or not writes are possible). */
  available: boolean;
  reading: ProgressReading;
  /** How many stored texts were kept aside as backups. */
  backups: number;
}

const snapshots = new Map<string, ProgressSnapshot>();
const loads = new Map<string, Promise<ProgressSnapshot>>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function backupsOf(raw: string | null | undefined): ProgressBackup[] {
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list.filter((b): b is ProgressBackup => !!b && typeof b.at === "string" && typeof b.raw === "string") : [];
  } catch {
    return [];
  }
}

function snapshotOf(space: string, epoch: number, raw: string | null, backups: string | null | undefined, erase: EraseState = "done"): ProgressSnapshot {
  const support: ProgressSupport = !fenceWritable() ? "unsupported" : erase === "started" ? "erasing" : "ok";
  return { space, epoch, support, available: true, reading: readProgress(raw), backups: backupsOf(backups).length };
}

const emptyReading = (): ProgressReading => ({ status: "empty", progress: emptyProgress() });

/** The last read of the space, or null before the first one finished (for useSyncExternalStore). */
export const peekAcademyProgress = (spaceId: string): ProgressSnapshot | null => snapshots.get(spaceId) ?? null;

const sameSnapshot = (a: ProgressSnapshot, b: ProgressSnapshot) =>
  a.epoch === b.epoch && a.support === b.support && a.available === b.available && a.backups === b.backups && a.reading.status === b.reading.status &&
  JSON.stringify(a.reading.progress) === JSON.stringify(b.reading.progress) &&
  (a.reading.status === "ok" ? a.reading.dropped : 0) === (b.reading.status === "ok" ? b.reading.dropped : 0);

/** Reads the space's progress as committed now and keeps it as the space's snapshot. Never rejects. */
export function loadAcademyProgress(spaceId: string): Promise<ProgressSnapshot> {
  checkSpace(spaceId);
  const running = loads.get(spaceId);
  if (running) return running;
  const load = (async (): Promise<ProgressSnapshot> => {
    if (!fenceReadable()) return { space: spaceId, epoch: 0, support: "unsupported", available: false, reading: emptyReading(), backups: 0 };
    try {
      const state = await readFenced(spaceId, [ACADEMY_RECORD, ACADEMY_BACKUPS]);
      return snapshotOf(spaceId, state.epoch, state.records[ACADEMY_RECORD], state.records[ACADEMY_BACKUPS], state.erase);
    } catch {
      return { space: spaceId, epoch: -1, support: "unreadable", available: false, reading: emptyReading(), backups: 0 };
    }
  })();
  loads.set(spaceId, load);
  void load.then((snapshot) => {
    if (loads.get(spaceId) === load) loads.delete(spaceId);
    const known = snapshots.get(spaceId);
    if (!known || !sameSnapshot(known, snapshot)) {
      snapshots.set(spaceId, snapshot);
      notify();
    }
  });
  return load;
}

export type ProgressRefusal = "space" | "deleted" | "unsupported" | "unavailable" | "busy" | "erased" | "unfinished" | "conflict" | "future" | "full";
export type ProgressWrite = { ok: true; progress: AcademyProgress } | { ok: false; reason: ProgressRefusal };

class Refused extends Error {
  constructor(public readonly reason: ProgressRefusal) {
    super(reason);
  }
}

/**
 * Applies the change to the space's committed record and stores it, in one transaction of the space fence. `epoch` is the
 * epoch of the snapshot the change is based on. Refused unless the space is still the active one and was not erased since:
 * the owner (active space, account not deleted) is checked before, again once the space lock is granted and once more
 * inside the transaction right before its commit, so a write that waited while the tab switched space changes nothing.
 * A stored text that cannot be kept as it is (unreadable, or with entries that do not pass the checks) is first kept aside
 * in the backups, in the same transaction; a record of a newer app version is never written over.
 */
export async function updateAcademyProgress(spaceId: string, epoch: number, change: (progress: AcademyProgress) => AcademyProgress): Promise<ProgressWrite> {
  checkSpace(spaceId);
  if (typeof window === "undefined") return { ok: false, reason: "space" };
  const owner = () => {
    if (AppStorage.getActiveSpaceId() !== spaceId) throw new Refused("space");
    if (spaceId !== GUEST_SPACE_ID && AppStorage.isAccountDeleted(spaceId.slice("account:".length))) throw new Refused("deleted");
  };
  try {
    owner();
  } catch (e) {
    return { ok: false, reason: (e as Refused).reason };
  }
  if (!fenceWritable()) return { ok: false, reason: "unsupported" };
  try {
    const saved = await writeFenced(spaceId, [ACADEMY_RECORD, ACADEMY_BACKUPS], epoch, (state) => {
      const raw = state.records[ACADEMY_RECORD];
      const reading = readProgress(raw);
      if (reading.status === "future") throw new Refused("future");
      const puts: Record<string, string | null> = {};
      const damaged = raw !== null && (reading.status === "corrupt" || (reading.status === "ok" && reading.dropped > 0));
      if (damaged) {
        if (raw.length > MAX_BACKUP_BYTES) throw new Refused("full");
        const backups = [...backupsOf(state.records[ACADEMY_BACKUPS]), { at: new Date().toISOString(), raw }].slice(-MAX_BACKUPS);
        puts[ACADEMY_BACKUPS] = JSON.stringify(backups);
      }
      const text = serializeProgress(change(reading.progress));
      if (text === null) throw new Refused("full");
      puts[ACADEMY_RECORD] = text;
      return { puts, value: { text, backups: puts[ACADEMY_BACKUPS] ?? state.records[ACADEMY_BACKUPS] } };
    }, owner);
    const snapshot = snapshotOf(spaceId, epoch, saved.text, saved.backups);
    snapshots.set(spaceId, snapshot);
    notify();
    return { ok: true, progress: snapshot.reading.progress };
  } catch (e) {
    if (e instanceof Refused) return { ok: false, reason: e.reason };
    if (e instanceof ProgressConflict) return { ok: false, reason: "conflict" };
    if (e instanceof ProgressFull) return { ok: false, reason: "full" };
    if (e instanceof FenceError) {
      if (e.reason === "erased" || e.reason === "unfinished") void loadAcademyProgress(spaceId); // show what is stored now
      return { ok: false, reason: e.reason };
    }
    return { ok: false, reason: "unavailable" };
  }
}

/**
 * Whether this device keeps Academy progress of the space (a record or backups), or an erase of it that did not finish.
 * Rejects when the browser database cannot be read: unreadable is never taken for empty.
 */
export const academyProgressHeld = (spaceId: string): Promise<boolean> => {
  checkSpace(spaceId);
  return fenceHolds(spaceId);
};

/** In an export, instead of the progress: the browser's database could not be checked, so the progress is not included. */
export const ACADEMY_EXPORT_UNAVAILABLE = { status: "unavailable" } as const;
export type AcademyExport = null | typeof ACADEMY_EXPORT_UNAVAILABLE | { record: unknown; backups?: ProgressBackup[] };

/**
 * A space's progress for its export: null only when the database was read and nothing is stored; ACADEMY_EXPORT_UNAVAILABLE
 * when it could not be checked (no IndexedDB, an open or read error) — never null or an empty progress in its place.
 */
export async function exportAcademyProgress(spaceId: string): Promise<AcademyExport> {
  let state;
  try {
    state = await readFenced(spaceId, [ACADEMY_RECORD, ACADEMY_BACKUPS]);
  } catch {
    return ACADEMY_EXPORT_UNAVAILABLE;
  }
  const raw = state.records[ACADEMY_RECORD];
  const backups = backupsOf(state.records[ACADEMY_BACKUPS]);
  if (raw === null && !backups.length) return null;
  let record: unknown = raw;
  try {
    record = raw === null ? null : JSON.parse(raw);
  } catch {
    // kept as text
  }
  return backups.length ? { record, backups } : { record };
}

/**
 * Calls back when the active space's progress may have changed: a write or an erase in this or another tab, a switch of
 * space, or the tab coming back into view. Each of them reads the record again.
 */
export function subscribeAcademyProgress(changed: () => void): () => void {
  listeners.add(changed);
  const reload = (spaceId?: string) => {
    const active = AppStorage.getActiveSpaceId();
    if (!spaceId || spaceId === active) void loadAcademyProgress(active);
  };
  const offFence = subscribeFence(reload);
  const offSpace = spaceTabChannel.subscribe(() => {
    changed();
    reload();
  });
  const visible = () => {
    if (document.visibilityState === "visible") reload();
  };
  document.addEventListener("visibilitychange", visible);
  return () => {
    listeners.delete(changed);
    offFence();
    offSpace();
    document.removeEventListener("visibilitychange", visible);
  };
}

/** Tests: forget every snapshot read so far. */
export function resetAcademyProgressForTests() {
  snapshots.clear();
  loads.clear();
}
