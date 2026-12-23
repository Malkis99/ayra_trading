/** Opens the companion's panel from any place (the figure on the pages, the profile stage, the wardrobe). */
export type CompanionTab = "now" | "gate" | "reminders" | "look" | "settings";
export const COMPANION_OPEN_EVENT = "ayra:companion-open";
/** Asked for before the panel's code has arrived: it opens as soon as it is here. */
let waiting: CompanionTab | null = null;

export function openCompanion(tab: CompanionTab = "now"): void {
  waiting = tab;
  window.dispatchEvent(new Event(COMPANION_OPEN_EVENT));
}
/** Calls back with every asked tab, also one asked before the subscription. */
export function onCompanionOpen(open: (tab: CompanionTab) => void): () => void {
  const take = () => {
    if (!waiting) return;
    const tab = waiting;
    waiting = null;
    open(tab);
  };
  take();
  window.addEventListener(COMPANION_OPEN_EVENT, take);
  return () => window.removeEventListener(COMPANION_OPEN_EVENT, take);
}
