export type Plan = "Free" | "Pro" | "Elite";
export type PaidPlan = Exclude<Plan, "Free">;
export type Subscription = {
  plan: PaidPlan;
  status: "active" | "ending" | "past_due" | "revoked";
  paid_through: string;
};

/** Access is limited to the confirmed paid period, including after cancellation. */
export function effectivePlan(subscription: Subscription | null, now = Date.now()): Plan {
  if (!subscription || !["active", "ending", "past_due"].includes(subscription.status)) return "Free";
  if (subscription.plan !== "Pro" && subscription.plan !== "Elite") return "Free";
  return Date.parse(subscription.paid_through) > now ? subscription.plan : "Free";
}
