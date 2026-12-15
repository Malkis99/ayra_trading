/**
 * SYNC-03B: GET /api/sync/changes?protocol=1&schema=2&epoch=<n>&after=<n>&limit=<n> — the caller's change feed page.
 * Same contract as the control read: the verified session's UID only (the RPC takes none), the session client (never
 * the service key), no-store, strict query and strict RPC answer, typed machine errors, fail closed on anything else.
 */
import { SYNC_SCHEMA_VERSION } from "./control";
import { decodeChangesPage, isPageLimit } from "./changes";
import { isServerCounter, isUserId, SYNC_PROTOCOL_VERSION } from "./scope";

export interface ChangesApiDeps {
  readonly project: string | null;
  /** Existing Auth adapter, e.g. verifiedSessionUser; never a UID accepted from the request. */
  getUser(): Promise<{ id: string } | null>;
  /** The same session client; bigints go as decimal strings (PostgREST casts them), never as JS numbers. */
  rpc(args: { p_project: string; p_protocol: number; p_schema: number; p_epoch: string; p_after: string; p_limit: number }): Promise<{ data: unknown; error: unknown }>;
}

/** Machine-readable errors (the 200 body is the ChangesPage). */
export const CHANGES_ERRORS = {
  invalidRequest: "invalid_request", // 400
  incompatibleClient: "incompatible_client", // 426
  unauthenticated: "unauthenticated", // 401
  notProvisioned: "control_not_provisioned", // 404: no control record yet (expected until a provisioner exists)
  epochMismatch: "epoch_mismatch", // 409: the client's epoch is not the account's current one (reset): re-read control
  lifecycleBlocked: "lifecycle_blocked", // 409: the account is not active (migration, clean start, reset in progress)
  cursorAhead: "cursor_ahead", // 409: the cursor is above the server head: the client state is not this server's
  cursorExpired: "cursor_expired", // 410: RESERVED for a future compaction (never sent today): take a full resnapshot
  accountDeleted: "account_deleted", // 410: terminal
  unavailable: "sync_unavailable", // 503: everything else (unconfigured, migration absent, Auth/RPC failure, bad answer)
} as const;

/** Only exact SQLSTATE + message pairs of public.sync_changes map to a typed answer; anything else is unavailable. */
const SQL_ERRORS: Record<string, readonly [number, string]> = {
  "55000:sync_control_missing": [404, CHANGES_ERRORS.notProvisioned],
  "42501:sync_epoch_mismatch": [409, CHANGES_ERRORS.epochMismatch],
  "42501:sync_lifecycle_blocked": [409, CHANGES_ERRORS.lifecycleBlocked],
  "22023:sync_cursor_ahead": [409, CHANGES_ERRORS.cursorAhead],
  "22023:sync_cursor_expired": [410, CHANGES_ERRORS.cursorExpired],
  "42501:sync_account_deleted": [410, CHANGES_ERRORS.accountDeleted],
};
function sqlError(error: unknown): readonly [number, string] | null {
  if (error === null || typeof error !== "object") return null;
  const e = error as { code?: unknown; message?: unknown };
  return typeof e.code === "string" && typeof e.message === "string" ? SQL_ERRORS[`${e.code}:${e.message}`] ?? null : null;
}

const QUERY = ["protocol", "schema", "epoch", "after", "limit"];

export async function handleChangesRead(req: Request, deps: ChangesApiDeps) {
  const result = (status: number, body: unknown) => ({ status, body, headers: { "Cache-Control": "no-store", Vary: "Cookie, Authorization" } });
  const params = new URL(req.url).searchParams;
  if ([...params.keys()].some((k) => !QUERY.includes(k)) || QUERY.some((k) => params.getAll(k).length !== 1)) return result(400, { error: CHANGES_ERRORS.invalidRequest });
  if (params.get("protocol") !== String(SYNC_PROTOCOL_VERSION) || params.get("schema") !== String(SYNC_SCHEMA_VERSION)) return result(426, { error: CHANGES_ERRORS.incompatibleClient });
  const epoch = params.get("epoch"), after = params.get("after"), limitText = params.get("limit") ?? "";
  const limit = /^[1-9][0-9]{0,3}$/.test(limitText) ? Number(limitText) : NaN;
  if (!isServerCounter(epoch) || epoch === "0" || !isServerCounter(after) || !isPageLimit(limit)) return result(400, { error: CHANGES_ERRORS.invalidRequest });
  if (!deps.project) return result(503, { error: CHANGES_ERRORS.unavailable });
  try {
    const user = await deps.getUser();
    if (!user || !isUserId(user.id)) return result(401, { error: CHANGES_ERRORS.unauthenticated });
    const { data, error } = await deps.rpc({ p_project: deps.project, p_protocol: SYNC_PROTOCOL_VERSION, p_schema: SYNC_SCHEMA_VERSION,
      p_epoch: epoch, p_after: after, p_limit: limit });
    const typed = sqlError(error);
    if (typed) return result(typed[0], { error: typed[1] });
    if (error) return result(503, { error: CHANGES_ERRORS.unavailable });
    const page = decodeChangesPage(data, { after, limit });
    // fail closed: a foreign account, project or epoch, or a page that does not answer this request exactly
    if (!page || page.account !== user.id || page.project !== deps.project || page.dataEpoch !== epoch) return result(503, { error: CHANGES_ERRORS.unavailable });
    return result(200, page);
  } catch { return result(503, { error: CHANGES_ERRORS.unavailable }); }
}
