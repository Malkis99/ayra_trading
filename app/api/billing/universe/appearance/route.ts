import { NextResponse } from "next/server";
import { authorizeBillingFeature } from "@/lib/billing/server-access";
import { readMembershipStyle } from "@/lib/universe/server-catalog";

export const dynamic = "force-dynamic";
function reply(body: object, status = 200) { return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } }); }

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = params.get("style");
  const revision = Number(params.get("revision"));
  if (!id || !Number.isSafeInteger(revision) || revision < 1) return reply({ error: "unknown_style" }, 400);
  try {
    const style = await readMembershipStyle(id, revision);
    if (!style) return reply({ error: "unknown_style" }, 400);
    const access = await authorizeBillingFeature(style.feature);
    if (!access.ok) return reply({ error: access.error }, access.status);
    return reply({ style, userId: access.account.userId });
  } catch {
    return reply({ error: "unavailable" }, 503);
  }
}
