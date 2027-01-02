import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import type { PaidPlan } from "./entitlement";
import { testPrices } from "./test-catalog";

const endpoint = "https://test-api.creem.io";
export type TestOrder = { userId: string; plan: PaidPlan; requestId: string; checkoutId: string; expires: number; currentPlan?: PaidPlan; pendingPlan?: PaidPlan };
export type TestConfig = { key: string; secret: string; origin: string; userId: string; products: Record<PaidPlan, string> };

export function testConfig(env: Record<string, string | undefined> = process.env): TestConfig | null {
  if (env.CREEM_TEST_ENABLED !== "1" || env.VERCEL_ENV === "production") return null;
  const key = env.CREEM_TEST_API_KEY ?? "", secret = env.CREEM_TEST_SESSION_SECRET ?? "";
  const userId = env.CREEM_TEST_USER_ID ?? "", pro = env.CREEM_TEST_PRO_PRODUCT ?? "", elite = env.CREEM_TEST_ELITE_PRODUCT ?? "";
  if (!key.startsWith("creem_test_") || secret.length < 32 || !userId || !/^prod_[A-Za-z0-9]+$/.test(pro) || !/^prod_[A-Za-z0-9]+$/.test(elite) || pro === elite) return null;
  try {
    const origin = new URL(env.CREEM_TEST_ORIGIN ?? "");
    if (origin.protocol !== "https:" && !(origin.protocol === "http:" && ["localhost", "127.0.0.1"].includes(origin.hostname))) return null;
    if (origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) return null;
    return { key, secret, origin: origin.origin, userId, products: { Pro: pro, Elite: elite } };
  } catch { return null; }
}

export function signOrder(order: TestOrder, secret: string): string {
  const body = Buffer.from(JSON.stringify(order)).toString("base64url");
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
}

export function readOrder(token: string | undefined, config: TestConfig, userId: string, plan: PaidPlan): TestOrder | null {
  if (!token || token.length > 2048) return null;
  const [body, signature, extra] = token.split(".");
  if (!body || !signature || extra) return null;
  const expected = createHmac("sha256", config.secret).update(body).digest();
  const actual = Buffer.from(signature, "base64url");
  if (actual.length !== expected.length || !timingSafeEqual(expected, actual)) return null;
  try {
    const order = JSON.parse(Buffer.from(body, "base64url").toString()) as TestOrder;
    if (order.userId !== userId || order.plan !== plan || !Number.isFinite(order.expires) || order.expires <= Date.now() || !/^ch_[A-Za-z0-9]+$/.test(order.checkoutId) || !/^[0-9a-f-]{36}$/i.test(order.requestId)) return null;
    return order;
  } catch { return null; }
}

type Json = Record<string, unknown>;
function object(value: unknown): Json { return value && typeof value === "object" ? value as Json : {}; }
function id(value: unknown): unknown { return typeof value === "string" ? value : object(value).id; }
function testMode(value: Json) { return value.mode === "test" || value.mode === "sandbox"; }

async function request(config: TestConfig, path: string, body?: Json): Promise<Json> {
  const response = await fetch(`${endpoint}/v1/${path}`, {
    method: body ? "POST" : "GET",
    headers: { "x-api-key": config.key, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw Error(`Creem test API ${response.status}`);
  return object(await response.json());
}

export function creemHostedUrl(value: unknown): string {
  if (typeof value !== "string") throw Error("Missing Creem URL");
  const url = new URL(value);
  if (url.protocol !== "https:" || !["creem.io", "www.creem.io", "checkout.creem.io"].includes(url.hostname) || url.username || url.password || url.port) throw Error("Invalid Creem URL");
  return url.href;
}

function validCheckout(checkout: Json, config: TestConfig, order: TestOrder) {
  return testMode(checkout) && checkout.id === order.checkoutId && checkout.request_id === order.requestId
    && id(checkout.product) === config.products[order.plan] && checkout.units === 1;
}

export async function verifyTestProduct(config: TestConfig, plan: PaidPlan) {
  const productId = config.products[plan];
  const product = await request(config, `products?product_id=${encodeURIComponent(productId)}`);
  if (!testMode(product) || product.id !== productId || product.price !== testPrices[plan] || product.currency !== "USD"
    || product.billing_type !== "recurring" || product.billing_period !== "every-month" || product.status !== "active") throw Error("Test product mismatch");
}

export async function startTestCheckout(config: TestConfig, plan: PaidPlan, userId: string, requestId = randomUUID()) {
  await verifyTestProduct(config, plan);
  const productId = config.products[plan];
  const checkout = await request(config, "checkouts", {
    request_id: requestId, product_id: productId, units: 1,
    customer: { email: "ayra-sandbox@example.com" },
    success_url: `${config.origin}/plans`, metadata: { ayra_test_order: requestId },
  });
  const order: TestOrder = { userId, plan, requestId, checkoutId: String(checkout.id), expires: Date.now() + 7 * 86400000 };
  if (!validCheckout(checkout, config, order) || checkout.status !== "pending" || !/^ch_[A-Za-z0-9]+$/.test(order.checkoutId)) throw Error("Unexpected test checkout");
  return { order, url: creemHostedUrl(checkout.checkout_url) };
}

export async function getTestCheckout(config: TestConfig, order: TestOrder) {
  const checkout = await request(config, `checkouts?checkout_id=${encodeURIComponent(order.checkoutId)}`);
  if (!validCheckout(checkout, config, order)) throw Error("Checkout mismatch");
  return checkout;
}

export async function readTestPayment(config: TestConfig, order: TestOrder, eventTransaction?: string) {
  const observedAt = new Date().toISOString();
  const checkout = await getTestCheckout(config, order);
  const payment = object(checkout.order);
  const subscriptionId = id(checkout.subscription), customerId = id(checkout.customer);
  if (checkout.status !== "completed") return { status: ["expired", "canceled"].includes(String(checkout.status)) ? "inactive" as const : "pending" as const, paidThrough: null, customerId: null, subscriptionId: null, observedAt, transactions: [], latestId: null, providerPlan: order.currentPlan ?? order.plan, periodStart: null, providerStatus: String(checkout.status) };
  if (payment.currency !== "USD" || payment.amount !== testPrices[order.plan]
    || typeof payment.amount_paid !== "number" || payment.amount_paid < testPrices[order.plan]
    || typeof subscriptionId !== "string" || !/^sub_[A-Za-z0-9]+$/.test(subscriptionId)
    || typeof customerId !== "string" || !/^cust_[A-Za-z0-9]+$/.test(customerId)) throw Error("Payment not verified");
  const subscription = await request(config, `subscriptions?subscription_id=${encodeURIComponent(subscriptionId)}`);
  const providerPlan = (["Pro", "Elite"] as const).find(plan => id(subscription.product) === config.products[plan]);
  if (!testMode(subscription) || subscription.id !== subscriptionId || !providerPlan
    || ![order.currentPlan ?? order.plan, order.pendingPlan].includes(providerPlan) || id(subscription.customer) !== customerId) throw Error("Subscription mismatch");
  const periodStart = typeof subscription.current_period_start_date === "string" ? subscription.current_period_start_date : null;
  const paidThrough = typeof subscription.current_period_end_date === "string" ? subscription.current_period_end_date : null;
  const transaction = object(subscription.last_transaction);
  const transactionId = subscription.last_transaction_id;
  const latest = typeof transactionId === "string" && /^tran_[A-Za-z0-9]+$/.test(transactionId)
    ? await request(config, `transactions?transaction_id=${encodeURIComponent(transactionId)}`) : transaction;
  const paid = testMode(latest) && latest.status === "paid" && latest.currency === "USD"
    && latest.subscription === subscriptionId && latest.customer === customerId
    && typeof latest.amount_paid === "number" && latest.amount_paid >= testPrices[providerPlan]
    && (latest.refunded_amount === null || latest.refunded_amount === 0)
    && typeof latest.period_end === "number" && latest.period_end > Date.now();
  const normalize = (tx: Json) => {
    if (!testMode(tx) || typeof tx.id !== "string" || !/^tran_[A-Za-z0-9]+$/.test(tx.id)
      || tx.subscription !== subscriptionId || tx.customer !== customerId || tx.currency !== "USD"
      || !Number.isSafeInteger(tx.amount_paid) || Number(tx.amount_paid) < 0
      || (tx.refunded_amount != null && (!Number.isSafeInteger(tx.refunded_amount) || Number(tx.refunded_amount) < 0))
      || typeof tx.status !== "string" || !Number.isSafeInteger(tx.period_end)) throw Error("Transaction mismatch");
    return { id: tx.id, amountPaid: Number(tx.amount_paid), refundedAmount: Number(tx.refunded_amount ?? 0),
      status: tx.status, periodEnd: new Date(Number(tx.period_end)).toISOString() };
  };
  const transactions = latest.id ? [normalize(latest)] : [];
  if (eventTransaction && eventTransaction !== latest.id) {
    if (!/^tran_[A-Za-z0-9]+$/.test(eventTransaction)) throw Error("Invalid transaction");
    const historical = await request(config, `transactions?transaction_id=${encodeURIComponent(eventTransaction)}`);
    if (historical.id !== eventTransaction) throw Error("Transaction identity mismatch");
    transactions.push(normalize(historical));
  }
  // Sandbox display and ledger never grant live entitlements.
  const active = paid && ["active", "scheduled_cancel"].includes(String(subscription.status)) && paidThrough !== null && Date.parse(paidThrough) > Date.now();
  return { status: active ? (subscription.status === "scheduled_cancel" ? "ending" as const : "confirmed" as const) : "inactive" as const, paidThrough, customerId, subscriptionId, observedAt, transactions, latestId: typeof latest.id === "string" ? latest.id : null, providerPlan, periodStart, providerStatus: String(subscription.status) };
}

export async function openTestPortal(config: TestConfig, order: TestOrder) {
  const payment = await readTestPayment(config, order);
  if (!payment.customerId) throw Error("No verified customer");
  const portal = await request(config, "customers/billing", { customer_id: payment.customerId });
  return creemHostedUrl(portal.customer_portal_link);
}


// An operation is submitted only after the server has durably reserved the intent.
// Do not retry a timed-out mutation: reconcile the provider state first.
export async function changeTestSubscription(config: TestConfig, order: TestOrder, target: "Free" | PaidPlan, expectedTransaction: string) {
  const snapshot = await readTestPayment(config, order);
  if (!snapshot.subscriptionId || !snapshot.customerId || snapshot.providerPlan !== (order.currentPlan ?? order.plan)
    || snapshot.providerStatus !== "active" || snapshot.latestId !== expectedTransaction) throw Error("Subscription not eligible");
  if (target !== "Free") await verifyTestProduct(config, target);
  const path = `subscriptions/${encodeURIComponent(snapshot.subscriptionId)}/`;
  const result = target === "Free"
    ? await request(config, path + "cancel", { mode: "scheduled", onExecute: "cancel" })
    : await request(config, path + "upgrade", { product_id: config.products[target], update_behavior: snapshot.providerPlan === "Pro" ? "proration-charge-immediately" : "proration-none" });
  if (!testMode(result) || result.id !== snapshot.subscriptionId || id(result.customer) !== snapshot.customerId
    || (target === "Free" ? result.status !== "scheduled_cancel" : id(result.product) !== config.products[target])) throw Error("Unexpected plan-change response");
}
