import { NextResponse } from "next/server";
import { readMembershipStyles } from "@/lib/universe/server-catalog";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store" };
export async function GET() {
  try {
    return NextResponse.json({ styles: await readMembershipStyles() }, { headers });
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 503, headers });
  }
}
