import { AppStorage } from "./index";

/** A browser-tab view preference, alongside scoped scroll positions; no product data. */
export const profileStatisticsStorage = {
  read(owner: string): boolean {
    if (typeof window === "undefined" || AppStorage.getActiveSpaceId() !== owner) return false;
    try { return window.sessionStorage.getItem(`ayra.profile.statistics.v1:${owner}`) === "1"; } catch { return false; }
  },
  write(owner: string, open: boolean): void {
    if (typeof window === "undefined" || AppStorage.getActiveSpaceId() !== owner) return;
    try { window.sessionStorage.setItem(`ayra.profile.statistics.v1:${owner}`, open ? "1" : "0"); } catch { /* Native disclosure stays usable without persistence. */ }
  },
};
