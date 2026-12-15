import { AppStorage } from "@/lib/storage";

const GAME_KEY = "ayra_demo_v1";

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** An IANA zone id the runtime knows, exactly as stored (no trimming, no coercion). */
function knownZone(zone: unknown): zone is string {
  if (typeof zone !== "string" || !zone || zone.trim() !== zone) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/**
 * The account's time zone as saved right now in the active space: the game profile every tab writes through
 * updateTimezone (a cloud zone is applied there too). Read at the moment of use instead of from a rendered closure.
 *
 * The stored value is checked as saved, before any normalization (migrateState would turn damage into a zone):
 * - a known IANA zone is returned as saved;
 * - a compatible old profile without the field takes migrateState's fallback: the legacy top-level zone, else the
 *   device zone, else «UTC»;
 * - anything else is null: no saved game, unreadable JSON, a damaged profile, or a zone that is set but is not a known
 *   zone id (a number, boolean, array, object, null, an empty or unknown string). The caller refuses the operation.
 */
export function savedProfileTimezone(): string | null {
  let game: unknown;
  try {
    const raw = AppStorage.getItem(GAME_KEY);
    if (!raw) return null;
    game = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(game)) return null;
  if ("profile" in game && !isRecord(game.profile)) return null;
  const profile = isRecord(game.profile) ? game.profile : {};
  if ("timezone" in profile) return knownZone(profile.timezone) ? profile.timezone : null;
  if ("timezone" in game) return knownZone(game.timezone) ? game.timezone : null;
  const device = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "";
  return device || "UTC";
}
