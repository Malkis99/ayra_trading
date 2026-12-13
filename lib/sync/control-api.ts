import { createHash } from "node:crypto";
import { decodeAccountControl, SYNC_SCHEMA_VERSION } from "./control";
import { isUserId, SYNC_PROTOCOL_VERSION } from "./scope";
/** Stable trusted backend-origin identity. Not read from request headers, query or cached user data. */
export function syncProjectForBackend(configuredUrl: string): string | null {
  try {
    const url = new URL(configuredUrl);
    if (url.username || url.password || url.search || url.hash || !["", "/"].includes(url.pathname)
      || !(url.protocol === "https:" || (url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)))) return null;
    return `sb_${createHash("sha256").update(url.origin).digest("hex")}`;
  } catch { return null; }
}
export interface ControlApiDeps {
  readonly project: string | null;
  /** Existing Auth adapter, e.g. verifiedSessionUser; never a UID accepted from the request. */
  getUser(): Promise<{ id: string } | null>;
  /** Uses the same session client, never the service key or a caller-supplied JWT/UID. */
  rpc(args: { p_project: string; p_protocol: number; p_schema: number }): Promise<{ data: unknown; error: unknown }>;
}
/** Machine-readable error codes of GET /api/sync/control (the 200 body is the AccountControl envelope, unchanged). */
export const CONTROL_ERRORS = {
  /** 404: the verified account has no control record yet. Expected until a future provisioner runs; NOT an outage,
   *  NOT permission to create an empty account, and the client must not retry it as a transient failure. */
  notProvisioned: "control_not_provisioned",
  /** 503: anything else on the server side (unconfigured, migration absent, Auth/network/RPC failure, foreign reply). */
  unavailable: "sync_unavailable",
} as const;
/** Only the exact SQLSTATE + message of public.sync_account_control's "no row" answer. Anything else is unavailable. */
function isControlMissing(error: unknown): boolean {
  if (error === null || typeof error !== "object") return false;
  const e = error as { code?: unknown; message?: unknown };
  return e.code === "55000" && e.message === "sync_control_missing";
}
export async function handleControlRead(req: Request, deps: ControlApiDeps) {
  const result = (status: number, body: unknown) => ({ status, body, headers: { "Cache-Control": "no-store", Vary: "Cookie, Authorization" } });
  const params = new URL(req.url).searchParams;
  if ([...params.keys()].some((key) => !["protocol", "schema"].includes(key)) || params.getAll("protocol").length !== 1 || params.getAll("schema").length !== 1) return result(400, { error: "invalid_request" });
  if (params.get("protocol") !== String(SYNC_PROTOCOL_VERSION) || params.get("schema") !== String(SYNC_SCHEMA_VERSION)) return result(426, { error: "incompatible_client" });
  if (!deps.project) return result(503, { error: "sync_unavailable" });
  try {
    const user = await deps.getUser();
    if (!user || !isUserId(user.id)) return result(401, { error: "unauthenticated" });
    const { data, error } = await deps.rpc({ p_project: deps.project, p_protocol: SYNC_PROTOCOL_VERSION, p_schema: SYNC_SCHEMA_VERSION });
    if (isControlMissing(error)) return result(404, { error: CONTROL_ERRORS.notProvisioned });
    if (error) return result(503, { error: CONTROL_ERRORS.unavailable });
    const control = decodeAccountControl(data);
    if (!control || control.account !== user.id || control.project !== deps.project) return result(503, { error: "sync_unavailable" });
    return result(200, control);
  } catch { return result(503, { error: "sync_unavailable" }); }
}
