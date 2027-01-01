import { createClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { cleanApiKey, getSupabaseEnv } from "@/lib/supabase/config";

export async function universeOwnerContext() {
  if (process.env.AYRA_UNIVERSE_ADMIN_ENABLED !== "1") return { ok: false as const, status: 503, error: "unavailable" };
  try {
    const session = createSupabaseServerClient();
    if (!session) return { ok: false as const, status: 503, error: "unavailable" };
    const { data: { user }, error } = await session.auth.getUser();
    if (error || !user) return { ok: false as const, status: 401, error: "unauthorized" };
    if (user.app_metadata?.ayra_role !== "owner") return { ok: false as const, status: 403, error: "forbidden" };
    const { url, isConfigured } = getSupabaseEnv();
    const key = cleanApiKey(process.env.SUPABASE_SERVICE_ROLE_KEY ?? "");
    if (!isConfigured || !key) return { ok: false as const, status: 503, error: "unavailable" };
    const service = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    return { ok: true as const, actor: user.id, service };
  } catch { return { ok: false as const, status: 503, error: "unavailable" }; }
}

export function ownerRequestOrigin(request: Request): boolean {
  const configured = process.env.AYRA_UNIVERSE_ADMIN_ORIGIN;
  try {
    const expected = new URL(configured || "");
    return expected.origin === configured && request.headers.get("origin") === expected.origin
      && (expected.protocol === "https:" || ["localhost", "127.0.0.1", "[::1]"].includes(expected.hostname));
  } catch { return false; }
}
