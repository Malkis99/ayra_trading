import { AppStorage, buildKey } from "./index";
import { spaceTabChannel } from "@/lib/auth/space-channel";

export const SOCIAL_KEY = "ayra_social_v1";
const SOCIAL_EVENT = "ayra:social-changed";
export type SocialRaw = { status: "raw"; raw: string | null } | { status: "unavailable"; reason: "storage" | "owner" | "deleted" };

function current(owner: string) {
  return AppStorage.getActiveSpaceId() === owner;
}
function deleted(owner: string) { return owner.startsWith("account:") && AppStorage.isAccountDeleted(owner.slice(8)); }
export function readSocialRaw(owner: string, key = SOCIAL_KEY): SocialRaw {
  if (typeof window === "undefined") return { status: "unavailable", reason: "storage" };
  if (!current(owner)) return { status: "unavailable", reason: "owner" };
  if (deleted(owner)) return { status: "unavailable", reason: "deleted" };
  try { return { status: "raw", raw: window.localStorage.getItem(buildKey(AppStorage.resolveSpace(), key)) }; }
  catch { return { status: "unavailable", reason: "storage" }; }
}

/** Event values are hints only: always reread the active owner's committed record. No polling. */
export function subscribeSocial(owner: string, notify: () => void, key = SOCIAL_KEY) {
  const fullKey = current(owner) ? buildKey(AppStorage.resolveSpace(), key) : null;
  const storage = (event: StorageEvent) => { if (event.key === null || event.key === fullKey) notify(); };
  const local = (event: Event) => { const detail = (event as CustomEvent<{ owner: string; key: string }>).detail; if (detail?.owner === owner && detail.key === key) notify(); };
  const visible = () => { if (document.visibilityState === "visible") notify(); };
  window.addEventListener("storage", storage);
  window.addEventListener(SOCIAL_EVENT, local);
  window.addEventListener("focus", notify);
  window.addEventListener("online", notify);
  document.addEventListener("visibilitychange", visible);
  return () => {
    window.removeEventListener("storage", storage); window.removeEventListener(SOCIAL_EVENT, local);
    window.removeEventListener("focus", notify); window.removeEventListener("online", notify);
    document.removeEventListener("visibilitychange", visible);
  };
}

export class SocialStorageError extends Error {
  constructor(public reason: "unavailable" | "stale" | "busy") { super(reason); }
}

/** Existing device-only mutation API: serialize cooperating tabs, bind owner before waiting, verify the write. */
export async function changeSocial<T>(owner: string, key: string, apply: (raw: string | null) => { raw?: string; value: T }): Promise<T> {
  if (typeof navigator === "undefined" || !navigator.locks?.request) throw new SocialStorageError("unavailable");
  let invalidated = false;
  const unsubscribe = spaceTabChannel.subscribe(message => { if (message.fromSpaceId !== message.toSpaceId) invalidated = true; });
  const allowed = () => { if (invalidated || !current(owner) || deleted(owner)) throw new SocialStorageError("stale"); };
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 5000);
  try {
    allowed();
    return await navigator.locks.request(`ayra:social:${owner}:${key}`, { mode: "exclusive", signal: abort.signal }, () => {
      clearTimeout(timer); allowed();
      const source = readSocialRaw(owner, key);
      if (source.status !== "raw") throw new SocialStorageError("unavailable");
      const next = apply(source.raw);
      if (next.raw !== undefined) {
        allowed();
        if (!AppStorage.guardedSetItem(key, next.raw, owner)) throw new SocialStorageError("stale");
        const saved = readSocialRaw(owner, key);
        if (saved.status !== "raw" || saved.raw !== next.raw) throw new SocialStorageError("unavailable");
        window.dispatchEvent(new CustomEvent(SOCIAL_EVENT, { detail: { owner, key } }));
      }
      return next.value;
    });
  } catch (error) {
    if (abort.signal.aborted) throw new SocialStorageError("busy");
    throw error;
  } finally { clearTimeout(timer); unsubscribe(); }
}
