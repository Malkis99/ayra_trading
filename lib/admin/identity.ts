import { createHash, timingSafeEqual } from "node:crypto";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Server-only fingerprint of the account explicitly designated by OWNER. No email is bundled into the client.
const OWNER_EMAIL_HASH = "379acb0c15cbf39c0fcd6b24ca8748badaa46ca605036d44014eb509d26b498d";
const OWNER_ACCOUNT_HASH = "0495b0d58174990ab4126a523fb86ec9b30bbc06471da268848b80d96385ec12";
const digest = (value: string) => createHash("sha256").update(value.trim().toLowerCase(), "utf8").digest();

function isolatedTestEmail(): string | undefined {
  const testEmail = process.env.AYRA_ADMIN_TEST_OWNER_EMAIL;
  if (testEmail && process.env.VERCEL_ENV !== "production") {
    if (process.env.NODE_ENV === "test") return testEmail;
    try {
      const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "");
      if (process.env.AYRA_E2E_ISOLATED_BUILD === "1" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) return testEmail;
    } catch { /* No override outside the isolated local test harness. */ }
  }
  return undefined;
}

export function isApprovedAdmin(user: { id: string; email?: string | null; email_confirmed_at?: string | null; app_metadata?: Record<string, unknown> | null }): boolean {
  if (user.app_metadata?.ayra_role !== "owner" || typeof user.email !== "string" || !user.email_confirmed_at || typeof user.id !== "string") return false;
  const testEmail = isolatedTestEmail();
  if (testEmail) return timingSafeEqual(digest(user.email), digest(testEmail));
  return timingSafeEqual(digest(user.email), Buffer.from(OWNER_EMAIL_HASH, "hex")) && timingSafeEqual(digest(user.id), Buffer.from(OWNER_ACCOUNT_HASH, "hex"));
}

export async function readAdminIdentity() {
  try {
    const client = createSupabaseServerClient();
    if (!client) return { ok: false as const, status: 503, error: "unavailable" };
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) return { ok: false as const, status: 401, error: "unauthorized" };
    if (!isApprovedAdmin(user)) return { ok: false as const, status: 403, error: "forbidden" };
    return { ok: true as const, userId: user.id };
  } catch { return { ok: false as const, status: 503, error: "unavailable" }; }
}
