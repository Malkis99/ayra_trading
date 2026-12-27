"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import { captureMarketAccount as captureAccount } from "@/lib/market/account-scope";
import { AppStorage } from "@/lib/storage";
import { COMPANION_EVENT, companionStorage } from "@/lib/storage/companion";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { isE2EMockEnabled } from "@/lib/supabase/config";
import { fromRows, isRowId, mergeAtoms, same, toRows, type Atoms, type Records, type Rows } from "./sync-merge";

/**
 * The companion's records on every device of the account (migration 0035, docs/companion-09.md). A row is changed only
 * from the revision this device has read; made from an older one it is read and merged again. The device keeps working
 * on its own records without the network, without the table and with the cloud switch off.
 */
export const COMPANION_TABLE = "companion_records";
/** The same pace as the Market's sync. */
export const DEBOUNCE_MS = 1500, PULL_MS = 5 * 60_000, RETRY_MS = 30_000;
const TRIES = 4;

export class CompanionCloudError extends Error {
  constructor(public readonly code: string | undefined, message: string) { super(message); this.name = "CompanionCloudError"; }
}
export interface CompanionRow { id: string; revision: number; data: Atoms }
export interface CompanionRemote {
  currentUserId(): Promise<string | null>;
  /** user_features.cloud_sync (0004): the same switch as the Journal's and the Market's. */
  isSyncEnabled(user: string): Promise<boolean>;
  heads(user: string): Promise<{ id: string; revision: number }[]>;
  rows(user: string, ids: string[]): Promise<CompanionRow[]>;
  /** The new revision; null: the row is no longer the one this change was made from (`from` null: it did not exist). */
  put(user: string, id: string, data: Atoms, from: number | null): Promise<number | null>;
}

const check = (error: { code?: string; message?: string } | null) => { if (error) throw new CompanionCloudError(error.code, error.message || "cloud error"); };

export class SupabaseCompanionRemote implements CompanionRemote {
  constructor(private readonly getClient: () => SupabaseClient | null) {}
  private table() {
    const c = this.getClient();
    if (!c) throw new CompanionCloudError("not_configured", "Supabase is not configured");
    return c.from(COMPANION_TABLE);
  }
  async currentUserId() {
    const c = this.getClient();
    return c ? (await c.auth.getSession()).data.session?.user?.id ?? null : null;
  }
  async isSyncEnabled(user: string) {
    const { data, error } = await this.getClient()!.from("user_features").select("cloud_sync").eq("user_id", user).maybeSingle();
    check(error);
    return (data as { cloud_sync?: boolean } | null)?.cloud_sync === true;
  }
  async heads(user: string) {
    const { data, error } = await this.table().select("id, revision").eq("user_id", user).order("id").range(0, 999);
    check(error);
    return (data ?? []) as { id: string; revision: number }[];
  }
  async rows(user: string, ids: string[]) {
    const { data, error } = await this.table().select("id, revision, data").eq("user_id", user).in("id", ids);
    check(error);
    return (data ?? []) as CompanionRow[];
  }
  async put(user: string, id: string, data: Atoms, from: number | null) {
    // the owner is named in every write: a token of another account fails on RLS instead of writing there
    const { data: done, error } = from === null
      ? await this.table().insert({ user_id: user, id, data }).select("revision")
      : await this.table().update({ data }).eq("user_id", user).eq("id", id).eq("revision", from).select("revision");
    if (error?.code === "23505") return null; // another device made it first
    check(error);
    return (done as { revision: number }[] | null)?.[0]?.revision ?? null;
  }
}

/** The device side. `base`: the values and revision both sides had last, row by row. */
export type Base = Record<string, { rev: number; atoms: Atoms }>;
export interface CompanionLocal {
  userId(): string | null;
  read(): Records;
  /** False: there was no room. */
  write(next: Records): boolean;
  base(): Base;
  saveBase(base: Base): boolean;
}
const isBase = (v: unknown): v is { rev: number; atoms: Atoms } => { const r = v as { rev?: unknown; atoms?: unknown } | null; return !!r && typeof r.rev === "number" && !!r.atoms && typeof r.atoms === "object" && !Array.isArray(r.atoms); };
export const appCompanion = (owner: string): CompanionLocal => ({
  userId: () => (AppStorage.getActiveSpaceId() === owner ? AppStorage.getUserId() : null),
  read: () => companionStorage.readAll(owner),
  write: (next) => companionStorage.writeAll(owner, next),
  base: () => { const rows = companionStorage.readSync(owner)?.rows; return Object.fromEntries(Object.entries(rows && typeof rows === "object" ? rows : {}).filter(([id, r]) => isRowId(id) && isBase(r))) as Base; },
  saveBase: (base) => companionStorage.writeSync(owner, base),
});

/**
 * - `on` — the same on every device; `guest` — not signed in; `waiting` — the account is still opening;
 * - `flagOff` — the cloud switch of the account is off; `noTable` — migration 0035 is not applied;
 * - `offline` — no answer (tried again soon); `refused` — an error of the cloud or no room on the device.
 */
export type CompanionSyncKind = "on" | "guest" | "waiting" | "flagOff" | "noTable" | "offline" | "refused";
const MISSING_TABLE = new Set(["PGRST205", "42P01", "PGRST106"]);
export const classify = (error: unknown): CompanionSyncKind => (!(error instanceof CompanionCloudError) ? "offline" : error.code && MISSING_TABLE.has(error.code) ? "noTable" : error.code || !/fetch|network|load failed|timeout/i.test(error.message) ? "refused" : "offline");

const ids = (...list: object[]) => Array.from(new Set(list.flatMap((x) => Object.keys(x))));
/** Is there anything here that the cloud has not seen? */
export const hasNews = (local: CompanionLocal) => { const base = local.base(), here = toRows(local.read()); return ids(base, here).some((id) => !same(here[id] ?? {}, base[id]?.atoms ?? {})); };

/** One exchange: read what changed there, merge, write here, send what is new. */
export async function syncCompanionOnce(remote: CompanionRemote, local: CompanionLocal): Promise<CompanionSyncKind> {
  const scope = captureAccount(() => local.userId());
  try {
    const user = await remote.currentUserId();
    if (!scope.current()) return "waiting";
    if (!user) return "guest";
    if (user !== scope.userId) return "waiting";
    const enabled = await remote.isSyncEnabled(user);
    if (!scope.current()) return "waiting";
    if (!enabled) return "flagOff";

    for (let i = 0; i < TRIES; i++) {
      const heads = new Map((await remote.heads(user)).filter((h) => isRowId(h.id)).map((h) => [h.id, h.revision]));
      if (!scope.current()) return "waiting";
      const seen = local.base(), mine = toRows(local.read());
      const wanted = Array.from(heads.keys()).filter((id) => seen[id]?.rev !== heads.get(id) || !same(mine[id] ?? {}, seen[id].atoms));
      const cloud = new Map((wanted.length ? await remote.rows(user, wanted) : []).map((r) => [r.id, r]));
      if (!scope.current()) return "waiting";

      // both may have changed while the rows were coming; from here to the send nothing waits
      const base = local.base(), records = local.read(), here = toRows(records), merged: Rows = { ...here };
      const work = ids(base, here, Object.fromEntries(heads)).filter((id) => cloud.has(id) || !heads.has(id));
      // a row the cloud no longer has (its table was made anew) is sent again, never read as «everything was deleted»
      for (const id of work) merged[id] = mergeAtoms(cloud.has(id) ? base[id]?.atoms ?? {} : {}, here[id] ?? {}, cloud.get(id)?.data ?? {});
      if (work.some((id) => !same(merged[id], here[id] ?? {})) && !local.write(fromRows(merged, records))) return "refused";
      // what did not fit here (a full day, a full list) stays in the cloud and is not in the base: it is never taken for deleted
      const kept = toRows(local.read()), next: Base = { ...base }, send: string[] = [];
      for (const id of work) {
        const row = cloud.get(id);
        if (row && same(merged[id], row.data)) next[id] = { rev: row.revision, atoms: kept[id] ?? {} };
        else { if (!row) delete next[id]; if (row || Object.keys(merged[id]).length) send.push(id); }
      }
      if (!local.saveBase(next)) return "refused";

      let late = false;
      for (const id of send) {
        const rev = await remote.put(user, id, merged[id], cloud.get(id)?.revision ?? null);
        if (!scope.current()) return "waiting";
        if (rev === null) late = true;
        else if (!local.saveBase({ ...local.base(), [id]: { rev, atoms: kept[id] ?? {} } })) return "refused";
      }
      if (!late) return "on";
    }
    return "offline"; // other devices were faster every time; tried again soon
  } catch (error) {
    return scope.current() ? classify(error) : "waiting";
  } finally { scope.dispose(); }
}

/** Two open tabs share one record, so they take turns. */
async function inTurn(owner: string, run: () => Promise<CompanionSyncKind>): Promise<CompanionSyncKind> {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  return locks?.request ? locks.request(`ayra-companion-sync:${owner}`, run) : run();
}

// ---- the state for the screens ----
let status: { space: string | null; kind: CompanionSyncKind } = { space: null, kind: "guest" };
const listeners = new Set<() => void>();
const setStatus = (space: string, kind: CompanionSyncKind) => { if (status.space === space && status.kind === kind) return; status = { space, kind }; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); const off = spaceTabChannel.subscribe(l); return () => { listeners.delete(l); off(); }; };
const current = (): CompanionSyncKind => (!AppStorage.getUserId() ? "guest" : isE2EMockEnabled() ? "noTable" : status.space === AppStorage.getActiveSpaceId() ? status.kind : "waiting");
export const useCompanionSyncStatus = () => useSyncExternalStore(subscribe, current, () => "guest" as const);

/**
 * Runs while the companion's dock is on the page, also when the companion is off (another device may turn it on): at
 * once, after a change, when the tab comes back, every 5 minutes, 30 seconds after a failed try.
 */
export function useCompanionCloudSync(): void {
  useEffect(() => {
    if (isE2EMockEnabled()) return;
    const remote = new SupabaseCompanionRemote(createSupabaseBrowserClient);
    let running = false, again = false, stopped = false;
    let timer: ReturnType<typeof setTimeout> | null = null, retry: ReturnType<typeof setTimeout> | null = null;
    const drop = () => { if (timer) clearTimeout(timer); timer = null; };
    const run = async () => {
      drop();
      if (stopped || !AppStorage.getUserId()) return;
      if (running) { again = true; return; }
      running = true;
      do {
        again = false;
        const space = AppStorage.getActiveSpaceId();
        const kind = await inTurn(space, () => syncCompanionOnce(remote, appCompanion(space)));
        if (!stopped && AppStorage.getActiveSpaceId() === space) setStatus(space, kind);
        if (retry) clearTimeout(retry);
        retry = !stopped && (kind === "offline" || kind === "waiting") ? setTimeout(run, RETRY_MS) : null;
      } while (again && !stopped);
      running = false;
    };
    // without the table there is nobody to tell: it is asked again on the next page load
    const missing = () => status.kind === "noTable" && status.space === AppStorage.getActiveSpaceId();
    const onChange = () => { if (!missing() && AppStorage.getUserId() && hasNews(appCompanion(AppStorage.getActiveSpaceId()))) { drop(); timer = setTimeout(run, DEBOUNCE_MS); } };
    const pull = () => { if (!missing()) void run(); };
    const onVisible = () => { if (document.visibilityState === "visible") pull(); else if (timer) void run(); };
    const flush = () => { if (timer) void run(); };
    const offSpace = spaceTabChannel.subscribe((m) => { if (m.fromSpaceId !== m.toSpaceId) queueMicrotask(run); });
    void run();
    window.addEventListener(COMPANION_EVENT, onChange);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", pull);
    window.addEventListener("pagehide", flush);
    const every = setInterval(pull, PULL_MS);
    return () => {
      flush();
      stopped = true;
      drop();
      if (retry) clearTimeout(retry);
      clearInterval(every);
      offSpace();
      window.removeEventListener(COMPANION_EVENT, onChange);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", pull);
      window.removeEventListener("pagehide", flush);
    };
  }, []);
}
