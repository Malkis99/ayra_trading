import { AppStorage } from "./index";

/** Device-local presentation only. Not GameState, Cloud profile data or reward evidence. */
export const PROFILE_DISPLAY_KEY = "ayra_profile_display_v1";
export const PROFILE_DISPLAY_EVENT = "ayra:profile-display";
export const DISPLAY_SECTIONS = ["plan", "trading", "progress"] as const;
export type DisplaySection = typeof DISPLAY_SECTIONS[number];
export type ProfileDisplay = Record<DisplaySection, boolean>;
export const DEFAULT_PROFILE_DISPLAY: ProfileDisplay = { plan: true, trading: true, progress: true };

export function parseProfileDisplay(raw: string | null): ProfileDisplay {
  try {
    const value = raw ? JSON.parse(raw) : null;
    if (value?.version !== 1) return { ...DEFAULT_PROFILE_DISPLAY };
    return Object.fromEntries(DISPLAY_SECTIONS.map(key => [key, typeof value[key] === "boolean" ? value[key] : true])) as ProfileDisplay;
  } catch { return { ...DEFAULT_PROFILE_DISPLAY }; }
}

export const profileDisplayStorage = {
  read(owner: string): string | null {
    return typeof window !== "undefined" && AppStorage.getActiveSpaceId() === owner ? AppStorage.getItem(PROFILE_DISPLAY_KEY) : null;
  },
  write(owner: string, value: ProfileDisplay): boolean {
    if (typeof window === "undefined" || AppStorage.getActiveSpaceId() !== owner) return false;
    const raw = JSON.stringify({ version: 1, ...Object.fromEntries(DISPLAY_SECTIONS.map(key => [key, value[key] === true])) });
    if (!AppStorage.guardedSetItem(PROFILE_DISPLAY_KEY, raw, owner) || this.read(owner) !== raw) return false;
    window.dispatchEvent(new Event(PROFILE_DISPLAY_EVENT));
    return true;
  },
};
