/**
 * Places of the site the companion walks to and points at. `find` lists the marks from the exact one to the general one:
 * an empty journal has no table yet, then its tab is shown. Texts are in window-messages.ts.
 */
export const PLACES = {
  add: { path: "/", find: ['[data-guide="add"]'] },
  homeQuests: { path: "/", find: ['[data-guide="home-quests"]'] },
  homePlan: { path: "/", find: ['[data-guide="home-plan"]'] },
  search: { path: "/", find: ['[data-guide="search"]'] },
  dashboard: { path: "/journal", find: ['[data-testid="dashboard-main"]', "#journal-tab-dashboard"] },
  plan: { path: "/journal?tab=plan", find: ['[data-testid="trading-plan"]', "#journal-tab-plan"] },
  trades: { path: "/journal?tab=trades", find: ['[data-testid="trades-table"]', "#journal-tab-trades"] },
  strategies: { path: "/journal?tab=strategies", find: ["#journal-tab-strategies"] },
  reports: { path: "/journal?tab=reports", find: ["#journal-tab-reports"] },
  accounts: { path: "/journal?tab=accounts", find: ['[data-testid="account-card"]', "#journal-tab-accounts"] },
  import: { path: "/journal", find: ['[data-testid="journal-import"]'] },
  sessions: { path: "/market", find: ['[data-testid="market-sessions"]', "#market-tab-overview"] },
  important: { path: "/market", find: ['[data-testid="today-important"]', "#market-tab-overview"] },
  news: { path: "/market?tab=calendar", find: ["#market-tab-calendar"] },
  quests: { path: "/quests", find: ['[data-testid="hub-panel"]'] },
  lessons: { path: "/academy", find: ["#academy-tab-knowledge"] },
  practice: { path: "/academy", find: ["#academy-tab-practice"] },
  person: { path: "/profile", find: ['[data-testid="profile-stage"]', '[data-testid="profile-tabs"]'] },
  wardrobe: { path: "/profile?tab=wardrobe", find: ['[data-testid="companion-section"]', "#profile-tab-wardrobe"] },
  community: { path: "/community", find: ['[id^="community-tab-"]'] },
} as const satisfies Record<string, { path: string; find: string[] }>;
export type PlaceId = keyof typeof PLACES;
export const PLACE_IDS = Object.keys(PLACES) as PlaceId[];

export const pathOf = (id: PlaceId) => PLACES[id].path.split("?")[0];
/** The part of the site a page belongs to («/journal»); null: nothing to show there. */
export const partOf = (pathname: string): string | null => {
  const part = pathname === "/" ? "/" : `/${pathname.split("/")[1]}`;
  return PLACE_IDS.some((id) => pathOf(id) === part) ? part : null;
};
export const tourOf = (part: string | null): PlaceId[] => PLACE_IDS.filter((id) => pathOf(id) === part);

/** The mark that is really on the page; `exact`: only the place itself, not the tab that leads to it. */
export function findPlace(id: PlaceId, exact = false): HTMLElement | null {
  for (const mark of PLACES[id].find.slice(0, exact ? 1 : undefined))
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(mark))) {
      const r = el.getBoundingClientRect();
      if (r.width > 4 && r.height > 4) return el;
    }
  return null;
}
/** No link is needed: the right page and tab are open. */
export const isHere = (id: PlaceId): boolean => {
  const { path } = PLACES[id], { pathname, search } = window.location;
  return path === pathname + search || (path === pathname && !!findPlace(id, true));
};
