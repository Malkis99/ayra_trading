import { ACCOUNT_DOMAINS, isSyncDomain, type SyncDomain } from "./registry";
import { captureSyncScope, isServerCounter, syncAnswerBelongs, type AccountSyncScope, type ServerCounter, type SyncOwnerContext } from "./scope";

export interface DomainObservation {
  readonly domain: SyncDomain;
  readonly scope: AccountSyncScope;
  readonly state: "ready" | "loading" | "conflict" | "error" | "unsupported" | "legacy";
  /** Supplied by the domain decoder; a ready-looking record of unknown schema is not ready. */
  readonly schema: "supported" | "unknown" | "future";
  readonly revision: ServerCounter | null;
  readonly pending: number | null;
}
export interface SyncCheckpoint {
  readonly scope: AccountSyncScope;
  readonly appliedCursor: ServerCounter | null;
  readonly serverCursor: ServerCounter | null;
  readonly verifiedAt: number | null;
}
export type SyncReadiness =
  | { readonly status: "unavailable"; readonly reason: "owner" | "lifecycle" }
  | { readonly status: "offline"; readonly reason: "network" }
  | { readonly status: "error"; readonly reason: "scope" | "contract" | "domain"; readonly domains: readonly SyncDomain[] }
  | { readonly status: "syncing"; readonly reason: "checkpoint" | "freshness" | "network" | "domains"; readonly domains: readonly SyncDomain[] }
  | { readonly status: "synced"; readonly verifiedAt: number };
interface ReadinessInput {
  readonly owner: SyncOwnerContext;
  readonly online: boolean | null;
  readonly checkpoint: SyncCheckpoint | null;
  readonly domains: readonly DomainObservation[];
  readonly now: number;
  /** Operational freshness budget supplied by the coordinator, never a hidden product default. */
  readonly maxAgeMs: number;
}
const validCount = (n: number | null) => n !== null && Number.isSafeInteger(n) && n >= 0;
const sameScope = (scope: AccountSyncScope, owner: SyncOwnerContext) =>
  syncAnswerBelongs(scope, { account: scope.account, project: scope.project, dataEpoch: scope.dataEpoch }, owner);
/** Global readiness cannot silently omit unknown/unsupported required domains or infer success from pending=0. */
export function assessAccountSync(input: ReadinessInput): SyncReadiness {
  const { owner, checkpoint, domains, now, maxAgeMs } = input;
  if (!captureSyncScope(owner)) return { status: "unavailable", reason: "owner" };
  if (owner.lifecycle !== "active") return { status: "unavailable", reason: "lifecycle" };
  if (!Number.isFinite(now) || now < 0 || !Number.isFinite(maxAgeMs) || maxAgeMs <= 0) return { status: "error", reason: "contract", domains: [] };
  const seen = new Map<SyncDomain, DomainObservation>();
  for (const d of domains) {
    if (!isSyncDomain(d.domain) || seen.has(d.domain)) return { status: "error", reason: "contract", domains: [] };
    if (!sameScope(d.scope, owner)) return { status: "error", reason: "scope", domains: [] };
    if (!["supported", "unknown", "future"].includes(d.schema) || !["ready", "loading", "conflict", "error", "unsupported", "legacy"].includes(d.state)
      || (d.pending !== null && !validCount(d.pending)) || (d.revision !== null && !isServerCounter(d.revision))) return { status: "error", reason: "contract", domains: [d.domain] };
    seen.set(d.domain, d);
  }
  if (checkpoint && !sameScope(checkpoint.scope, owner)) return { status: "error", reason: "scope", domains: [] };
  const blocked = ACCOUNT_DOMAINS.filter((domain) => {
    const d = seen.get(domain);
    return d && (d.schema !== "supported" || ["error", "conflict", "unsupported", "legacy"].includes(d.state));
  });
  if (blocked.length) return { status: "error", reason: "domain", domains: blocked };
  if (input.online === false) return { status: "offline", reason: "network" };
  if (input.online !== true) return { status: "syncing", reason: "network", domains: [] };
  const incomplete = ACCOUNT_DOMAINS.filter((domain) => {
    const d = seen.get(domain);
    return !d || d.state !== "ready" || !isServerCounter(d.revision) || !validCount(d.pending) || d.pending !== 0;
  });
  if (incomplete.length) return { status: "syncing", reason: "domains", domains: incomplete };
  if (!checkpoint || !isServerCounter(checkpoint.appliedCursor) || !isServerCounter(checkpoint.serverCursor)
    || checkpoint.appliedCursor !== checkpoint.serverCursor || checkpoint.verifiedAt === null) return { status: "syncing", reason: "checkpoint", domains: [] };
  if (!Number.isFinite(checkpoint.verifiedAt) || checkpoint.verifiedAt < 0 || checkpoint.verifiedAt > now) return { status: "error", reason: "contract", domains: [] };
  if (now - checkpoint.verifiedAt > maxAgeMs) return { status: "syncing", reason: "freshness", domains: [] };
  return { status: "synced", verifiedAt: checkpoint.verifiedAt };
}
