import { NextResponse } from "next/server";
import { authorizeBillingFeature } from "@/lib/billing/server-access";
import { isMembershipStyle, membershipStyles } from "@/lib/billing/universe-appearance";

export const dynamic = "force-dynamic";

function reply(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function GET(request: Request) {
  const style = new URL(request.url).searchParams.get("style");
  if (!isMembershipStyle(style)) return reply({ error: "unknown_style" }, 400);
  const access = await authorizeBillingFeature(membershipStyles[style].feature);
  if (!access.ok) return reply({ error: access.error }, access.status);
  return reply({ style, userId: access.account.userId });
}
