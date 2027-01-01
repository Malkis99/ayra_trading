"use client";

import { MARKET_WARM_UP_DELAY_MS, useIdleWarmUp, useLazyComponentWithRetry } from "@/components/lazy-load";

// The Chart, the Economy and the Watchlist are not part of the Market's first load (PERF-06): they are most of /market's
// own JavaScript, and the page opens on the Overview. (The Calendar and News stay in it: 6 kB, and a link straight to
// the Calendar was measurably slower on a phone without them.) Their code is fetched
// - at once, in parallel with the page, when the address opens one of them (?tab=chart, a reload of that section);
// - once the page has settled and is idle (useTabWarmUp), so they open without the network too (a page loaded, then the connection lost);
// - on the first click otherwise, and again when the network is back if that fetch failed.
// A section's own state, data and timers start when it is shown, exactly as before.
type Tabs = {
  chart: typeof import("@/components/market/MarketChart").MarketChart;
  economy: typeof import("@/components/market/MarketEconomy").MarketEconomy;
  watchlist: typeof import("@/components/market/MarketWatchlist").MarketWatchlist;
};
export type LazyMarketTab = keyof Tabs;

const TAB_LOADERS: { [K in LazyMarketTab]: () => Promise<Tabs[K]> } = {
  chart: () => import("@/components/market/MarketChart").then((m) => m.MarketChart),
  economy: () => import("@/components/market/MarketEconomy").then((m) => m.MarketEconomy),
  watchlist: () => import("@/components/market/MarketWatchlist").then((m) => m.MarketWatchlist),
};
const isLazyTab = (v: string | null): v is LazyMarketTab => !!v && Object.prototype.hasOwnProperty.call(TAB_LOADERS, v);

// The section in the address starts loading with the page's own code, not after it has rendered.
if (typeof window !== "undefined") {
  const fromUrl = new URLSearchParams(window.location.search).get("tab");
  if (isLazyTab(fromUrl)) TAB_LOADERS[fromUrl]().catch(() => undefined);
}

/** The section's component once it is shown and its code is here (null while it is fetched; a failed fetch is tried again when the network is back). */
export function useLazyTab<K extends LazyMarketTab>(name: K, shown: boolean): { component: Tabs[K] | null; error: boolean; retry: () => void } {
  return useLazyComponentWithRetry(TAB_LOADERS[name] as () => Promise<Tabs[K]>, shown);
}

const warmTabs = () => {
  void Promise.all(Object.values(TAB_LOADERS).map((load) => load())).then(
    () => { document.documentElement.dataset.marketTabsWarm = "1"; },
    () => undefined
  );
};

/** Fetches every section's code once the page has settled and is idle. <html data-market-tabs-warm="1"> once all are here. */
export function useTabWarmUp() {
  useIdleWarmUp(warmTabs, MARKET_WARM_UP_DELAY_MS);
}
