import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cleanApiKey, getSupabaseEnv } from "@/lib/supabase/config";
import { deploymentSystems, migrationPlan, migrationSnapshotDate, type LiveState, type MigrationEntry } from "./deployment-plan";

async function probe(service: SupabaseClient, entry: MigrationEntry): Promise<LiveState> {
  if (!entry.probe) return "unchecked";
  try {
    const signal = AbortSignal.timeout(6000);
    const response = "rpc" in entry.probe
      ? await service.rpc(entry.probe.rpc).abortSignal(signal)
      : await service.from(entry.probe.table).select(entry.probe.column, { head: true }).limit(0).abortSignal(signal);
    if (!response.error) return "present";
    if (["42P01", "42703", "42883", "PGRST202", "PGRST204", "PGRST205"].includes(response.error.code)) return "unavailable";
  } catch { /* A transport or permission failure does not prove a missing migration. */ }
  return "unchecked";
}

export async function readDeploymentReadiness(serviceKey: string | undefined) {
  const { url, isConfigured } = getSupabaseEnv();
  const key = cleanApiKey(serviceKey ?? "");
  let service: SupabaseClient | null = null;
  if (isConfigured && key) {
    try { service = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }); } catch { /* Snapshot remains visible. */ }
  }
  const migrations = await Promise.all(migrationPlan.map(async entry => {
    const { probe: _probe, ...safe } = entry;
    return { ...safe, live: service ? await probe(service, entry) : "unchecked" as LiveState };
  }));
  return { snapshotDate: migrationSnapshotDate, checkedAt: new Date().toISOString(), environment: process.env.VERCEL_ENV ?? "local", liveConfigured: Boolean(service), migrations, systems: deploymentSystems(process.env, Boolean(key)) };
}
