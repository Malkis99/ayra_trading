import { AppStorage, validateUserId } from "./index";
import { fenceDeletedSpaces, markFenceDeleted, noteFenceDeleted } from "./space-fence";

/**
 * AC-4a — the deletion contract of this device (docs/academy-ac4a-progress.md, «Контракт удаления аккаунта»).
 *
 *   active ──(dialog, before the request)──▶ pending ──┬─ refused (400/403/404/405/429) ──▶ pending dropped ──▶ active
 *                                                      ├─ in progress on the server (503 with its state) ── pending kept
 *                                                      ├─ unknown (no answer, unreadable, other) ── pending kept
 *                                                      └─ confirmed (200 deleted, 410, session: user_not_found)
 *   confirmed ──▶ erase started (fence) ──▶ erase done ── «completed» = confirmed and no copy left (derived, never stored)
 *
 * - **pending** (`ayra_account_deletion:<id>` = «pending», localStorage) only says this device asked. It gives no right:
 *   not deleted, no write guard, never offered as deleted. When the result stays unknown (no answer and no session left
 *   to ask with), the person may erase this device's copy themselves (A2) — their decision, not the record's.
 * - **confirmed** is kept in two stores: the key `ayra_account_deleted:<id>` = «1» (localStorage; the synchronous write
 *   guard of every localStorage write) and the `deleted` mark of the space's fence row (IndexedDB, one transaction; it
 *   refuses Academy writes in every tab at once). They have separate quotas. Either one is the confirmation. Both are
 *   only ever added: no code path removes or rewrites them, so no tab — whatever it last saw — can take one back.
 * - **completed** is never written: it is «confirmed, and neither keys nor databases keep anything of the account».
 *   The absence of a record proves nothing.
 */

export type DeletionAnswer = "deleted" | "refused" | "in_progress" | "unknown" | "check_session";

const SERVER_STATES = new Set(["requested", "files_listed", "files_deleted"]);

/**
 * What a reply of POST /api/account/delete says about the account (the route's contract, lib/account-deletion/handler.ts):
 * - 200 `{state:"deleted"}` — deleted; 410 — the auth user no longer exists (deleted, by another tab or device);
 * - 400, 403, 404, 405, 429 — refused before anything was deleted: the account lives on (it may stay in an unfinished
 *   deletion the person continues later; that is the server's state, read with GET);
 * - a failure carrying the server's deletion state (503 «retry», 409 «foreign_object») — started on the server, not
 *   finished: the account still exists;
 * - 401 — the route found no valid session: either the session ended or the account is gone; the session's own token
 *   is asked (`check_session`);
 * - anything else (a 200 without «deleted», an unreadable body, 5xx without a state) — unknown.
 */
export function classifyDeletionResponse(status: number, body: unknown): DeletionAnswer {
  const b = (body && typeof body === "object" ? body : {}) as { state?: unknown };
  if (status === 200) return b.state === "deleted" ? "deleted" : "unknown";
  if (status === 410) return "deleted";
  if (status === 401) return "check_session";
  if (typeof b.state === "string" && SERVER_STATES.has(b.state)) return "in_progress";
  if ([400, 403, 404, 405, 429].includes(status)) return "refused";
  return "unknown";
}

export interface Confirmation {
  /** The localStorage key was written (or already there). */
  local: boolean;
  /** The fence row of the browser's database carries the mark. */
  database: boolean;
}
export const confirmationKept = (c: Confirmation) => c.local || c.database;

/**
 * The server confirmed the deletion: both stores of the confirmation are written (only ever added). Says which ones hold
 * it now; neither means this device cannot remember it (the caller tells the person and keeps the pending record).
 */
export async function confirmServerDeletion(userId: string): Promise<Confirmation> {
  validateUserId(userId);
  const local = AppStorage.markAccountDeleted(userId);
  let database = false;
  try {
    await markFenceDeleted(`account:${userId}`);
    noteFenceDeleted(`account:${userId}`);
    database = true;
  } catch {
    // no IndexedDB, or it cannot be opened or written: the key may still hold it
  }
  return { local, database };
}

const accountOf = (spaceId: string): string | null => {
  if (!spaceId.startsWith("account:")) return null;
  const id = spaceId.slice("account:".length);
  try {
    validateUserId(id);
    return id;
  } catch {
    return null;
  }
};

/** Every account whose deletion this device holds a confirmation of, from both stores (an unreadable database adds none). */
export async function confirmedDeletions(): Promise<string[]> {
  const out = AppStorage.deletedAccounts();
  try {
    for (const space of await fenceDeletedSpaces()) {
      noteFenceDeleted(space); // D7: this tab's write guards know it from now on
      const id = accountOf(space);
      if (id && !out.includes(id)) out.push(id);
    }
  } catch {
    // the database cannot be read: only the keys count
  }
  return out;
}

/**
 * Accounts with a «pending» record and no confirmation in either store, that are not the active space: the server's
 * answer is unknown here and there is no session to ask it with (an active account's session answers at the next start).
 */
export async function unknownDeletions(confirmed?: string[]): Promise<string[]> {
  const known = confirmed ?? (await confirmedDeletions());
  return AppStorage.pendingDeletions().filter((id) => !known.includes(id) && AppStorage.getActiveSpaceId() !== `account:${id}`);
}
