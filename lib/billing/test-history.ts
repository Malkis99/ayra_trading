import type { PaidPlan } from "./entitlement";

export type TestPaymentHistoryItem = {
  id: string;
  plan: PaidPlan | null;
  amountPaid: number;
  refundedAmount: number;
  currency: "USD";
  status: string;
  periodEnd: string;
  observedAt: string;
};
export type TestPaymentHistory = {
  userId: string;
  available: boolean;
  items: TestPaymentHistoryItem[];
  hasMore: boolean;
};
