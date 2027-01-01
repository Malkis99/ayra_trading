import { randomUUID } from "node:crypto";
import { testLedger, bindCheckout, reserveOrder, recoverOrder, reconcileOrder } from "@/lib/billing/creem-test-ledger";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { creemHostedUrl, getTestCheckout, openTestPortal, readOrder, readTestPayment, signOrder, startTestCheckout, testConfig } from "@/lib/billing/creem-test";
import type { PaidPlan } from "@/lib/billing/entitlement";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const cookieName = (plan: PaidPlan) => `ayra_creem_test_${plan.toLowerCase()}`;
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

async function authorized() {
  const config = testConfig();
  if (!config) return null;
  const client = createSupabaseServerClient();
  if (!client) return null;
  const { data: { user }, error } = await client.auth.getUser();
  return !error && user?.id === config.userId ? config : null;
}

export async function GET() {
  try { return reply({ enabled: !!await authorized() }); }
  catch { return reply({ enabled: false }); }
}

export async function POST(req: Request) {
  try {
    const config = await authorized();
    if (!config) return reply({ error: "unavailable" }, 404);
    if (req.headers.get("origin") !== config.origin) return reply({ error: "origin" }, 403);
    const body = await req.json();
    const plan = body?.plan;
    if (plan !== "Pro" && plan !== "Elite") return reply({ error: "invalid_plan" }, 400);
    const action = body?.action;
    if (!["checkout", "status", "portal"].includes(action)) return reply({ error: "invalid_action" }, 400);
    const ledger = testLedger(process.env.SUPABASE_SERVICE_ROLE_KEY);
    const cookieOrder = readOrder(cookies().get(cookieName(plan))?.value, config, config.userId, plan);
    const order = ledger ? await recoverOrder(ledger, config, plan) : cookieOrder;
    if (action === "checkout") {
      if (order) {
        const previous = await getTestCheckout(config, order);
        if (previous.status === "completed") return reply({ error: "already_completed" }, 409);
        if (previous.status === "pending" && typeof previous.checkout_url === "string") {
          return reply({ url: creemHostedUrl(previous.checkout_url) });
        }
        if (ledger) {
          const state = await reconcileOrder(ledger, config, order);
          if (state.status !== "inactive") return reply({ error: "checkout_pending" }, 409);
        }
      }
      const requestId = randomUUID();
      if (ledger) await reserveOrder(ledger, config, plan, requestId);
      const created = await startTestCheckout(config, plan, config.userId, requestId);
      if (ledger) await bindCheckout(ledger, created.order);
      const response = reply({ url: created.url });
      response.cookies.set(cookieName(plan), signOrder(created.order, config.secret), {
        httpOnly: true, secure: config.origin.startsWith("https:"), sameSite: "lax", path: "/api/billing/creem-test", maxAge: 7 * 86400,
      });
      return response;
    }
    if (!order) return reply({ status: "not_started" });
    if (action === "portal") return reply({ url: await openTestPortal(config, order) });
    const payment = ledger ? await reconcileOrder(ledger, config, order) : await readTestPayment(config, order);
    return reply({ status: payment.status, paidThrough: payment.paidThrough });
  } catch { return reply({ error: "unavailable" }, 503); }
}
