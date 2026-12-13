import type { SyncOwnerContext, AccountSyncScope } from "./scope";
import { captureSyncScope } from "./scope";
import { ACCOUNT_DOMAINS } from "./registry";
import type { DomainObservation, SyncCheckpoint } from "./readiness";
export const A = "00000000-0000-4000-8000-000000000001";
export const B = "00000000-0000-4000-8000-000000000002";
export const owner = (edits: Partial<SyncOwnerContext> = {}): SyncOwnerContext => ({
  confirmedUserId: A, project: "test-project", dataEpoch: "0", controlRevision: "0", lifecycle: "active",
  activeSpace: `account:${A}`, loadedSpace: `account:${A}`, authGeneration: 1, spaceGeneration: 1, ...edits,
});
export function scope(context = owner()): AccountSyncScope {
  const value = captureSyncScope(context);
  if (!value) throw new Error("Invalid synthetic scope");
  return value;
}
export const observations = (s = scope()): DomainObservation[] => ACCOUNT_DOMAINS.map((domain) => ({ domain, scope: s, state: "ready", schema: "supported", revision: "0", pending: 0 }));
export const checkpoint = (s = scope()): SyncCheckpoint => ({ scope: s, appliedCursor: "0", serverCursor: "0", verifiedAt: 1000 });
