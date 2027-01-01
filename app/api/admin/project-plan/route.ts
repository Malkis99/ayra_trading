import { NextResponse } from "next/server";
import { readAdminIdentity } from "@/lib/admin/identity";
import { readProjectPlan } from "@/lib/admin/project-plan";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function GET() {
  const identity = await readAdminIdentity();
  const headers = { "Cache-Control": "private, no-store" };
  if (!identity.ok) return NextResponse.json({ error: identity.error }, { status: identity.status, headers });
  return NextResponse.json(readProjectPlan(), { headers });
}
