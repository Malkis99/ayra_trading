/**
 * SYNC-05B step 4: the network seam of the bootstrap coordinator. There is no adapter and no default: the RPCs behind it
 * (migration 0031) do not exist yet, so only tests implement it. A request carries NO local data and no local "evidence"
 * (empty storage, new device): the account comes from the verified session on the server, and the server alone decides.
 */
import type { SYNC_SCHEMA_VERSION } from "../control";
import type { SYNC_PROTOCOL_VERSION } from "../scope";

export interface BootstrapRequest {
  readonly project: string;
  readonly protocol: typeof SYNC_PROTOCOL_VERSION;
  readonly schema: typeof SYNC_SCHEMA_VERSION;
}
export type BootstrapRefusal =
  | "unauthenticated" | "incompatible_client" | "account_deleted"
  /** the server's control/audit records contradict each other (§9.1 A6–A8): an operator's decision, never a retry */
  | "control_inconsistent";
/** The result is unknown or temporarily unavailable: network error, timeout, 429, 5xx, a non-JSON body. */
interface Transient { readonly kind: "retry"; readonly retryAfterMs: number | null }
interface Refused { readonly kind: "blocked"; readonly reason: BootstrapRefusal }

export type BootstrapReadResult = { readonly kind: "answer"; readonly answer: unknown } | Refused | Transient;
export type ProvisionResult = { readonly kind: "answer"; readonly answer: unknown } | { readonly kind: "not_eligible" } | Refused | Transient;

export interface BootstrapTransport {
  /** public.sync_bootstrap: read-only. Must honour `signal`; must not throw for HTTP statuses. */
  readBootstrap(request: BootstrapRequest, signal: AbortSignal): Promise<BootstrapReadResult>;
  /** public.sync_provision_account: idempotent (a repeat is a replay). An abort means the result is UNKNOWN. */
  provision(request: BootstrapRequest, signal: AbortSignal): Promise<ProvisionResult>;
}
