import { isIP } from "node:net";

/**
 * A sliding-window request limit per key, kept in this server instance's memory.
 *
 * Limitation: on Vercel every instance has its own memory, so the limit is per instance, not global. The Map below lives in
 * one process only; a shared store (Postgres/Redis) is an OWNER decision and is out of scope here. Enough for a read-only
 * shadow check (no money, no writes); a paying route (Q4.3) needs a shared limit.
 */
export interface RateLimiter {
  /** true = allowed (and counted); false = over the limit. `retryAfterSec` when refused. */
  take(key: string, nowMs: number): { ok: true } | { ok: false; retryAfterSec: number };
}

export function createRateLimiter(opts: { limit: number; windowMs: number; maxKeys?: number }): RateLimiter {
  const hits = new Map<string, number[]>();
  const maxKeys = opts.maxKeys ?? 10_000;
  return {
    take(key, nowMs) {
      const from = nowMs - opts.windowMs;
      const list = (hits.get(key) || []).filter((t) => t > from);
      if (list.length >= opts.limit) {
        hits.set(key, list);
        return { ok: false, retryAfterSec: Math.max(1, Math.ceil((list[0] + opts.windowMs - nowMs) / 1000)) };
      }
      list.push(nowMs);
      hits.delete(key); // re-insert: the map stays ordered by last use
      hits.set(key, list);
      // memory bound: forget the least recently used keys
      while (hits.size > maxKeys) hits.delete(hits.keys().next().value as string);
      return { ok: true };
    },
  };
}

/**
 * One address parse shared by the four game handlers. Only the Vercel-documented header that the trusted proxy overwrites is
 * trusted; an arbitrary client-supplied X-Forwarded-For chain is never trusted. Invalid or missing addresses fall back to
 * "unknown" so they share one bucket instead of crashing the request.
 */
export function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-vercel-forwarded-for");
  if (forwarded) {
    // a header that exists but has no valid first entry is not a parse: "unknown" for it too
    const first = forwarded.split(",")[0].trim();
    if (first && isIP(first)) return first;
  }
  return "unknown";
}

/** Rate-limit key combining a user id with the parsed source address. */
export function gameRateLimitKey(req: Request, userId?: string): string {
  const ip = clientIp(req);
  return userId ? `${userId}:${ip}` : ip;
}

/** A limiter whose keys carry the parsed address, so a route's per-user limit also tracks the source address. */
export function ipKeyedLimiter(base: RateLimiter, req: Request): RateLimiter {
  return {
    take(key, nowMs) {
      return base.take(gameRateLimitKey(req, key), nowMs);
    },
  };
}
