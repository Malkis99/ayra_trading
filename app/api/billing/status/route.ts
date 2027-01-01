import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { effectivePlan, type Subscription } from "@/lib/billing/entitlement";
import { testConfig } from "@/lib/billing/creem-test";

export const dynamic = "force-dynamic";

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET() {
  try {
    const client = createSupabaseServerClient();
    if (!client) return reply({ error: "unavailable" }, 503);
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError || !user) return reply({ error: "unauthorized" }, 401);
    const { data, error } = await client.from("billing_entitlements")
      .select("plan,status,paid_through").eq("user_id", user.id).maybeSingle();
    if (error) return reply({ error: "unavailable" }, 503);
    const subscription = data as Subscription | null;
    const creemTestEnabled = testConfig()?.userId === user.id;
    return reply({ userId: user.id, plan: effectivePlan(subscription), subscription, ...(creemTestEnabled ? { creemTestEnabled: true } : {}) });
  } catch {
    return reply({ error: "unavailable" }, 503);
  }
}
