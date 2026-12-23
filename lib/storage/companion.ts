import { AppStorage } from "./index";
import { normalizeCompanion, normalizeState, type CompanionSettings, type CompanionState } from "@/lib/companion/model";
import { normalizeDesk, type CompanionDesk } from "@/lib/companion/desk";

/** Companion settings and state of one account space on this device. Not game state, cloud data or reward evidence. */
export const COMPANION_KEY = "ayra_companion_v1";
export const COMPANION_STATE_KEY = "ayra_companion_state_v1";
export const COMPANION_DESK_KEY = "ayra_companion_desk_v1";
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
export const parseCompanionDesk = (raw: string | null) => normalizeDesk(parse(raw));

const read = (owner: string, key: string) => (typeof window !== "undefined" && AppStorage.getActiveSpaceId() === owner ? AppStorage.getItem(key) : null);
/** True only when the owner's space is active and the value is really there: a full memory does not throw or report itself. */
const writeVerified = (owner: string, key: string, raw: string) => AppStorage.guardedSetItem(key, raw, owner) && read(owner, key) === raw;
function write(owner: string, key: string, value: object): boolean {
  if (typeof window === "undefined" || AppStorage.getActiveSpaceId() !== owner) return false;
  if (!writeVerified(owner, key, JSON.stringify({ version: 1, ...value }))) return false;
  window.dispatchEvent(new Event(COMPANION_EVENT));
  return true;
}

/** The trade form's own draft (components/AddTradeModal.tsx), filled once from «Before the trade». */
export const TRADE_DRAFT_KEY = "ayra_trade_draft";
/** «kept»: the person already has a draft and it stays as it is. */
export function saveTradeDraft(owner: string, draft: object): "saved" | "kept" | "failed" {
  if (typeof window === "undefined" || AppStorage.getActiveSpaceId() !== owner) return "failed";
  if (read(owner, TRADE_DRAFT_KEY)) return "kept";
  return writeVerified(owner, TRADE_DRAFT_KEY, JSON.stringify(draft)) ? "saved" : "failed";
}

export const companionStorage = {
  readSettings: (owner: string) => read(owner, COMPANION_KEY),
  readState: (owner: string) => read(owner, COMPANION_STATE_KEY),
  readDesk: (owner: string) => read(owner, COMPANION_DESK_KEY),
  updateDesk: (owner: string, change: (desk: CompanionDesk) => CompanionDesk) => write(owner, COMPANION_DESK_KEY, normalizeDesk(change(parseCompanionDesk(read(owner, COMPANION_DESK_KEY))))),
  /** The change is applied to what is stored now, so two open tabs do not overwrite each other's other fields. */
  updateSettings: (owner: string, patch: Partial<CompanionSettings>) => write(owner, COMPANION_KEY, normalizeCompanion({ ...parseCompanion(read(owner, COMPANION_KEY)), ...patch })),
  updateState: (owner: string, change: (state: CompanionState) => CompanionState) => write(owner, COMPANION_STATE_KEY, normalizeState(change(parseCompanionState(read(owner, COMPANION_STATE_KEY))))),
};
