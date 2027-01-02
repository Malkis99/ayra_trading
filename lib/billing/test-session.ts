import { createSupabaseServerClient } from "@/lib/supabase/server";
import { testConfig } from "./creem-test";

/** A sandbox request is authorized only for the configured authenticated account. */
export async function authorizedTestConfig() {
  const config = testConfig();
  if (!config) return null;
  const client = createSupabaseServerClient();
  if (!client) return null;
  const { data: { user }, error } = await client.auth.getUser();
  return !error && user?.id === config.userId ? config : null;
}
