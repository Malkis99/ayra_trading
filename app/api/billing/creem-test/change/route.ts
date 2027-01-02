import { NextResponse } from "next/server";
import { authorizedTestConfig } from "@/lib/billing/test-session";
import { testLedger, planChangesEnabled, getPlanChangeState, preparePlanChange, submitPlanChange } from "@/lib/billing/creem-test-ledger";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET() {
  try {
    const config = await authorizedTestConfig();
    if (!config || !planChangesEnabled()) return reply({ enabled: false });
    const db = testLedger(process.env.SUPABASE_SERVICE_ROLE_KEY);
    if (!db) return reply({ enabled: false });
    return reply({ enabled: true, userId: config.userId, ...await getPlanChangeState(db, config, true) });
  } catch { return reply({ error: "unavailable" }, 503); }
}
export async function POST(req: Request) {
  try {
    const config = await authorizedTestConfig();
    if (!config || !planChangesEnabled()) return reply({ error: "unavailable" }, 404);
    if (req.headers.get("origin") !== config.origin) return reply({ error: "origin" }, 403);
    const { from, to, action, expectedDue } = await req.json();
    if ((from !== "Pro" && from !== "Elite") || !["Free","Pro","Elite"].includes(to) || from === to) return reply({ error: "invalid_plan" }, 400);
    const db = testLedger(process.env.SUPABASE_SERVICE_ROLE_KEY);
    if (!db) return reply({ error: "unavailable" }, 503);
    if (action === "preview") return reply({ userId: config.userId, quote: (await preparePlanChange(db, config, from, to)).quote });
    if (action !== "confirm" || !Number.isSafeInteger(expectedDue) || expectedDue < 0) return reply({ error: "invalid_action" }, 400);
    return reply({ userId: config.userId, ...await submitPlanChange(db, config, from, to, expectedDue) });
  } catch { return reply({ error: "reconcile" }, 409); }
}
