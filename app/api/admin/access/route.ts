import { NextResponse } from "next/server";
import { readAdminIdentity } from "@/lib/admin/identity";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export async function GET() {
  const result = await readAdminIdentity();
  const headers = { "Cache-Control": "private, no-store" };
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status, headers });
  return NextResponse.json({ allowed: true, userId: result.userId }, { headers });
}
