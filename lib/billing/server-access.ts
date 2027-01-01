import { createSupabaseServerClient } from "@/lib/supabase/server";
import { effectivePlan, type Plan, type Subscription } from "./entitlement";
import { featureAccess, type BillingFeature } from "./features";

type BillingAccount = { userId: string; plan: Plan; subscription: Subscription | null };
type AccountResult = { ok: true; account: BillingAccount } | { ok: false; status: 401 | 503; error: "unauthorized" | "unavailable" };

/** Resolve only the authenticated account from the current server session. */
export async function readBillingAccount(): Promise<AccountResult> {
  try {
    const client = createSupabaseServerClient();
    if (!client) return { ok: false, status: 503, error: "unavailable" };
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError || !user) return { ok: false, status: 401, error: "unauthorized" };
    const { data, error } = await client.from("billing_entitlements")
      .select("plan,status,paid_through").eq("user_id", user.id).maybeSingle();
    if (error) return { ok: false, status: 503, error: "unavailable" };
    const subscription = data as Subscription | null;
    return { ok: true, account: { userId: user.id, plan: effectivePlan(subscription), subscription } };
  } catch {
    return { ok: false, status: 503, error: "unavailable" };
  }
}

/** Call immediately before a protected server action, using its server-selected feature ID. */
export async function authorizeBillingFeature(feature: BillingFeature) {
  const result = await readBillingAccount();
  if (!result.ok) return result;
  const access = featureAccess(result.account.plan, feature);
  if (!access.allowed) return { ok: false as const, status: 403 as const, error: access.reason };
  return result;
}
