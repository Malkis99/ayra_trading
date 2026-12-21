/**
 * SYNC-05: every timing parameter of the sync runtime in one place. These are TECHNICAL PLACEHOLDER defaults (not
 * product rules and not measured): the architecture requires the real periods to be set after a load check. Each one
 * is configurable, validated, and its effect is checked by tests with a fake clock.
 */
export interface SyncRuntimeConfig {
  /** lease heartbeat period of the leader */
  readonly leaseRenewMs: number;
  /** a lease whose heartbeat has not moved for this long (observer's monotonic clock) may be taken over */
  readonly leaseTtlMs: number;
  /** how often a follower re-reads the lease */
  readonly leaseCheckMs: number;
  /** idle leader: period of the change-feed check (one owner-bound request per period) */
  readonly pollMs: number;
  /** abort a single network request after this long (its command becomes `unknown`) */
  readonly requestTimeoutMs: number;
  /** exponential backoff: first delay, cap (full jitter below the cap) */
  readonly backoffBaseMs: number;
  readonly backoffMaxMs: number;
  /** a server Retry-After is honoured but never above this */
  readonly retryAfterMaxMs: number;
  /** a `sending` claim older than this (store wall clock) is recovered even without a newer lease term */
  readonly recoverAfterMs: number;
  /** bounds of one cycle: sends and feed pages (no unbounded request loops) */
  readonly maxSendsPerCycle: number;
  readonly maxPagesPerCycle: number;
  /** change-feed page size (SYNC-03B allows 1..500) */
  readonly pageLimit: number;
  /** delivery workers of one leader (each claims through the outbox, so one entity's commands stay ordered) */
  readonly maxInFlight: number;
}

export const DEFAULT_SYNC_RUNTIME_CONFIG: SyncRuntimeConfig = Object.freeze({
  leaseRenewMs: 5_000,
  leaseTtlMs: 15_000,
  leaseCheckMs: 5_000,
  pollMs: 30_000,
  requestTimeoutMs: 20_000,
  backoffBaseMs: 1_000,
  backoffMaxMs: 60_000,
  retryAfterMaxMs: 300_000,
  recoverAfterMs: 60_000,
  maxSendsPerCycle: 50,
  maxPagesPerCycle: 20,
  pageLimit: 200,
  maxInFlight: 1,
});

/** setTimeout stores its delay in 32 bits: a larger value fires at once (a tight loop), so no interval may exceed this. */
export const MAX_TIMER_MS = 2_147_483_647;
const INTERVALS: ReadonlyArray<keyof SyncRuntimeConfig> = ["leaseRenewMs", "leaseTtlMs", "leaseCheckMs", "pollMs", "requestTimeoutMs", "backoffBaseMs",
  "backoffMaxMs", "retryAfterMaxMs", "recoverAfterMs"];
/** Upper bounds of the per-cycle work (no unbounded loops of requests). */
const LIMITS: Partial<Record<keyof SyncRuntimeConfig, number>> = { maxSendsPerCycle: 1_000, maxPagesPerCycle: 1_000, pageLimit: 500, maxInFlight: 8 };

const positiveInt = (v: number) => Number.isSafeInteger(v) && v > 0;

/** Defaults + overrides (an undefined override keeps the default), validated: fail fast on a configuration that could spin or never renew in time. */
export function syncRuntimeConfig(overrides: Partial<SyncRuntimeConfig> = {}): SyncRuntimeConfig {
  const given = Object.fromEntries(Object.entries(overrides).filter(([, v]) => v !== undefined));
  const c = Object.freeze({ ...DEFAULT_SYNC_RUNTIME_CONFIG, ...given });
  for (const [k, v] of Object.entries(c)) if (!positiveInt(v)) throw new RangeError(`sync runtime config: ${k} must be a positive integer`);
  for (const k of INTERVALS) if (c[k] > MAX_TIMER_MS) throw new RangeError(`sync runtime config: ${k} must not exceed ${MAX_TIMER_MS} ms (the timer limit)`);
  for (const [k, max] of Object.entries(LIMITS) as Array<[keyof SyncRuntimeConfig, number]>) if (c[k] > max) throw new RangeError(`sync runtime config: ${k} must not exceed ${max}`);
  if (c.retryAfterMaxMs < c.backoffMaxMs) throw new RangeError("sync runtime config: retryAfterMaxMs must not be below backoffMaxMs");
  if (c.leaseRenewMs * 2 > c.leaseTtlMs) throw new RangeError("sync runtime config: leaseTtlMs must be at least twice leaseRenewMs");
  if (c.backoffBaseMs > c.backoffMaxMs) throw new RangeError("sync runtime config: backoffBaseMs must not exceed backoffMaxMs");
  return c;
}
