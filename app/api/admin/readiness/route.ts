import { NextResponse } from "next/server";
import { readAdminIdentity } from "@/lib/admin/identity";
import { readDeploymentReadiness } from "@/lib/admin/readiness";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function GET() {
  const identity = await readAdminIdentity();
  const headers = { "Cache-Control": "private, no-store" };
  if (!identity.ok) return NextResponse.json({ error: identity.error }, { status: identity.status, headers });
  return NextResponse.json(await readDeploymentReadiness(process.env.SUPABASE_SERVICE_ROLE_KEY), { headers });
}
