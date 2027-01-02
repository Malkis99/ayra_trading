import { createClient } from "@supabase/supabase-js";
import { createHash, randomUUID } from "node:crypto";
import { readTestPayment, changeTestSubscription, type TestConfig, type TestOrder } from "./creem-test";
import type { CreemTestEvent } from "./creem-webhook";
import { quotePlanChange } from "./plan-change";
import type { Plan, PaidPlan } from "./entitlement";
import type { TestPaymentHistory } from "./test-history";

export function testLedger(key: string | undefined, env = process.env) {
  if (env.CREEM_TEST_LEDGER_ENABLED !== "1" || env.VERCEL_ENV === "production") return null;
  if (!key || !env.NEXT_PUBLIC_SUPABASE_URL) throw Error("Sandbox ledger unavailable");
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
export function planChangeMutationsEnabled() { return planChangesEnabled() && process.env.CREEM_TEST_PLAN_CHANGE_MUTATIONS === "1"; }
export function planChangesEnabled() { return process.env.CREEM_TEST_PLAN_CHANGE_ENABLED === "1" && process.env.VERCEL_ENV !== "production"; }
type Ledger = NonNullable<ReturnType<typeof testLedger>>;
type Row = { request_id: string; user_id: string; plan: PaidPlan; checkout_id: string | null; subscription_id: string | null; current_plan?: PaidPlan | null };
const columns = () => "request_id,user_id,plan,checkout_id,subscription_id" + (planChangesEnabled() ? ",current_plan" : "");

export async function reserveOrder(db: Ledger, config: TestConfig, plan: PaidPlan, requestId: string) {
  const { error } = planChangesEnabled() ? await db.rpc("reserve_billing_test_order_v2", { p_request: requestId, p_user: config.userId, p_plan: plan }) : await db.from("billing_test_orders").insert({ request_id: requestId, user_id: config.userId, plan });
  if (error) throw Error("Order reservation failed");
}
export async function bindCheckout(db: Ledger, order: TestOrder) {
  const { error, data } = await db.from("billing_test_orders").update({ checkout_id: order.checkoutId })
    .eq("request_id", order.requestId).eq("user_id", order.userId).is("checkout_id", null).select("checkout_id").maybeSingle();
  if (error) throw Error("Checkout binding failed");
  if (!data) {
    const { data: existing, error: lookupError } = await db.from("billing_test_orders").select("checkout_id")
      .eq("request_id", order.requestId).eq("user_id", order.userId).single();
    if (lookupError || existing.checkout_id !== order.checkoutId) throw Error("Checkout binding mismatch");
  }
}
function asOrder(row: Row, checkoutId: string): TestOrder {
  if (row.checkout_id && row.checkout_id !== checkoutId) throw Error("Checkout mismatch");
  return { userId: row.user_id, plan: row.plan, requestId: row.request_id, checkoutId, expires: Date.now() + 86400000, ...(row.current_plan ? { currentPlan: row.current_plan } : {}) };
}
export async function recoverOrder(db: Ledger, config: TestConfig, plan: PaidPlan) {
  const query = db.from("billing_test_orders").select(columns()).eq("user_id", config.userId).not("checkout_id", "is", null);
  const filtered = planChangesEnabled() ? query.or(`current_plan.eq.${plan},and(current_plan.is.null,plan.eq.${plan})`) : query.eq("plan", plan);
  const { data, error } = await filtered.order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw Error("Order lookup failed");
  return data && (data as unknown as Row).checkout_id ? withPendingPlan(db, asOrder(data as unknown as Row, (data as unknown as Row).checkout_id!)) : null;
}
export async function reconcileOrder(db: Ledger, config: TestConfig, order: TestOrder, event?: CreemTestEvent, raw?: string, transaction?: string) {
  const snapshot = await readTestPayment(config, await withPendingPlan(db, order), transaction);
  if (event && snapshot.status === "pending") throw Error("Payment still pending");
  const eventPayment = snapshot.transactions.find(item => item.id === transaction);
  if (event?.eventType === "subscription.paid" && (!eventPayment || !["paid", "refunded", "chargeback", "chargedBack", "disputed"].includes(eventPayment.status))) throw Error("Payment not reflected yet");
  if (event?.eventType === "refund.created" && (!eventPayment || eventPayment.refundedAmount <= 0)) throw Error("Refund not reflected yet");
  if (event?.eventType === "dispute.created" && (!eventPayment || !["chargeback", "chargedBack", "disputed"].includes(eventPayment.status))) throw Error("Dispute not reflected yet");
  const { error } = await db.rpc(planChangesEnabled() ? "record_billing_test_snapshot_v2" : "record_billing_test_snapshot", {
    p_request: order.requestId, p_checkout: order.checkoutId, p_subscription: snapshot.subscriptionId,
    p_customer: snapshot.customerId, p_status: snapshot.status, p_paid_through: snapshot.paidThrough,
    p_observed: snapshot.observedAt, p_transactions: snapshot.transactions, p_latest: snapshot.latestId,
    p_event: event?.id ?? null, p_digest: raw ? createHash("sha256").update(raw).digest("hex") : null, p_type: event?.eventType ?? null,
    ...(planChangesEnabled() ? { p_provider_plan: snapshot.providerPlan, p_provider_status: snapshot.providerStatus } : {}),
  });
  if (error) throw Error("Ledger reconciliation failed");
  const { data, error: readError } = await db.from("billing_test_orders").select("status,paid_through").eq("request_id", order.requestId).single();
  if (readError) throw Error("Ledger status unavailable");
  const status = data.status !== "pending" && (!data.paid_through || Date.parse(data.paid_through) <= Date.now()) ? "inactive" : data.status;
  return { status, paidThrough: data.paid_through, portalAvailable: Boolean(snapshot.customerId), checkoutAvailable: ["canceled","expired"].includes(snapshot.providerStatus) && (!snapshot.paidThrough || Date.parse(snapshot.paidThrough)<=Date.now()) };
}
const id = (value: unknown) => typeof value === "string" ? value : value && typeof value === "object" && "id" in value ? value.id : null;
export async function handleTestEvent(db: Ledger, config: TestConfig, event: CreemTestEvent, raw: string) {
  const digest = createHash("sha256").update(raw).digest("hex");
  const { data: recorded, error: lookupError } = await db.from("billing_test_events").select("digest").eq("event_id", event.id).maybeSingle();
  if (lookupError) throw Error("Event lookup failed");
  if (recorded) {
    if (recorded.digest !== digest) throw Error("Event identity collision");
    return;
  }
  const object = event.object;
  const checkout = event.eventType === "checkout.completed";
  const financial = ["refund.created", "dispute.created"].includes(event.eventType);
  if (!checkout && !financial && !event.eventType.startsWith("subscription.")) return;
  const tx = financial && object.transaction && typeof object.transaction === "object" ? object.transaction as Record<string, unknown> : null;
  const subscription = financial ? id(object.subscription) ?? id(tx?.subscription) : id(object);
  const reference = checkout ? object.request_id : subscription;
  if (typeof reference !== "string") throw Error("Missing event binding");
  const { data, error } = await db.from("billing_test_orders").select(columns())
    .eq(checkout ? "request_id" : "subscription_id", reference).eq("user_id", config.userId).maybeSingle();
  if (error || !data) throw Error("Event binding not ready");
  const checkoutId = checkout ? object.id : (data as unknown as Row).checkout_id;
  if (typeof checkoutId !== "string" || !/^ch_[A-Za-z0-9]+$/.test(checkoutId)) throw Error("Missing checkout");
  const transaction = financial ? id(object.transaction) : event.eventType === "subscription.paid" ? id(object.last_transaction) ?? object.last_transaction_id : undefined;
  if ((financial || event.eventType === "subscription.paid") && typeof transaction !== "string") throw Error("Missing financial transaction");
  await reconcileOrder(db, config, asOrder(data as unknown as Row, checkoutId), event, raw, typeof transaction === "string" ? transaction : undefined);
}

/** Only the authenticated sandbox owner's normalized records, most recent first. */
export async function readTestHistory(db: Ledger, config: TestConfig): Promise<TestPaymentHistory> {
  const limit = 50;
  const { data: rows, error } = await db.from("billing_test_transactions")
    .select("transaction_id,request_id,amount_paid,refunded_amount,currency,status,period_end,observed_at" + (planChangesEnabled() ? ",transaction_plan" : ""))
    .eq("user_id", config.userId).order("observed_at", { ascending: false }).order("transaction_id", { ascending: false }).limit(limit + 1);
  if (error || !rows) throw Error("Payment history unavailable");
  const selected = (rows as unknown as { transaction_id: string; request_id: string; amount_paid: number; refunded_amount: number; currency: string; status: string; period_end: string; observed_at: string; transaction_plan?: PaidPlan | null }[]).slice(0, limit);
  const orderIds = Array.from(new Set(selected.map(row => row.request_id)));
  if (!orderIds.length) return { userId: config.userId, available: true, items: [], hasMore: false };
  const { data: orders, error: ordersError } = await db.from("billing_test_orders")
    .select("request_id,plan" + (planChangesEnabled() ? ",current_plan" : "")).eq("user_id", config.userId).in("request_id", orderIds);
  if (ordersError || !orders) throw Error("Payment history orders unavailable");
  const byId = new Map((orders as unknown as { request_id: string; plan: PaidPlan; current_plan?: PaidPlan | null }[]).map(row => [row.request_id, row]));
  const items = selected.map(row => {
    const order = byId.get(row.request_id);
    const plan = row.transaction_plan ?? (order?.current_plan ? null : order?.plan ?? null);
    if (!order || (plan !== null && plan !== "Pro" && plan !== "Elite") || row.currency !== "USD") throw Error("Payment history binding mismatch");
    if (!Number.isSafeInteger(row.amount_paid) || row.amount_paid < 0 || !Number.isSafeInteger(row.refunded_amount) || row.refunded_amount < 0) throw Error("Invalid payment history amount");
    return { id: row.transaction_id, plan, amountPaid: row.amount_paid, refundedAmount: row.refunded_amount, currency: "USD" as const, status: row.status, periodEnd: row.period_end, observedAt: row.observed_at };
  });
  return { userId: config.userId, available: true, items, hasMore: rows.length > limit };
}

async function pendingChange(db: Ledger, userId: string) {
  const { data, error } = await db.from("billing_test_plan_changes").select("id,request_id,source_plan,target_plan,state,estimated_due,effective_at")
    .eq("user_id", userId).in("state", ["submitting", "scheduled", "uncertain"]).maybeSingle();
  if (error) throw Error("Plan-change state unavailable");
  return data;
}
async function withPendingPlan(db: Ledger, order: TestOrder): Promise<TestOrder> {
  if (!planChangesEnabled()) return order;
  const change = await pendingChange(db, order.userId);
  if (change?.request_id !== order.requestId || !["Pro", "Elite"].includes(change.target_plan)) return order;
  return { ...order, pendingPlan: change.target_plan as PaidPlan };
}
export async function getPlanChangeState(db: Ledger, config: TestConfig, refresh = false) {
  let pending = await pendingChange(db, config.userId);
  if (refresh && pending) {
    const { data, error } = await db.from("billing_test_orders").select(columns()).eq("request_id", pending.request_id).eq("user_id", config.userId).single();
    if (error || !data) throw Error("Plan-change order not available");
    const row = data as unknown as Row;
    if (row.checkout_id) {
      await reconcileOrder(db, config, asOrder(row, row.checkout_id));
      pending = await pendingChange(db, config.userId);
    }
  }
  const { data, error } = await db.from("billing_test_orders").select(columns())
    .eq("user_id", config.userId).in("status", ["confirmed", "ending"]).gt("paid_through", new Date().toISOString()).limit(2);
  if (error) throw Error("Plan-change order unavailable");
  const rows = (data ?? []) as unknown as Row[];
  return { canConfirm: planChangeMutationsEnabled(), pending, ambiguous: rows.length > 1, current: rows.length === 1 ? rows[0].current_plan ?? rows[0].plan : null };
}
export async function preparePlanChange(db: Ledger, config: TestConfig, from: PaidPlan, to: Plan) {
  const state = await getPlanChangeState(db, config);
  if (state.pending || state.current !== from) throw Error("Plan change unavailable");
  const order = await recoverOrder(db, config, from);
  if (!order) throw Error("No subscription");
  const reconciled = await reconcileOrder(db, config, order);
  const snapshot = await readTestPayment(config, order);
  if (snapshot.providerStatus !== "active" || reconciled.status !== "confirmed" || !snapshot.periodStart || !snapshot.paidThrough || !snapshot.latestId) throw Error("No verified paid period");
  return { order, latest: snapshot.latestId, quote: quotePlanChange(from, to, snapshot.periodStart, snapshot.paidThrough, Date.now()) };
}
export async function submitPlanChange(db: Ledger, config: TestConfig, from: PaidPlan, to: Plan, expected: number) {
  if (!planChangeMutationsEnabled()) throw Error("Plan changes disabled");
  const { order, latest, quote } = await preparePlanChange(db, config, from, to);
  if (quote.estimatedDue !== expected) throw Error("Quote changed");
  const id = randomUUID();
  const { error } = await db.from("billing_test_plan_changes").insert({
    id, request_id: order.requestId, user_id: config.userId, source_plan: from, target_plan: to,
    previous_transaction: latest, estimated_due: quote.estimatedDue, effective_at: quote.effectiveAt,
  });
  if (error) throw Error("Another plan change is pending");
  try {
    await changeTestSubscription(config, order, to, latest);
    const { error: updateError } = await db.from("billing_test_plan_changes").update({ state: "scheduled", updated_at: new Date().toISOString() }).eq("id", id).eq("state", "submitting");
    if (updateError) throw Error("Plan-change state unavailable");
    await reconcileOrder(db, config, order);
  } catch {
    // A provider timeout can mean that the operation succeeded. Never submit a
    // second charge automatically, and keep the reservation until reconciled.
    await db.from("billing_test_plan_changes").update({ state: "uncertain", updated_at: new Date().toISOString() }).eq("id", id).eq("state", "submitting");
    throw Error("Plan change requires reconciliation");
  }
  return getPlanChangeState(db, config);
}
