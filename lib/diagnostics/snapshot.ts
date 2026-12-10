import type { DiagnosticKey, ReadResult } from "@/lib/storage/diagnostic-read";

export type SourceStatus = "present" | "missing" | "error" | "unavailable";
export type Mode = "local" | "migration_scheduled" | "migration_pending" | "cloud_active";
export const isMode = (v: unknown): v is Mode => ["local", "migration_scheduled", "migration_pending", "cloud_active"].includes(String(v));
const object = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const field = (source: ReadResult, test: (v: unknown) => boolean): SourceStatus => source.kind !== "present" ? source.kind : test(source.value) ? "present" : "error";
export type CloudObservation = "loading" | "enabled" | "disabled" | "error" | "unavailable";
/** Allowlisted metadata only: no raw records, ids, server messages, balances or tokens. */
export interface DiagnosticSnapshot {
  fingerprint: string;
  observedAt: string;
  game: SourceStatus;
  profile: SourceStatus;
  character: SourceStatus;
  coins: SourceStatus;
  xp: SourceStatus;
  plan: SourceStatus;
  economyMark: Mode | SourceStatus;
  serverEconomyFlag: boolean;
  cloud: CloudObservation;
  syncMode: "auto" | "manual" | SourceStatus;
  syncRecord: SourceStatus;
  initialSyncRecorded: boolean | null;
  outbox: SourceStatus;
  pending: number | null;
  failed: number | null;
  blocked: number | null;
}
export async function accountFingerprint(project: string, uid: string): Promise<string> {
  const bytes = new TextEncoder().encode(`ayra-diagnostics-v1\n${project}\n${uid}`);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}
export function diagnosticSnapshot(
  read: (key: DiagnosticKey) => ReadResult,
  fingerprint: string,
  cloud: CloudObservation,
  serverEconomyFlag: boolean,
  now: Date,
): DiagnosticSnapshot {
  const game = read("ayra_demo_v1");
  const g = game.kind === "present" && object(game.value) ? game.value : null;
  const part = (valid: boolean, exists = true): SourceStatus => game.kind !== "present" ? game.kind : !g ? "error" : !exists ? "missing" : valid ? "present" : "error";
  const profile = g && object(g.profile) ? g.profile : null;
  const mark = read("ayra_economy_mode");
  const mode = read("ayra_sync_mode");
  const state = read("ayra_sync_state");
  const stateValid = field(state, (v) => object(v) && ["initialSyncAt", "lastSyncAt", "initialUploadStartedAt"].every((k) => v[k] === undefined || (typeof v[k] === "string" && Number.isFinite(Date.parse(v[k])))));
  const outbox = read("ayra_sync_outbox");
  const outboxValid = field(outbox, (v) => Array.isArray(v) && v.every((e: unknown) => object(e) && typeof e.id === "string" && typeof e.table === "string" && typeof e.version === "string" && ["enqueuedAt", "attempts", "nextAttemptAt"].every((k) => typeof e[k] === "number" && Number.isFinite(e[k]) && (e[k] as number) >= 0) && (e.lastError === undefined || typeof e.lastError === "string") && (e.blocked === undefined || typeof e.blocked === "string")));
  const list = outboxValid === "present" && outbox.kind === "present" ? outbox.value as Record<string, unknown>[] : null;
  return {
    fingerprint, observedAt: now.toISOString(),
    game: part(!!g), profile: part(!!profile, g?.profile !== undefined),
    character: part(!!profile && object(profile.appearance) && !!g && object(g.equipment), g?.profile !== undefined && g?.equipment !== undefined),
    coins: part(typeof g?.coins === "number" && Number.isFinite(g.coins) && g.coins >= 0, g?.coins !== undefined),
    xp: part(typeof g?.xp === "number" && Number.isFinite(g.xp) && g.xp >= 0 && Number.isInteger(g.level) && (g.level as number) > 0, g?.xp !== undefined && g?.level !== undefined),
    plan: part(["Free", "Pro", "Elite"].includes(String(g?.plan)), g?.plan !== undefined),
    economyMark: mark.kind === "present" ? isMode(mark.value) ? mark.value : "error" : mark.kind,
    serverEconomyFlag, cloud,
    syncMode: mode.kind === "present" ? mode.value === "auto" || mode.value === "manual" ? mode.value : "error" : mode.kind,
    syncRecord: stateValid,
    initialSyncRecorded: stateValid === "present" && state.kind === "present" && object(state.value) ? typeof state.value.initialSyncAt === "string" : null,
    outbox: outboxValid, pending: list?.length ?? null,
    failed: list ? list.filter((e) => typeof e.lastError === "string" && e.lastError.length > 0).length : null,
    blocked: list ? list.filter((e) => typeof e.blocked === "string").length : null,
  };
}
