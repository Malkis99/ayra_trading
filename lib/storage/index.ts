import { ACCOUNT_DELETED_PREFIX, ACCOUNT_DELETION_PREFIX, DEVICE_KEYS, isDeviceKey } from "./device-keys";
import { fenceKnownDeleted, holdSpace } from "./space-fence";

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

/**
 * AC-4a: the deletion contract's two localStorage keys per account, each with one value only (docs/academy-ac4a-progress.md):
 * `ayra_account_deletion:<id>` = «pending» (asked the server; gives no right) and `ayra_account_deleted:<id>` = «1» (the
 * server confirmed; never removed or rewritten). A build of this branch before the contract wrote «deleted» into the
 * pending key: still read as a confirmation, never written.
 */
const DELETION_PENDING = "pending";
const LEGACY_DELETION_CONFIRMED = "deleted";
const DELETION_CONFIRMED = "1";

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
    // D7: this tab is present in its active space (an erase of it waits until every tab has left it)
    if (typeof window !== "undefined") holdSpace(this.getSpaceId());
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
   * The accounts this device knows were deleted on the server, from localStorage: the confirmation keys (AC-4a) and the
   * older list `ayra_deleted_accounts` (Q4.7-Б1; only read now, never written: two tabs adding to one list lose each
   * other's entries). The deletion contract adds the confirmations kept in the browser's database
   * (lib/storage/account-deletion.ts, confirmedDeletions). A «pending» record never counts.
   */
  public deletedAccounts(): string[] {
    if (typeof window === "undefined") return [];
    const out: string[] = [];
    try {
      const list = JSON.parse(localStorage.getItem("ayra_deleted_accounts") || "[]");
      if (Array.isArray(list)) out.push(...list.filter((x): x is string => typeof x === "string"));
    } catch {
      // unreadable list: the confirmation keys below still count
    }
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        let id: string | null = null;
        if (k?.startsWith(ACCOUNT_DELETED_PREFIX) && localStorage.getItem(k) === DELETION_CONFIRMED) id = k.slice(ACCOUNT_DELETED_PREFIX.length);
        else if (k?.startsWith(ACCOUNT_DELETION_PREFIX) && localStorage.getItem(k) === LEGACY_DELETION_CONFIRMED) id = k.slice(ACCOUNT_DELETION_PREFIX.length);
        if (!id) continue;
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

  /** AC-4a: the accounts whose deletion this device asked the server for and holds no answer about («pending» records). */
  public pendingDeletions(): string[] {
    if (typeof window === "undefined") return [];
    const out: string[] = [];
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k?.startsWith(ACCOUNT_DELETION_PREFIX) || localStorage.getItem(k) !== DELETION_PENDING) continue;
        const id = k.slice(ACCOUNT_DELETION_PREFIX.length);
        try {
          validateUserId(id);
        } catch {
          continue;
        }
        out.push(id);
      }
    } catch {
      // none readable
    }
    return out;
  }

  /**
   * AC-4a, before asking the server to delete the account: writes its «pending» record. It touches no user data and never
   * the confirmation (its own key). False when it cannot be written (storage full or blocked): the deletion must not start,
   * since this device could not tell afterwards that it asked.
   */
  public reserveAccountDeletion(userId: string): boolean {
    if (typeof window === "undefined") return false;
    validateUserId(userId);
    const key = ACCOUNT_DELETION_PREFIX + userId;
    try {
      if (localStorage.getItem(key) === LEGACY_DELETION_CONFIRMED) return true; // a confirmation is never turned back into a question
      localStorage.setItem(key, DELETION_PENDING);
      return localStorage.getItem(key) === DELETION_PENDING;
    } catch {
      return false;
    }
  }

  /**
   * AC-4a: the «pending» record is dropped — the server refused (the account lives on), its session proved the account
   * exists, or the person erased this device's copy themselves. Only the pending key: a confirmation is in its own key and
   * cannot be removed by this, whichever tab runs it and whatever it last saw.
   */
  public cancelAccountDeletion(userId: string): void {
    if (typeof window === "undefined") return;
    const key = ACCOUNT_DELETION_PREFIX + userId;
    try {
      if (localStorage.getItem(key) === DELETION_PENDING) localStorage.removeItem(key);
    } catch {
      // stays «pending», which counts for nothing
    }
  }

  public isAccountDeleted(userId: string): boolean {
    if (typeof window === "undefined" || !userId) return false;
    // what this tab read from the fence first (D7: also when the localStorage confirmation did not reach this tab), then the
    // confirmation key: one read, no scan (every write into an account space asks this)
    if (fenceKnownDeleted(`account:${userId}`)) return true;
    try {
      if (localStorage.getItem(ACCOUNT_DELETED_PREFIX + userId) === DELETION_CONFIRMED) return true;
      if (localStorage.getItem(ACCOUNT_DELETION_PREFIX + userId) === LEGACY_DELETION_CONFIRMED) return true;
      const list = JSON.parse(localStorage.getItem("ayra_deleted_accounts") || "[]");
      return Array.isArray(list) && list.includes(userId);
    } catch {
      return false;
    }
  }

  /**
   * Q4.7-Б1 / AC-4a: the server confirmed the account's deletion: from now on nothing is written into its space on this
   * device. Writes the confirmation key (only ever added) and says whether it is stored now. The deletion contract also
   * stores it in the browser's database (lib/storage/account-deletion.ts, confirmServerDeletion).
   */
  public markAccountDeleted(userId: string): boolean {
    if (typeof window === "undefined" || !userId) return false;
    validateUserId(userId);
    const key = ACCOUNT_DELETED_PREFIX + userId;
    let stored = false;
    try {
      if (localStorage.getItem(key) !== DELETION_CONFIRMED) localStorage.setItem(key, DELETION_CONFIRMED);
      stored = localStorage.getItem(key) === DELETION_CONFIRMED;
    } catch {
      // storage full or blocked: the browser's database may still keep it
    }
    // the mark may come after the sign-out it causes was already shown: whoever offers the copy hears it directly
    window.dispatchEvent(new CustomEvent(DELETED_ACCOUNTS_EVENT, { detail: userId }));
    return stored;
  }

  /** Q4.7-Б1: deleted accounts whose copy is still on this device (to offer erasing it). */
  public deletedAccountsWithLocalData(ids: string[] = this.deletedAccounts()): string[] {
    if (typeof window === "undefined") return [];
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
