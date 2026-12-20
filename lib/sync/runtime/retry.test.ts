// @vitest-environment node
/** SYNC-05 timing parameters, backoff/jitter/Retry-After, and the SYNC-03B feed reader mapping. */
import { describe, expect, it } from "vitest";
import { DEFAULT_SYNC_RUNTIME_CONFIG, syncRuntimeConfig } from "./config";
import { changesUrl, createHttpChangesReader } from "./http-changes";
import { backoffDelay, parseRetryAfter, retryDelay } from "./retry";

const req = { project: "test-project", account: "00000000-0000-4000-8000-0000000000a1", dataEpoch: "5", after: "7", limit: 50, authGeneration: 1, spaceGeneration: 1 } as never;

describe("SYNC-05 runtime config", () => {
  it("defaults are valid; unsafe overrides fail fast", () => {
    expect(syncRuntimeConfig()).toEqual(DEFAULT_SYNC_RUNTIME_CONFIG);
    for (const bad of [{ pollMs: 0 }, { leaseTtlMs: 1500, leaseRenewMs: 1000 }, { backoffBaseMs: 9, backoffMaxMs: 8 }, { pageLimit: 501 }, { maxInFlight: 9 }, { requestTimeoutMs: 1.5 }]) {
      expect(() => syncRuntimeConfig(bad)).toThrow(RangeError);
    }
  });
});

describe("SYNC-05 retry delays", () => {
  const cfg = { backoffBaseMs: 1000, backoffMaxMs: 8000, retryAfterMaxMs: 20_000 };
  it("exponential with full jitter between base/2 and the capped ceiling; never 0, never above the cap", () => {
    expect([1, 2, 3, 4, 5, 50].map((n) => backoffDelay(n, cfg, () => 0))).toEqual([500, 500, 500, 500, 500, 500]);
    expect([1, 2, 3, 4, 5, 50].map((n) => backoffDelay(n, cfg, () => 1))).toEqual([1000, 2000, 4000, 8000, 8000, 8000]);
    expect(backoffDelay(3, cfg, () => Number.NaN)).toBe(4000);
  });
  it("Retry-After wins when longer, clamped to [base, retryAfterMax]", () => {
    expect(retryDelay(1, 15_000, cfg, () => 0)).toBe(15_000);
    expect(retryDelay(1, 999_999, cfg, () => 0)).toBe(20_000);
    expect(retryDelay(4, 10, cfg, () => 1)).toBe(8000);
    expect(retryDelay(1, -5, cfg, () => 0)).toBe(500);
  });
  it("parses delta-seconds and HTTP dates; junk is ignored", () => {
    const now = Date.parse("2026-12-20T10:00:00Z");
    expect(parseRetryAfter("120", now)).toBe(120_000);
    expect(parseRetryAfter("Sun, 20 Dec 2026 10:00:30 GMT", now)).toBe(30_000);
    expect([null, "", "-1", "1e3", "soon"].map((v) => parseRetryAfter(v, now))).toEqual([null, null, null, null, null]);
  });
});

describe("SYNC-05 SYNC-03B change feed reader", () => {
  const reply = (status: number, body: unknown, retryAfter: string | null = null) => async () =>
    ({ status, headers: { get: (n: string) => (n === "Retry-After" ? retryAfter : n.toLowerCase() === "content-type" ? "application/json" : null) }, json: async () => body });
  it("builds exactly the approved GET query", () => {
    expect(changesUrl(req)).toBe("/api/sync/changes?protocol=1&schema=2&epoch=5&after=7&limit=50");
  });
  it("maps statuses strictly: page, typed blocks, bounded retries (with Retry-After)", async () => {
    const signal = new AbortController().signal;
    const read = (status: number, body: unknown, ra: string | null = null) => createHttpChangesReader(reply(status, body, ra), { wallClock: () => 0 })(req, signal);
    const r = req as unknown as Record<string, string>;
    const page = { account: r.account, project: r.project, dataEpoch: r.dataEpoch, after: r.after, head: r.after, changes: [] };
    expect(await read(200, page)).toEqual({ kind: "page", page });
    expect(await read(200, { any: 1 })).toEqual({ kind: "retry", retryAfterMs: null }); // not a page for this request: not a server result
    expect(await read(409, { error: "epoch_mismatch" })).toEqual({ kind: "blocked", reason: "epoch_mismatch" });
    expect(await read(410, { error: "cursor_expired" })).toEqual({ kind: "blocked", reason: "cursor_expired" });
    expect(await read(404, { error: "control_not_provisioned" })).toEqual({ kind: "blocked", reason: "control_not_provisioned" });
    expect(await read(426, { error: "incompatible_client" })).toEqual({ kind: "blocked", reason: "incompatible_client" });
    expect(await read(503, { error: "sync_unavailable" }, "30")).toEqual({ kind: "retry", retryAfterMs: 30_000 });
    expect(await read(429, null, "5")).toEqual({ kind: "retry", retryAfterMs: 5000 });
    expect(await read(409, { error: "something_new" })).toEqual({ kind: "retry", retryAfterMs: null });
    expect(await read(200, null)).toEqual({ kind: "retry", retryAfterMs: null });
  });
});
