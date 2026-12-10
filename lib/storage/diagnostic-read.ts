/** Strict observational reads only. No AppStorage singleton: its constructor initializes schema. */
export type ReadResult = { kind: "present"; value: unknown } | { kind: "missing" | "error" | "unavailable" };
export type DiagnosticKey = "ayra_demo_v1" | "ayra_economy_mode" | "ayra_sync_state" | "ayra_sync_outbox" | "ayra_sync_mode";
const keys: readonly DiagnosticKey[] = ["ayra_demo_v1", "ayra_economy_mode", "ayra_sync_state", "ayra_sync_outbox", "ayra_sync_mode"];
export function readDiagnosticSource(userId: string, key: DiagnosticKey): ReadResult {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId) || !keys.includes(key)) return { kind: "unavailable" };
  try {
    const raw = window.localStorage.getItem(`ayra:${userId}:${key}`);
    if (raw === null) return { kind: "missing" };
    if (key === "ayra_economy_mode" || key === "ayra_sync_mode") return { kind: "present", value: raw };
    try { return { kind: "present", value: JSON.parse(raw) as unknown }; }
    catch { return { kind: "error" }; }
  } catch { return { kind: "unavailable" }; }
}
