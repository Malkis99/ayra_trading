import { ACCOUNT_DELETION_PREFIX, DEVICE_KEYS, isDeviceKey } from "./device-keys";

export const GUEST_SPACE_ID = "guest";
/** Q4.7-Б1: fired in this tab when an account is marked deleted on this device or its copy here is erased. */
export const DELETED_ACCOUNTS_EVENT = "ayra:deleted-accounts";
export const CURRENT_STORAGE_SCHEMA_VERSION = 1;
export const STORAGE_SCHEMA_KEY = "ayra_storage_schema_version";
export const HAD_SESSION_KEY = "ayra_had_session";

const UUID_REGEX = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const MOCK_USER_ID_REGEX = /^(mock-user-id-[\w-]+|mock-[\w-]+)$/;

export type StorageSpace =
  | { isGuest: true }
  | { isGuest: false; userId: string };

type FlushHandler = (spaceId: string) => Promise<void> | void;

/**
 * Validates userId format. Must be a valid UUID or mock user ID.
 */
export function validateUserId(userId: string): void {
  if (!userId || typeof userId !== "string") {
    throw new Error("Invalid userId: must be a non-empty string.");
  }
  if (!UUID_REGEX.test(userId) && !MOCK_USER_ID_REGEX.test(userId)) {
    throw new Error(
      `Invalid userId format: "${userId}". Expected standard UUID or valid mock ID.`
    );
  }
}

/**
 * Validates key name. Cannot contain colons or whitespace.
 */
export function validateKeyName(keyName: string): void {
  if (!keyName || typeof keyName !== "string") {
    throw new Error("Invalid keyName: must be a non-empty string.");
  }
  if (/[:\s]/.test(keyName)) {
    throw new Error(
      `Invalid keyName: "${keyName}". Key names cannot contain colons or whitespace.`
    );
  }
}

/**
 * Builds canonical space ID string: "guest" or "account:<userId>".
 */
export function getSpaceIdFromSpace(space: StorageSpace): string {
  if (space.isGuest) {
    return GUEST_SPACE_ID;
  }
  return `account:${space.userId}`;
}

/** AC-4a: the two states of an account's deletion record; the same length, so confirming never needs more room. */
const DELETION_PENDING = "pending";
const DELETION_CONFIRMED = "deleted";

/**
 * Builds the canonical storage key for a space and key name.
 */
export function buildKey(space: StorageSpace, name: string): string {
  if (isDeviceKey(name)) {
    return name;
  }

  if (space.isGuest) {
    validateKeyName(name);
    return name;
  }

  validateUserId(space.userId);
  validateKeyName(name);

  return `ayra:${space.userId}:${name}`;
}

export interface ParsedKey {
  isDevice: boolean;
  isGuest: boolean;
  userId: string | null;
  keyName: string;
}

/**
 * Parses a raw storage key into space details and original key name.
 */
export function parseKey(key: string): ParsedKey {
  if (isDeviceKey(key)) {
    return {
      isDevice: true,
      isGuest: false,
      userId: null,
      keyName: key,
    };
  }

  if (key.startsWith("ayra:")) {
    const parts = key.split(":");
    if (parts.length === 3 && parts[0] === "ayra") {
      return {
        isDevice: false,
        isGuest: false,
        userId: parts[1],
        keyName: parts[2],
      };
    }
  }

  return {
    isDevice: false,
    isGuest: true,
    userId: null,
    keyName: key,
  };
}

class AppStorageImpl {
  private activeUserId: string | null = null;
  private schemaVersionInitialized = false;
  private flushHandlers: Set<FlushHandler> = new Set();

  constructor() {
    this.ensureSchemaVersion();
  }

  /**
   * Sets current active user ID for storage scoping.
   */
  public setUserId(userId: string | null): void {
    if (userId !== null && userId !== undefined && userId !== "") {
      validateUserId(userId);
      this.activeUserId = userId;
      this.markSessionExisted(true);
    } else {
      this.activeUserId = null;
    }
  }

  /**
   * Returns current active user ID.
   */
  public getUserId(): string | null {
    return this.activeUserId;
  }

  /**
   * Resolves storage space given optional user ID override.
   */
  public resolveSpace(userIdOverride?: string | null): StorageSpace {
    const uid =
      userIdOverride !== undefined ? userIdOverride : this.activeUserId;
    if (!uid) {
      return { isGuest: true };
    }
    return { isGuest: false, userId: uid };
  }

  /**
   * Returns canonical space ID string ("guest" or "account:<userId>").
   */
  public getSpaceId(userIdOverride?: string | null): string {
    const space = this.resolveSpace(userIdOverride);
    return getSpaceIdFromSpace(space);
  }

  /**
   * Returns current active space ID ("guest" or "account:<userId>").
   */
  public getActiveSpaceId(): string {
    return this.getSpaceId();
  }

  /**
   * Checks if a write action bound to boundSpaceId is allowed in the current active space.
   */
  public isWriteAllowed(boundSpaceId: string): boolean {
    const currentSpaceId = this.getActiveSpaceId();
    if (boundSpaceId !== currentSpaceId) {
      console.warn(
        `[AppStorage] Write dropped: operation was bound to space "${boundSpaceId}", but current active space is "${currentSpaceId}".`
      );
      return false;
    }
    return true;
  }

  /**
   * Registers a flush handler to be run before switching active spaces.
   */
  public registerFlushHandler(handler: FlushHandler): () => void {
    this.flushHandlers.add(handler);
    return () => {
      this.flushHandlers.delete(handler);
    };
  }

  /**
   * Forcibly flushes all pending operations for the target space (defaults to active space).
   */
  public async flushSpace(targetSpaceId?: string): Promise<{ success: boolean; error?: any }> {
    const spaceId = targetSpaceId || this.getActiveSpaceId();
    try {
      const handlers = Array.from(this.flushHandlers);
      for (const handler of handlers) {
        await handler(spaceId);
      }
      return { success: true };
    } catch (error) {
      console.error(`[AppStorage] Flush failed for space "${spaceId}":`, error);
      return { success: false, error };
    }
  }

  /**
   * Writes item to localStorage if boundSpaceId matches current active space.
   */
  public guardedSetItem(
    key: string,
    value: string,
    boundSpaceId: string,
    userIdOverride?: string | null
  ): boolean {
    if (!this.isWriteAllowed(boundSpaceId)) {
      return false;
    }
    this.setItem(key, value, userIdOverride);
    return true;
  }

  /**
   * Removes item from localStorage if boundSpaceId matches current active space.
   */
  public guardedRemoveItem(
    key: string,
    boundSpaceId: string,
    userIdOverride?: string | null
  ): boolean {
    if (!this.isWriteAllowed(boundSpaceId)) {
      return false;
    }
    this.removeItem(key, boundSpaceId === GUEST_SPACE_ID ? null : userIdOverride);
    return true;
  }

  /**
   * Reads item from localStorage for the given/current space.
   */
  public getItem(key: string, userIdOverride?: string | null): string | null {
    if (typeof window === "undefined") return null;

    try {
      const space = this.resolveSpace(userIdOverride);
      const fullKey = buildKey(space, key);
      return localStorage.getItem(fullKey);
    } catch (e) {
      console.error(`[AppStorage] Failed to getItem for key "${key}":`, e);
      return null;
    }
  }

  /**
   * Writes item to localStorage for the given/current space.
   */
  public setItem(
    key: string,
    value: string,
    userIdOverride?: string | null
  ): void {
    if (typeof window === "undefined") return;

    try {
      const space = this.resolveSpace(userIdOverride);
      // Q4.7-Б1: a deleted account's space is never written again (a tab that still had it open cannot bring it back)
      if (!space.isGuest && space.userId && this.isAccountDeleted(space.userId)) return;
      const fullKey = buildKey(space, key);
      localStorage.setItem(fullKey, value);
    } catch (e) {
      console.error(`[AppStorage] Failed to setItem for key "${key}":`, e);
    }
  }

  /**
   * Q4.7-Б1: the accounts this device knows were deleted on the server: the list `ayra_deleted_accounts`, and (AC-4a) every
   * account whose deletion record says «deleted» — the server confirmed it — even when the list could not be written.
   * A «pending» record never counts: it gives no right to erase or to stop writing a living account.
   */
  public deletedAccounts(): string[] {
    if (typeof window === "undefined") return [];
    const out: string[] = [];
    try {
      const list = JSON.parse(localStorage.getItem("ayra_deleted_accounts") || "[]");
      if (Array.isArray(list)) out.push(...list.filter((x): x is string => typeof x === "string"));
    } catch {
      // unreadable list: the deletion records below still count
    }
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k?.startsWith(ACCOUNT_DELETION_PREFIX) || localStorage.getItem(k) !== DELETION_CONFIRMED) continue;
        const id = k.slice(ACCOUNT_DELETION_PREFIX.length);
        try {
          validateUserId(id);
        } catch {
          continue;
        }
        if (!out.includes(id)) out.push(id);
      }
    } catch {
      // nothing more to add
    }
    return out;
  }

  /**
   * AC-4a, before asking the server to delete the account: writes the account's deletion record as «pending». It is
   * written now, while nothing is deleted yet, and has the same length as «deleted», so confirming it later only replaces
   * the value in place and needs no more room. False when it cannot be written (storage full or blocked): the deletion
   * must not start, since this device could not remember afterwards that its copy is to be erased. Touches no user data.
   */
  public reserveAccountDeletion(userId: string): boolean {
    if (typeof window === "undefined") return false;
    validateUserId(userId);
    const key = ACCOUNT_DELETION_PREFIX + userId;
    try {
      if (localStorage.getItem(key) === DELETION_CONFIRMED) return true;
      localStorage.setItem(key, DELETION_PENDING);
      return localStorage.getItem(key) === DELETION_PENDING;
    } catch {
      return false;
    }
  }

  /** AC-4a: the server refused the deletion (the account lives on): a «pending» record is dropped; «deleted» never is. */
  public cancelAccountDeletion(userId: string): void {
    if (typeof window === "undefined") return;
    const key = ACCOUNT_DELETION_PREFIX + userId;
    try {
      if (localStorage.getItem(key) === DELETION_PENDING) localStorage.removeItem(key);
    } catch {
      // stays «pending», which counts for nothing
    }
  }

  /** AC-4a: the copy was erased and the list holds the account: its deletion record is no longer needed («completed»). */
  public settleAccountDeletion(userId: string): void {
    if (typeof window === "undefined") return;
    try {
      const list = JSON.parse(localStorage.getItem("ayra_deleted_accounts") || "[]");
      if (!Array.isArray(list) || !list.includes(userId)) {
        if (!this.listAccountDeleted(userId)) return; // keep the record: it is still the only mark
      }
      localStorage.removeItem(ACCOUNT_DELETION_PREFIX + userId);
    } catch {
      // kept: a redundant «deleted» record is harmless
    }
  }

  /** Adds the account to `ayra_deleted_accounts`; false when the list cannot be written. */
  private listAccountDeleted(userId: string): boolean {
    try {
      const raw = JSON.parse(localStorage.getItem("ayra_deleted_accounts") || "[]");
      const list = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
      if (!list.includes(userId)) localStorage.setItem("ayra_deleted_accounts", JSON.stringify([...list, userId].slice(-20)));
      return true;
    } catch {
      return false;
    }
  }

  public isAccountDeleted(userId: string): boolean {
    if (typeof window === "undefined" || !userId) return false;
    // the record first: one read, no scan (every write into an account space asks this)
    try {
      if (localStorage.getItem(ACCOUNT_DELETION_PREFIX + userId) === DELETION_CONFIRMED) return true;
      const list = JSON.parse(localStorage.getItem("ayra_deleted_accounts") || "[]");
      return Array.isArray(list) && list.includes(userId);
    } catch {
      return false;
    }
  }

  /** Q4.7-Б1: from now on nothing is written into this account's space on this device. */
  public markAccountDeleted(userId: string): void {
    if (typeof window === "undefined" || !userId) return;
    // AC-4a: the deletion record reserved before the request becomes «deleted» in place (same length: no more room needed)
    const record = ACCOUNT_DELETION_PREFIX + userId;
    try {
      if (localStorage.getItem(record) === DELETION_PENDING) localStorage.setItem(record, DELETION_CONFIRMED);
    } catch {
      // the list below may still be written
    }
    if (!this.listAccountDeleted(userId)) {
      // storage full or blocked: the record is the mark then (written here when there was no reservation, if it fits)
      try {
        if (localStorage.getItem(record) !== DELETION_CONFIRMED) localStorage.setItem(record, DELETION_CONFIRMED);
      } catch {
        // neither could be written: the caller says so, the copy is still erased by it
      }
    }
    // the mark may come after the sign-out it causes was already shown: whoever offers the copy hears it directly
    window.dispatchEvent(new CustomEvent(DELETED_ACCOUNTS_EVENT, { detail: userId }));
  }

  /** Q4.7-Б1: deleted accounts whose copy is still on this device (to offer erasing it). */
  public deletedAccountsWithLocalData(): string[] {
    if (typeof window === "undefined") return [];
    const ids = this.deletedAccounts();
    const out: string[] = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        const id = ids.find((u) => k?.startsWith(`ayra:${u}:`));
        if (id && !out.includes(id)) out.push(id);
      }
    } catch {
      // nothing to offer
    }
    return out;
  }

  /**
   * Removes item from localStorage for the given/current space.
   */
  public removeItem(key: string, userIdOverride?: string | null): void {
    if (typeof window === "undefined") return;

    try {
      const space = this.resolveSpace(userIdOverride);
      const fullKey = buildKey(space, key);
      localStorage.removeItem(fullKey);
    } catch (e) {
      console.error(`[AppStorage] Failed to removeItem for key "${key}":`, e);
    }
  }

  /**
   * Clears space-specific items from localStorage.
   */
  public clear(userIdOverride?: string | null): void {
    if (typeof window === "undefined") return;

    try {
      const space = this.resolveSpace(userIdOverride);
      const keysToRemove: string[] = [];

      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k) continue;

        if (space.isGuest) {
          const parsed = parseKey(k);
          if (parsed.isGuest && !parsed.isDevice) {
            keysToRemove.push(k);
          }
        } else {
          const prefix = `ayra:${space.userId}:`;
          if (k.startsWith(prefix)) {
            keysToRemove.push(k);
          }
        }
      }

      for (const k of keysToRemove) {
        localStorage.removeItem(k);
      }
    } catch (e) {
      console.error("[AppStorage] Failed to clear storage space:", e);
    }
  }

  /**
   * Calculates storage usage for the specified space.
   */
  public getStorageUsage(userIdOverride?: string | null): {
    bytesUsed: number;
    bytesLimit: number;
    percentage: number;
    isWarning: boolean;
  } {
    if (typeof window === "undefined") {
      return { bytesUsed: 0, bytesLimit: 5 * 1024 * 1024, percentage: 0, isWarning: false };
    }

    let totalBytes = 0;
    const space = this.resolveSpace(userIdOverride);
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key) {
        const parsed = parseKey(key);
        if (space.isGuest && parsed.isGuest && !parsed.isDevice) {
          const val = localStorage.getItem(key);
          if (val) totalBytes += key.length + val.length;
        } else if (!space.isGuest && parsed.userId === space.userId) {
          const val = localStorage.getItem(key);
          if (val) totalBytes += key.length + val.length;
        }
      }
    }

    const limit = 5 * 1024 * 1024;
    const percentage = (totalBytes / limit) * 100;

    return {
      bytesUsed: totalBytes,
      bytesLimit: limit,
      percentage,
      isWarning: percentage >= 80,
    };
  }

  /**
   * Returns IndexedDB database name for attachments scoped to current or target space.
   */
  public getAttachmentDbName(userIdOverride?: string | null): string {
    const space = this.resolveSpace(userIdOverride);
    if (space.isGuest) {
      return "ayra_attachments_v1";
    }
    validateUserId(space.userId);
    return `ayra:${space.userId}:ayra_attachments_v1`;
  }

  /**
   * Checks if an account session previously existed on this device.
   */
  public hadPreviousSession(): boolean {
    if (typeof window === "undefined") return false;
    try {
      return localStorage.getItem(HAD_SESSION_KEY) === "1";
    } catch {
      return false;
    }
  }

  /**
   * Sets or clears the hadPreviousSession flag.
   */
  public markSessionExisted(existed: boolean): void {
    if (typeof window === "undefined") return;
    try {
      if (existed) {
        localStorage.setItem(HAD_SESSION_KEY, "1");
      } else {
        localStorage.removeItem(HAD_SESSION_KEY);
      }
    } catch {}
  }

  /**
   * Ensures storage schema version tag is set in guest space on startup without altering data.
   */
  public ensureSchemaVersion(): void {
    if (typeof window === "undefined") return;

    try {
      const current = localStorage.getItem(STORAGE_SCHEMA_KEY);
      if (!current) {
        localStorage.setItem(
          STORAGE_SCHEMA_KEY,
          String(CURRENT_STORAGE_SCHEMA_VERSION)
        );
      }
      this.schemaVersionInitialized = true;
    } catch {
      // Ignore storage access errors in SSR/sandboxes
    }
  }
}

export const AppStorage = new AppStorageImpl();
