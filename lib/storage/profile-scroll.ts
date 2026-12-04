import { AppStorage } from "./index";
import { profileScrollKey, readProfileScroll } from "@/lib/profile-scroll";

/** Tab-local view preferences. Never part of profile/Journal persistence or Cloud sync. */
export const profileScrollStorage = {
  read(owner: string, view: string, desktop: boolean): number {
    if (typeof window === "undefined" || AppStorage.getActiveSpaceId() !== owner) return 0;
    try { return readProfileScroll(window.sessionStorage.getItem(profileScrollKey(owner, view, desktop))); }
    catch { return 0; }
  },
  write(owner: string, view: string, desktop: boolean, position: number): void {
    if (typeof window === "undefined" || AppStorage.getActiveSpaceId() !== owner || !Number.isFinite(position) || position < 0) return;
    try { window.sessionStorage.setItem(profileScrollKey(owner, view, desktop), String(position)); }
    catch { /* Storage restrictions must not interrupt native scrolling. */ }
  },
};
