import { describe, expect, it, vi } from "vitest";
import { readTestHistory, testLedger } from "./creem-test-ledger";
import type { TestConfig } from "./creem-test";

const config: TestConfig = { userId: "owner", key: "creem_test_fixture", secret: "secret", origin: "http://localhost", products: { Pro: "prod_Pro", Elite: "prod_Elite" } };
const transaction = { transaction_id: "tran_1", request_id: "request-1", amount_paid: 1290, refunded_amount: 1290, currency: "USD", status: "refunded", period_end: "2027-02-01T00:00:00Z", observed_at: "2027-01-01T00:00:00Z" };
function database(orders: object[] = [{ request_id: "request-1", plan: "Pro" }]) {
  const first = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), limit: vi.fn().mockResolvedValue({ data: [transaction], error: null }) };
  const second = { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), in: vi.fn().mockResolvedValue({ data: orders, error: null }) };
  const from = vi.fn().mockImplementation((name: string) => name === "billing_test_transactions" ? first : second);
  return { db: { from } as unknown as NonNullable<ReturnType<typeof testLedger>>, first, second };
}
describe("private sandbox ledger history", () => {
  it("scopes both queries to the authenticated account and preserves refund amounts", async () => {
    const { db, first, second } = database();
    const result = await readTestHistory(db, config);
    expect(first.eq).toHaveBeenCalledWith("user_id", "owner");
    expect(second.eq).toHaveBeenCalledWith("user_id", "owner");
    expect(second.in).toHaveBeenCalledWith("request_id", ["request-1"]);
    expect(result.items).toEqual([{ id: "tran_1", plan: "Pro", amountPaid: 1290, refundedAmount: 1290, currency: "USD", status: "refunded", periodEnd: transaction.period_end, observedAt: transaction.observed_at }]);
  });
  it("fails closed when an order is missing from the authenticated owner's rows", async () => {
    const { db } = database([]);
    await expect(readTestHistory(db, config)).rejects.toThrow("binding mismatch");
  });
});
