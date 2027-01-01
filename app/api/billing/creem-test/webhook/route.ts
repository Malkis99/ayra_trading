import { NextResponse } from "next/server";
import { testConfig } from "@/lib/billing/creem-test";
import { testLedger, handleTestEvent } from "@/lib/billing/creem-test-ledger";
import { verifyCreemTestEvent } from "@/lib/billing/creem-webhook";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const config = testConfig();
  const secret = process.env.CREEM_TEST_WEBHOOK_SECRET;
  if (!config || process.env.CREEM_TEST_LEDGER_ENABLED !== "1" || !secret || secret.length < 32) return NextResponse.json({ error: "unavailable" }, { status: 404 });
  try {
    const raw = await req.text();
    const event = verifyCreemTestEvent(raw, req.headers.get("creem-signature"), secret);
    if (!event) return NextResponse.json({ error: "invalid_signature" }, { status: 401 });
    const db = testLedger(process.env.SUPABASE_SERVICE_ROLE_KEY);
    if (!db) throw Error("Ledger disabled");
    await handleTestEvent(db, config, event, raw);
    return NextResponse.json({ received: true });
  } catch { return NextResponse.json({ error: "retry" }, { status: 503 }); }
}
