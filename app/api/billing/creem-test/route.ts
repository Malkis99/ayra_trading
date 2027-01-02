import { randomUUID } from "node:crypto";
import { planChangesEnabled, getPlanChangeState, testLedger, bindCheckout, reserveOrder, recoverOrder, reconcileOrder } from "@/lib/billing/creem-test-ledger";
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { authorizedTestConfig } from "@/lib/billing/test-session";
import { creemHostedUrl, getTestCheckout, openTestPortal, readOrder, readTestPayment, signOrder, startTestCheckout } from "@/lib/billing/creem-test";
import type { PaidPlan } from "@/lib/billing/entitlement";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const cookieName = (plan: PaidPlan) => `ayra_creem_test_${plan.toLowerCase()}`;
const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export async function GET() {
  try { return reply({ enabled: !!await authorizedTestConfig() }); }
  catch { return reply({ enabled: false }); }
}

export async function POST(req: Request) {
  try {
    const config = await authorizedTestConfig();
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
      if (ledger && planChangesEnabled()) {
        const state = await getPlanChangeState(ledger, config);
        if (state.pending || state.ambiguous || (state.current && state.current !== plan)) return reply({ error: "plan_change_required" }, 409);
      }
      if (order) {
        const previous = await getTestCheckout(config, order);
        if (previous.status === "completed") {
          if (!ledger || !planChangesEnabled()) return reply({ error: "already_completed" }, 409);
          const payment = await readTestPayment(config, order);
          if (!["canceled","expired"].includes(payment.providerStatus) || (payment.paidThrough && Date.parse(payment.paidThrough)>Date.now())) return reply({ error: "already_completed" }, 409);
          await reconcileOrder(ledger, config, order);
        }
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
    return reply({ status: payment.status, paidThrough: payment.paidThrough, portalAvailable: "portalAvailable" in payment ? payment.portalAvailable : Boolean(payment.customerId), checkoutAvailable: "checkoutAvailable" in payment && payment.checkoutAvailable });
  } catch { return reply({ error: "unavailable" }, 503); }
}
