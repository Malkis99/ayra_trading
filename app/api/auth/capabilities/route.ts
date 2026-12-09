import { NextResponse } from "next/server";
import { readAuthCapabilities } from "@/lib/auth/capabilities";

/**
 * AUTH-PR1: GET /api/auth/capabilities — whether auth letters can be sent and the public Turnstile site key
 * (lib/auth/capabilities.ts). No user data, no secrets; read at request time from the server's environment.
 */
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(readAuthCapabilities(), { headers: { "Cache-Control": "no-store" } });
}
