import { AppStorage } from "./index";
import { normalizeCompanion, normalizeState, type CompanionSettings, type CompanionState } from "@/lib/companion/model";

/** Companion settings and state of one account space on this device. Not game state, cloud data or reward evidence. */
export const COMPANION_KEY = "ayra_companion_v1";
export const COMPANION_STATE_KEY = "ayra_companion_state_v1";
export const COMPANION_EVENT = "ayra:companion";

function parse(raw: string | null): unknown {
  try {
    const v = raw ? JSON.parse(raw) : null;
    return v?.version === 1 ? v : null;
  } catch {
    return null;
  }
}
export const parseCompanion = (raw: string | null) => normalizeCompanion(parse(raw));
export const parseCompanionState = (raw: string | null) => normalizeState(parse(raw));

const read = (owner: string, key: string) => (typeof window !== "undefined" && AppStorage.getActiveSpaceId() === owner ? AppStorage.getItem(key) : null);
function write(owner: string, key: string, value: object): boolean {
  if (typeof window === "undefined" || AppStorage.getActiveSpaceId() !== owner) return false;
  const raw = JSON.stringify({ version: 1, ...value });
  if (!AppStorage.guardedSetItem(key, raw, owner) || read(owner, key) !== raw) return false;
  window.dispatchEvent(new Event(COMPANION_EVENT));
  return true;
}

export const companionStorage = {
  readSettings: (owner: string) => read(owner, COMPANION_KEY),
  readState: (owner: string) => read(owner, COMPANION_STATE_KEY),
  /** The change is applied to what is stored now, so two open tabs do not overwrite each other's other fields. */
  updateSettings: (owner: string, patch: Partial<CompanionSettings>) => write(owner, COMPANION_KEY, normalizeCompanion({ ...parseCompanion(read(owner, COMPANION_KEY)), ...patch })),
  updateState: (owner: string, change: (state: CompanionState) => CompanionState) => write(owner, COMPANION_STATE_KEY, normalizeState(change(parseCompanionState(read(owner, COMPANION_STATE_KEY))))),
};
