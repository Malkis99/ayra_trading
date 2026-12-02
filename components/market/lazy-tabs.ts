"use client";

import { useEffect, useState } from "react";

// The Chart, the Economy and the Watchlist are not part of the Market's first load (PERF-06): they are most of /market's
// own JavaScript, and the page opens on the Overview. (The Calendar and News stay in it: 6 kB, and a link straight to
// the Calendar was measurably slower on a phone without them.) Their code is fetched
// - at once, in parallel with the page, when the address opens one of them (?tab=chart, a reload of that section);
// - once the page is idle (TAB_WARM_UP), so they open without the network too (a page loaded, then the connection lost);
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

/**
 * The warm-up waits this long after the page has mounted before it asks for an idle moment: the page now hydrates
 * sooner, and the first idle moment came before the section in the address had rendered — fetching and running the
 * other sections' code then delayed it (a link straight to the Calendar, measured on a phone, Fast 4G).
 */
const TAB_WARM_UP_DELAY_MS = 2000;
/** …and then at the latest this long, even if the browser is never idle. */
const TAB_WARM_UP_TIMEOUT_MS = 4000;

// The section in the address starts loading with the page's own code, not after it has rendered.
if (typeof window !== "undefined") {
  const fromUrl = new URLSearchParams(window.location.search).get("tab");
  if (isLazyTab(fromUrl)) TAB_LOADERS[fromUrl]().catch(() => undefined);
}

/**
 * The section's component once it is shown and its code is here (null while it is fetched). A failed fetch (offline
 * before the warm-up) is tried again when the network is back; a failure is never kept.
 */
export function useLazyTab<K extends LazyMarketTab>(name: K, shown: boolean): Tabs[K] | null {
  const [component, setComponent] = useState<Tabs[K] | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!shown || component) return;
    // listening from before the fetch: the network can come back while a fetch begun offline is still failing
    let live = true, failed = false, backOnline = false;
    const retry = () => setAttempt((n) => n + 1);
    const online = () => { if (failed) retry(); else backOnline = true; };
    window.addEventListener("online", online);
    TAB_LOADERS[name]().then(
      (c) => { if (live) setComponent(() => c); },
      () => {
        if (!live) return;
        // tried again only for a return of the network, never in a loop (a chunk missing after a deploy stays failed)
        if (backOnline) retry();
        else failed = true;
      }
    );
    return () => {
      live = false;
      window.removeEventListener("online", online);
    };
  }, [name, shown, component, attempt]);
  return component;
}

/** Fetches every section's code once the page has settled and is idle. <html data-market-tabs-warm="1"> once all are here. */
export function useTabWarmUp() {
  useEffect(() => {
    const warm = () => {
      void Promise.all(Object.values(TAB_LOADERS).map((load) => load())).then(
        () => { document.documentElement.dataset.marketTabsWarm = "1"; },
        () => undefined
      );
    };
    let idle: number | null = null;
    const delay = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(warm, { timeout: TAB_WARM_UP_TIMEOUT_MS });
      else warm(); // Safari has no requestIdleCallback
    }, TAB_WARM_UP_DELAY_MS);
    return () => {
      window.clearTimeout(delay);
      if (idle !== null) window.cancelIdleCallback(idle);
    };
  }, []);
}
