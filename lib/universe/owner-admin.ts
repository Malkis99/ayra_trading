import { createClient } from "@supabase/supabase-js";
import { readAdminIdentity } from "@/lib/admin/identity";
import { cleanApiKey, getSupabaseEnv } from "@/lib/supabase/config";

export async function universeOwnerContext(serviceKey: string | undefined) {
  if (process.env.AYRA_UNIVERSE_ADMIN_ENABLED !== "1") return { ok: false as const, status: 503, error: "unavailable" };
  try {
    const identity = await readAdminIdentity();
    if (!identity.ok) return identity;
    const { url, isConfigured } = getSupabaseEnv();
    const key = cleanApiKey(serviceKey ?? "");
    if (!isConfigured || !key) return { ok: false as const, status: 503, error: "unavailable" };
    const service = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    return { ok: true as const, actor: identity.userId, service };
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
