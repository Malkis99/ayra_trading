import { afterEach, describe, expect, it, vi } from "vitest";
import { createRateLimiter, clientIp, gameRateLimitKey, ipKeyedLimiter } from "./rate-limit";
import { DAY_API_RATE, handleDayApi, type DayApiDeps } from "./day-api";
import { ACHIEVEMENTS_API_RATE } from "./achievements-api";
import { SNAPSHOT_API_RATE } from "./migration-snapshot";

const header = "x-vercel-forwarded-for";
const req = (values: Record<string, string | null>): Request =>
  new Request("https://example.com/", {
    headers: new Headers(
      Object.entries(values)
        .filter(([, v]) => v !== null)
        .map(([k, v]): [string, string] => [k, v as string]),
    ),
  });

describe("clientIp (unified game-limit address)", () => {
  it("trusted Vercel header wins over anything else", () => {
    const r = req({ [header]: "203.0.113.5", "x-forwarded-for": "1.2.3.4, 5.6.7.8" });
    expect(clientIp(r)).toBe("203.0.113.5");
  });

  it("an arbitrary X-Forwarded-For chain is never trusted", () => {
    const r = req({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" });
    expect(clientIp(r)).toBe("unknown");
  });

  it("empty or missing headers fall back to unknown", () => {
    expect(clientIp(req({}))).toBe("unknown");
    expect(clientIp(req({ [header]: "" }))).toBe("unknown");
    expect(clientIp(req({ [header]: null }))).toBe("unknown");
  });

  it("whitespace around the trusted address is trimmed", () => {
    const r = req({ [header]: "  203.0.113.5  " });
    expect(clientIp(r)).toBe("203.0.113.5");
  });

  it("whitespace before a comma in the trusted header is trimmed", () => {
    // Headers trims the whole value, so only an inner space before the comma exercises the entry trim.
    const r = req({ [header]: "203.0.113.5 , 198.51.100.2" });
    expect(clientIp(r)).toBe("203.0.113.5");
  });

  it("a comma list takes only the first trusted entry", () => {
    const r = req({ [header]: "203.0.113.5, 198.51.100.2" });
    expect(clientIp(r)).toBe("203.0.113.5");
  });

  it("an invalid IP in the trusted header falls back to unknown", () => {
    const r = req({ [header]: "not-an-ip" });
    expect(clientIp(r)).toBe("unknown");
    const r2 = req({ [header]: "203.0.113.5, bad" });
    expect(clientIp(r2)).toBe("203.0.113.5");
  });

  it("a trusted header that is only whitespace falls back to unknown", () => {
    expect(clientIp(req({ [header]: "   " }))).toBe("unknown");
  });

  it("IPv6 from the trusted header is accepted", () => {
    const r = req({ [header]: "2001:db8::1" });
    expect(clientIp(r)).toBe("2001:db8::1");
  });
});

describe("gameRateLimitKey", () => {
  it("uses the IP alone when there is no user id", () => {
    const r = req({ [header]: "203.0.113.5" });
    expect(gameRateLimitKey(r)).toBe("203.0.113.5");
  });

  it("combines user id and IP", () => {
    const r = req({ [header]: "203.0.113.5" });
    expect(gameRateLimitKey(r, "user-1")).toBe("user-1:203.0.113.5");
  });

  it("falls back to unknown ip for missing address", () => {
    expect(gameRateLimitKey(req({}), "user-1")).toBe("user-1:unknown");
  });
});

describe("createRateLimiter boundary and isolation", () => {
  const now = 1_700_000_000_000;

  it("allows exactly `limit` hits then refuses", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000 });
    expect(limiter.take("a", now).ok).toBe(true);
    expect(limiter.take("a", now).ok).toBe(true);
    const refused = limiter.take("a", now);
    expect(refused.ok).toBe(false);
    expect(refused.ok ? undefined : refused.retryAfterSec).toBeGreaterThan(0);
  });

  it("keeps keys isolated", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    expect(limiter.take("a", now).ok).toBe(true);
    expect(limiter.take("b", now).ok).toBe(true);
    expect(limiter.take("a", now).ok).toBe(false);
  });

  it("expires hits after the window", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    expect(limiter.take("a", now).ok).toBe(true);
    expect(limiter.take("a", now + 60_001).ok).toBe(true);
  });

  it("does not throw when now is NaN", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 });
    expect(() => limiter.take("a", NaN)).not.toThrow();
  });
});

describe("ipKeyedLimiter", () => {
  const now = 1_700_000_000_000;

  it("combines the user id with the parsed address", () => {
    const base = createRateLimiter({ limit: 1, windowMs: 60_000 });
    const r = req({ [header]: "203.0.113.5" });
    const limiter = ipKeyedLimiter(base, r);
    expect(limiter.take("user-1", now).ok).toBe(true);
    expect(limiter.take("user-1", now).ok).toBe(false);
    expect(limiter.take("user-2", now).ok).toBe(true);
  });

  it("spoofed X-Forwarded-For does not change the bucket", () => {
    const base = createRateLimiter({ limit: 1, windowMs: 60_000 });
    const r1 = req({ [header]: "203.0.113.5", "x-forwarded-for": "1.1.1.1" });
    const r2 = req({ [header]: "203.0.113.5", "x-forwarded-for": "2.2.2.2" });
    const l1 = ipKeyedLimiter(base, r1);
    const l2 = ipKeyedLimiter(base, r2);
    expect(l1.take("user-1", now).ok).toBe(true);
    expect(l2.take("user-1", now).ok).toBe(false);
  });
});

describe("a game route under the unified limiter key", () => {
  const ORIGIN = "https://example.com";
  const USER = { id: "11111111-1111-4111-8111-111111111111", token: { sub: "11111111-1111-4111-8111-111111111111", sessionId: "s-1", iat: 1, claim: null } };
  const get = (ip: string) => new Request(`${ORIGIN}/api/game/day/status`, { method: "GET", headers: new Headers({ [header]: ip }) });
  const deps = (limiter: ReturnType<typeof createRateLimiter>): DayApiDeps => ({
    enabled: true,
    getUser: async () => USER,
    rpc: async () => ({ data: null, error: { message: "game_session_stale" } }),
    limiter,
    now: () => new Date("2026-12-31T10:00:00Z"),
    origin: ORIGIN,
  });

  it("still refuses with 429 when the route hands the gate an empty limiter", async () => {
    const base = createRateLimiter({ limit: 2, windowMs: 60_000 });
    const perRequest = () => ipKeyedLimiter(base, get("203.0.113.5"));
    const seen: (number | undefined)[] = [];
    for (let i = 0; i < 2; i++) {
      const out = await handleDayApi(get("203.0.113.5"), "status", deps(perRequest()));
      expect(out.status).not.toBe(429);
      seen.push(out.status);
    }
    const refused = await handleDayApi(get("203.0.113.5"), "status", deps(perRequest()));
    expect(refused.status).toBe(429);
    expect(refused.body.error).toBe("rate_limited");
    expect(Number(refused.headers["Retry-After"])).toBeGreaterThan(0);
  });

  it("reaches the limit at most once per minute for one account on one address", async () => {
    const base = createRateLimiter(DAY_API_RATE);
    for (let i = 0; i < DAY_API_RATE.limit; i++) {
      const out = await handleDayApi(get("203.0.113.5"), "status", deps(ipKeyedLimiter(base, get("203.0.113.5"))));
      expect(out.status).not.toBe(429);
    }
    const refused = await handleDayApi(get("203.0.113.5"), "status", deps(ipKeyedLimiter(base, get("203.0.113.5"))));
    expect(refused.status).toBe(429);
  });
});

type RouteHandler = (req: Request, ctx?: unknown) => Promise<Response>;
type ApiResult = { status: number; body: Record<string, unknown>; headers: Record<string, string> };

async function expectSharedIpKeyedLimiter(getDeps: (ip: string) => Promise<DayApiDeps>, limit: number): Promise<void> {
  const now = 1_700_000_000_000;
  const first = await getDeps("203.0.113.5");
  const second = await getDeps("203.0.113.5");
  for (let i = 0; i < limit; i++) expect(first.limiter.take("user-1", now).ok).toBe(true);
  expect(first.limiter.take("user-1", now).ok).toBe(false);
  // the route module's limiter survives between requests, not a fresh one per request
  expect(second.limiter.take("user-1", now).ok).toBe(false);
  // another trusted address keeps its own bucket
  const other = await getDeps("198.51.100.2");
  expect(other.limiter.take("user-1", now).ok).toBe(true);
  for (let i = 1; i < limit; i++) other.limiter.take("user-1", now);
  expect(other.limiter.take("user-1", now).ok).toBe(false);
}

describe("the four game route handlers wire one shared IP-keyed limiter", () => {
  const MOCK_PATHS = [
    "@/lib/game-server/day-api",
    "@/lib/game-server/achievements-api",
    "@/lib/game-server/migration-snapshot",
    "@/lib/game-server/mission-verify",
  ];

  afterEach(() => {
    for (const p of MOCK_PATHS) vi.doUnmock(p);
    vi.resetModules();
  });

  it("day route hands the shared limiter keyed by the trusted address", async () => {
    vi.resetModules();
    const captured: DayApiDeps[] = [];
    vi.doMock("@/lib/game-server/day-api", async (importOriginal) => {
      const actual = (await importOriginal()) as Record<string, unknown>;
      return {
        ...actual,
        handleDayApi: async (_req: Request, _action: string, deps: DayApiDeps): Promise<ApiResult> => {
          captured.push(deps);
          return { status: 200, body: {}, headers: {} };
        },
      };
    });
    const mod = await import("@/app/api/game/day/[action]/route");
    const GET = mod.GET as unknown as RouteHandler;
    const getDeps = async (ip: string): Promise<DayApiDeps> => {
      captured.length = 0;
      const res = await GET(new Request("https://example.com/api/game/day/status", { headers: { [header]: ip } }), { params: { action: "status" } });
      expect(res.status).toBe(200);
      expect(captured).toHaveLength(1);
      return captured[0]!;
    };
    await expectSharedIpKeyedLimiter(getDeps, DAY_API_RATE.limit);
  });

  it("achievements route hands the shared limiter keyed by the trusted address", async () => {
    vi.resetModules();
    const captured: DayApiDeps[] = [];
    vi.doMock("@/lib/game-server/achievements-api", async (importOriginal) => {
      const actual = (await importOriginal()) as Record<string, unknown>;
      return {
        ...actual,
        handleAchievementsApi: async (_req: Request, deps: DayApiDeps): Promise<ApiResult> => {
          captured.push(deps);
          return { status: 200, body: {}, headers: {} };
        },
      };
    });
    const mod = await import("@/app/api/game/achievements/route");
    const GET = mod.GET as unknown as RouteHandler;
    const getDeps = async (ip: string): Promise<DayApiDeps> => {
      captured.length = 0;
      const res = await GET(new Request("https://example.com/api/game/achievements", { headers: { [header]: ip } }));
      expect(res.status).toBe(200);
      expect(captured).toHaveLength(1);
      return captured[0]!;
    };
    await expectSharedIpKeyedLimiter(getDeps, ACHIEVEMENTS_API_RATE.limit);
  });

  it("migration snapshot route hands the shared limiter keyed by the trusted address", async () => {
    vi.resetModules();
    const captured: DayApiDeps[] = [];
    vi.doMock("@/lib/game-server/migration-snapshot", async (importOriginal) => {
      const actual = (await importOriginal()) as Record<string, unknown>;
      return {
        ...actual,
        handleSnapshotApi: async (_req: Request, deps: DayApiDeps): Promise<ApiResult> => {
          captured.push(deps);
          return { status: 200, body: {}, headers: {} };
        },
      };
    });
    const mod = await import("@/app/api/game/migration/snapshot/route");
    const POST = mod.POST as unknown as RouteHandler;
    const getDeps = async (ip: string): Promise<DayApiDeps> => {
      captured.length = 0;
      const res = await POST(new Request("https://example.com/api/game/migration/snapshot", { method: "POST", headers: { [header]: ip } }));
      expect(res.status).toBe(200);
      expect(captured).toHaveLength(1);
      return captured[0]!;
    };
    await expectSharedIpKeyedLimiter(getDeps, SNAPSHOT_API_RATE.limit);
  });

  it("missions verify route hands the shared limiter keyed by the trusted address", async () => {
    vi.resetModules();
    const captured: DayApiDeps[] = [];
    vi.doMock("@/lib/game-server/mission-verify", async (importOriginal) => {
      const actual = (await importOriginal()) as Record<string, unknown>;
      return {
        ...actual,
        handleMissionVerify: async (_req: Request, deps: DayApiDeps): Promise<ApiResult> => {
          captured.push(deps);
          return { status: 200, body: {}, headers: {} };
        },
      };
    });
    const mod = await import("@/app/api/game/missions/verify/route");
    const POST = mod.POST as unknown as RouteHandler;
    const getDeps = async (ip: string): Promise<DayApiDeps> => {
      captured.length = 0;
      const res = await POST(new Request("https://example.com/api/game/missions/verify", { method: "POST", headers: { [header]: ip } }));
      expect(res.status).toBe(200);
      expect(captured).toHaveLength(1);
      return captured[0]!;
    };
    await expectSharedIpKeyedLimiter(getDeps, DAY_API_RATE.limit);
  });
});
