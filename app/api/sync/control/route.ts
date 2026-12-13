import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { verifiedSessionUser } from "@/lib/game-server/session-user";
import { handleControlRead, syncProjectForBackend } from "@/lib/sync/control-api";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
/** Read-only contract; no provisioning/bootstrap, flags or economy activation. Missing migration/config fails closed. */
export async function GET(req: Request) {
  const client = createSupabaseServerClient();
  const out = await handleControlRead(req, {
    project: client ? syncProjectForBackend(process.env.NEXT_PUBLIC_SUPABASE_URL || "") : null,
    getUser: () => verifiedSessionUser(client!),
    async rpc(args) {
      const { data, error } = await client!.rpc("sync_account_control", args);
      return { data, error };
    },
  });
  return NextResponse.json(out.body, { status: out.status, headers: out.headers });
}
