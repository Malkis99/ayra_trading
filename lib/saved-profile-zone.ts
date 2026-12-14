import { AppStorage } from "@/lib/storage";
import { migrateState } from "@/lib/game";

const GAME_KEY = "ayra_demo_v1";

/**
 * The account's time zone as saved right now in the active space: the game profile every tab writes through
 * updateTimezone (a cloud zone is applied there too). Read at the moment of use instead of from a rendered closure, with
 * the dashboard's reading: the migrated profile's zone, else «UTC». Null when there is no saved profile or it cannot be
 * read: the caller treats that as an unknown context.
 */
export function savedProfileTimezone(): string | null {
  try {
    const raw = AppStorage.getItem(GAME_KEY);
    if (!raw) return null;
    const zone = migrateState(JSON.parse(raw)).profile?.timezone;
    return typeof zone === "string" && zone ? zone : "UTC";
  } catch {
    return null;
  }
}
