import { NextResponse } from "next/server";
import { readBillingAccount } from "@/lib/billing/server-access";
import { billingCapabilities } from "@/lib/billing/features";
import { testConfig } from "@/lib/billing/creem-test";

export const dynamic = "force-dynamic";

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET() {
  const result = await readBillingAccount();
  if (!result.ok) return reply({ error: result.error }, result.status);
  const creemTestEnabled = testConfig()?.userId === result.account.userId;
  return reply({ ...result.account, capabilities: billingCapabilities(result.account.plan), ...(creemTestEnabled ? { creemTestEnabled: true } : {}) });
}
