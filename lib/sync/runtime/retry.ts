/** SYNC-05: bounded retry delays (exponential backoff with full jitter; Retry-After honoured within a cap). */
import type { SyncRuntimeConfig } from "./config";

/**
 * Delay before retry number `failures` (1 = first retry): a uniform value in [base/2, min(max, base·2^(failures−1))].
 * The lower bound keeps a retry from firing immediately; the cap keeps every delay finite.
 */
export function backoffDelay(failures: number, config: Pick<SyncRuntimeConfig, "backoffBaseMs" | "backoffMaxMs">, random: () => number): number {
  const n = Math.max(1, Math.min(failures, 31));
  const ceiling = Math.min(config.backoffMaxMs, config.backoffBaseMs * 2 ** (n - 1));
  const floor = Math.min(ceiling, Math.ceil(config.backoffBaseMs / 2));
  const r = random();
  const unit = Number.isFinite(r) ? Math.min(Math.max(r, 0), 1) : 1;
  return Math.round(floor + (ceiling - floor) * unit);
}

/** The next delay: a server Retry-After (clamped to [base, retryAfterMax]) wins over the computed backoff when longer. */
export function retryDelay(failures: number, retryAfterMs: number | null, config: Pick<SyncRuntimeConfig, "backoffBaseMs" | "backoffMaxMs" | "retryAfterMaxMs">,
  random: () => number): number {
  const computed = backoffDelay(failures, config, random);
  if (retryAfterMs === null || !Number.isFinite(retryAfterMs) || retryAfterMs < 0) return computed;
  return Math.max(computed, Math.min(Math.max(Math.round(retryAfterMs), config.backoffBaseMs), config.retryAfterMaxMs));
}

/** Retry-After header → ms: delta-seconds or an HTTP date (relative to `nowMs`); anything else → null. */
export function parseRetryAfter(value: string | null, nowMs: number): number | null {
  if (value === null) return null;
  const text = value.trim();
  if (/^[0-9]{1,9}$/.test(text)) return Number(text) * 1000;
  const at = Date.parse(text);
  return Number.isFinite(at) && /[A-Za-z]/.test(text) ? Math.max(0, at - nowMs) : null;
}
