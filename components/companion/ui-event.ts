import type { PlaceId } from "@/lib/companion/places";
import type { Page } from "@/lib/companion/model";

/** Opens the companion's window from any place (the figure on the pages, the profile stage, the wardrobe). */
export const TOOL_TABS = ["gate", "risk", "calc", "alarm", "focus", "reminders", "reserve", "breath"] as const;
export type ToolTab = (typeof TOOL_TABS)[number];
export const SETTING_TABS = ["look", "settings", "window", "data"] as const;
export type SettingTab = (typeof SETTING_TABS)[number];
/** «day»: the trading day, a page behind «Today». «week»: the week and patterns, a page behind the diary. «brief» and «mine»: behind «Today» too. */
export type CompanionTab = Page | "day" | "week" | "brief" | "mine" | ToolTab | SettingTab;
/** Pages without a tab of their own, and the tab they belong to. */
export const BEHIND: Partial<Record<CompanionTab, Page>> = { day: "now", brief: "now", mine: "now", week: "diary" };
export const isTool = (tab: CompanionTab): tab is ToolTab => (TOOL_TABS as readonly string[]).includes(tab);
export const isSetting = (tab: CompanionTab): tab is SettingTab => (SETTING_TABS as readonly string[]).includes(tab);

/** Opens and closes the window, by the place of the key, so it is the same in every keyboard layout. */
export const OPEN_KEYS = "Alt + A";
export const isOpenKeys = (e: KeyboardEvent) => e.altKey && e.code === "KeyA" && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.repeat;

/** What is asked: a page of the window, or a place of the site to point at. */
export type CompanionAsk = { tab: CompanionTab } | { places: PlaceId[] };
export const COMPANION_OPEN_EVENT = "ayra:companion-open";
/** Asked for before the code has arrived: it is answered as soon as it is here. */
let waiting: CompanionAsk | null = null;
const ask = (what: CompanionAsk) => {
  waiting = what;
  window.dispatchEvent(new Event(COMPANION_OPEN_EVENT));
};
export const openCompanion = (tab: CompanionTab = "now") => ask({ tab });
/** The companion walks to these places of the site one by one and points at them. */
export const showPlaces = (places: PlaceId[]) => ask({ places });
/** Calls back with everything asked, also what was asked before the subscription. */
export function onCompanionAsk(answer: (what: CompanionAsk) => void): () => void {
  const take = () => {
    if (!waiting) return;
    const what = waiting;
    waiting = null;
    answer(what);
  };
  take();
  window.addEventListener(COMPANION_OPEN_EVENT, take);
  return () => window.removeEventListener(COMPANION_OPEN_EVENT, take);
}
