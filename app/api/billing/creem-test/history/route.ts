import { NextResponse } from "next/server";
import { authorizedTestConfig } from "@/lib/billing/test-session";
import { readTestHistory, testLedger } from "@/lib/billing/creem-test-ledger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET() {
  try {
    const config = await authorizedTestConfig();
    if (!config) return reply({ error: "unavailable" }, 404);
    const db = testLedger(process.env.SUPABASE_SERVICE_ROLE_KEY);
    if (!db) return reply({ userId: config.userId, available: false, items: [], hasMore: false });
    return reply(await readTestHistory(db, config));
  } catch { return reply({ error: "unavailable" }, 503); }
}
