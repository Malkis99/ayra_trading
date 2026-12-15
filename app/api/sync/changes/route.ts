import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { verifiedSessionUser } from "@/lib/game-server/session-user";
import { syncProjectForBackend } from "@/lib/sync/control-api";
import { handleChangesRead } from "@/lib/sync/changes-api";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
/** Read-only change feed page (metadata only); applies nothing. Missing migration/config fails closed. */
export async function GET(req: Request) {
  const client = createSupabaseServerClient();
  const out = await handleChangesRead(req, {
    project: client ? syncProjectForBackend(process.env.NEXT_PUBLIC_SUPABASE_URL || "") : null,
    getUser: () => verifiedSessionUser(client!),
    async rpc(args) {
      const { data, error } = await client!.rpc("sync_changes", args);
      return { data, error };
    },
  });
  return NextResponse.json(out.body, { status: out.status, headers: out.headers });
}
