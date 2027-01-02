import { afterEach, describe, expect, it, vi } from "vitest";
import { changeTestSubscription, readOrder, readTestPayment, signOrder, startTestCheckout, testConfig, type TestConfig, type TestOrder } from "./creem-test";

const env = {
  CREEM_TEST_ENABLED: "1", CREEM_TEST_API_KEY: "creem_test_fixture", CREEM_TEST_SESSION_SECRET: "test-secret-at-least-thirty-two-characters",
  CREEM_TEST_ORIGIN: "http://127.0.0.1:3146", CREEM_TEST_USER_ID: "user-a", CREEM_TEST_PRO_PRODUCT: "prod_Pro", CREEM_TEST_ELITE_PRODUCT: "prod_Elite",
};
const config = testConfig(env) as TestConfig;
const order: TestOrder = { userId: "user-a", plan: "Pro", requestId: "01234567-89ab-4def-8123-456789abcdef", checkoutId: "ch_Test", expires: Date.now() + 86400000 };
const checkout = { id: order.checkoutId, request_id: order.requestId, mode: "test", product: "prod_Pro", units: 1, status: "completed", order: { status: "paid", currency: "USD", amount: 1290, amount_paid: 1290 }, subscription: "sub_Test", customer: "cust_Test" };
const subscription = { id: "sub_Test", mode: "test", product: "prod_Pro", customer: "cust_Test", status: "active", current_period_end_date: new Date(Date.now() + 86400000).toISOString(), last_transaction_id: "tran_Test" };
const transaction = { id: "tran_Test", mode: "test", status: "paid", currency: "USD", subscription: "sub_Test", customer: "cust_Test", amount_paid: 1290, refunded_amount: 0, period_end: Date.now() + 86400000 };
const json = (value: object) => new Response(JSON.stringify(value), { status: 200 });
function stub(...values: object[]) { const fn = vi.fn(); values.forEach(value => fn.mockResolvedValueOnce(json(value))); vi.stubGlobal("fetch", fn); return fn; }
afterEach(() => { vi.unstubAllGlobals(); });

describe("Creem sandbox boundary", () => {
  it("rejects live keys, production, missing authorization and unsafe origins", () => {
    expect(testConfig(env)).not.toBeNull();
    expect(testConfig({ ...env, CREEM_TEST_API_KEY: "creem_live_fixture" })).toBeNull();
    expect(testConfig({ ...env, VERCEL_ENV: "production" })).toBeNull();
    expect(testConfig({ ...env, CREEM_TEST_USER_ID: "" })).toBeNull();
    expect(testConfig({ ...env, CREEM_TEST_ORIGIN: "http://example.com" })).toBeNull();
  });
  it("binds the signed checkout to one account and plan and rejects tampering", () => {
    const token = signOrder(order, config.secret);
    expect(readOrder(token, config, "user-a", "Pro")).toEqual(order);
    expect(readOrder(token, config, "user-b", "Pro")).toBeNull();
    expect(readOrder(token, config, "user-a", "Elite")).toBeNull();
    expect(readOrder(`x${token}`, config, "user-a", "Pro")).toBeNull();
    expect(readOrder(signOrder({ ...order, expires: 1 }, config.secret), config, "user-a", "Pro")).toBeNull();
  });
  it("creates checkout on the test host with approved product and synthetic metadata", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(json({ id: "prod_Pro", mode: "test", price: 1290, currency: "USD", billing_type: "recurring", billing_period: "every-month", status: "active" })).mockImplementation(async (_url, options) => {
      const body = JSON.parse(options.body);
      return json({ id: "ch_New", request_id: body.request_id, product: body.product_id, units: 1, mode: "test", status: "pending", checkout_url: "https://www.creem.io/test/checkout" });
    });
    vi.stubGlobal("fetch", fetcher);
    const result = await startTestCheckout(config, "Pro", "user-a");
    expect(result.url).toBe("https://www.creem.io/test/checkout");
    expect(fetcher.mock.calls[1][0]).toBe("https://test-api.creem.io/v1/checkouts");
    const body = JSON.parse(fetcher.mock.calls[1][1].body);
    expect(body.product_id).toBe("prod_Pro");
    expect(body.customer.email).toBe("ayra-sandbox@example.com");
    expect(JSON.stringify(body)).not.toContain("user-a");
  });
  it("does not create a checkout if the provider's price differs from the approved price", async () => {
    const fetcher = stub({ id: "prod_Pro", mode: "test", price: 9999, currency: "USD", billing_type: "recurring", billing_period: "every-month", status: "active" });
    await expect(startTestCheckout(config, "Pro", "user-a")).rejects.toThrow("Test product mismatch");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("returns pending without interpreting a redirect as a payment", async () => {
    stub({ ...checkout, status: "pending" });
    expect((await readTestPayment(config, order)).status).toBe("pending");
  });
  it("confirms only matching test checkout, subscription and paid transaction", async () => {
    stub(checkout, subscription, transaction);
    expect((await readTestPayment(config, order)).status).toBe("confirmed");
  });
  it("distinguishes scheduled cancellation from immediate cancellation", async () => {
    stub(checkout, { ...subscription, status: "scheduled_cancel" }, transaction);
    expect((await readTestPayment(config, order)).status).toBe("ending");
    stub(checkout, { ...subscription, status: "canceled" }, transaction);
    expect((await readTestPayment(config, order)).status).toBe("inactive");
  });
  it.each(["refunded", "chargedBack", "declined"])("does not confirm a %s transaction", async status => {
    stub(checkout, subscription, { ...transaction, status });
    expect((await readTestPayment(config, order)).status).toBe("inactive");
  });
  it("records a historical refund without confusing it with the current paid renewal", async () => {
    stub(checkout, subscription, transaction, { ...transaction, id: "tran_Old", status: "refunded", refunded_amount: 1290 });
    const result = await readTestPayment(config, order, "tran_Old");
    expect(result.status).toBe("confirmed");
    expect(result.latestId).toBe("tran_Test");
    expect(result.transactions).toMatchObject([{ id: "tran_Test", refundedAmount: 0 }, { id: "tran_Old", refundedAmount: 1290 }]);
  });
  it("submits an immediate sandbox upgrade only to the verified target product", async () => {
    const fetcher = stub(checkout, subscription, transaction,
      { id: "prod_Elite", mode: "test", price: 2490, currency: "USD", billing_type: "recurring", billing_period: "every-month", status: "active" },
      { id: "sub_Test", mode: "test", product: "prod_Elite", customer: "cust_Test", status: "active" });
    await changeTestSubscription(config, order, "Elite", "tran_Test");
    expect(fetcher.mock.calls[4][0]).toBe("https://test-api.creem.io/v1/subscriptions/sub_Test/upgrade");
    expect(JSON.parse(fetcher.mock.calls[4][1].body)).toEqual({ product_id: "prod_Elite", update_behavior: "proration-charge-immediately" });
  });
  it("schedules cancellation without an immediate charge", async () => {
    const fetcher = stub(checkout, subscription, transaction, { id: "sub_Test", mode: "test", product: "prod_Pro", customer: "cust_Test", status: "scheduled_cancel" });
    await changeTestSubscription(config, order, "Free", "tran_Test");
    expect(JSON.parse(fetcher.mock.calls[3][1].body)).toEqual({ mode: "scheduled", onExecute: "cancel" });
  });
  it("rejects a stale payment identity before any mutation", async () => {
    const fetcher = stub(checkout, subscription, transaction);
    await expect(changeTestSubscription(config, order, "Elite", "tran_Old")).rejects.toThrow("not eligible");
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
  it("rejects a historical transaction belonging to a different subscription", async () => {
    stub(checkout, subscription, transaction, { ...transaction, id: "tran_Old", subscription: "sub_Other" });
    await expect(readTestPayment(config, order, "tran_Old")).rejects.toThrow("Transaction mismatch");
  });
  it("rejects a mismatched product, account or production checkout", async () => {
    stub({ ...checkout, product: "prod_Elite" });
    await expect(readTestPayment(config, order)).rejects.toThrow("Checkout mismatch");
    stub(checkout, { ...subscription, customer: "cust_Other" });
    await expect(readTestPayment(config, order)).rejects.toThrow("Subscription mismatch");
    stub({ ...checkout, mode: "prod" });
    await expect(readTestPayment(config, order)).rejects.toThrow("Checkout mismatch");
  });
});
