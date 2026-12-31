import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { cleanApiKey, cleanSupabaseUrl } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { DAY_API_RATE, serverEconomyEnabled } from "@/lib/game-server/day-api";
import { handleMissionVerify, missionPayoutsEnabled } from "@/lib/game-server/mission-verify";
import { createRateLimiter, ipKeyedLimiter } from "@/lib/game-server/rate-limit";
import { verifiedSessionUser } from "@/lib/game-server/session-user";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const limiter = createRateLimiter(DAY_API_RATE);

function siteOrigin(req: Request): string | null {
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (!host) return null;
  const proto = req.headers.get("x-forwarded-proto") || new URL(req.url).protocol.replace(":", "");
  return `${proto}://${host}`;
}

async function handle(req: Request) {
  const { url } = cleanSupabaseUrl(process.env.NEXT_PUBLIC_SUPABASE_URL || "");
  const serviceKey = cleanApiKey(process.env.SUPABASE_SERVICE_ROLE_KEY || "");
  const session = serverEconomyEnabled() ? createSupabaseServerClient() : null;
  const enabled = serverEconomyEnabled() && !!session && !!url && !!serviceKey;
  const service = enabled ? createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
  const out = await handleMissionVerify(req, {
    enabled,
    payoutsEnabled: missionPayoutsEnabled(),
    getUser: () => verifiedSessionUser(session!),
    async rpc(fn, args) {
      const { data, error } = await service!.rpc(fn, args);
      return { data, error: error ? { code: error.code, message: error.message } : null };
    },
    limiter: ipKeyedLimiter(limiter, req),
    now: () => new Date(),
    origin: siteOrigin(req),
  });
  return NextResponse.json(out.body, { status: out.status, headers: out.headers });
}

export const POST = handle;
