"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Info } from "lucide-react";
import { useApp } from "@/lib/context";
import { Tabs } from "@/components/ui";
import { SessionsClock } from "@/components/market/SessionsClock";
import { MarketOverview } from "@/components/market/MarketOverview";
import { MarketCalendar, MarketNews } from "@/components/market/MarketCalendarNews";
import { TodayImportant } from "@/components/market/TodayImportant";
import { useLazyTab, useTabWarmUp } from "@/components/market/lazy-tabs";
import { INSTRUMENTS, type InstrumentId } from "@/lib/market/instruments";
import { useMarketCloudSync } from "@/lib/market/cloud-sync-engine";
import { useWatchlistPriorities } from "@/lib/market/use-watchlist-priorities";

/** Market sections; Backtests live in Academy (owner's navigation cleanup 2026-11-20). Scanner comes later. */
const MARKET_TABS = ["overview", "chart", "calendar", "news", "economy", "watchlist"] as const;
type MarketTab = (typeof MARKET_TABS)[number];
const isMarketTab = (v: string | null): v is MarketTab => !!v && (MARKET_TABS as readonly string[]).includes(v);

/**
 * A link to another section while the Market is open (a notification's «Open» → ?tab=calendar) changes only the address:
 * the page stays mounted. Its own Suspense boundary keeps the rest of the page rendered on the server as before.
 */
function TabFromAddress({ onTab }: { onTab: (tab: MarketTab) => void }) {
  const fromUrl = useSearchParams().get("tab");
  useEffect(() => { if (isMarketTab(fromUrl)) onTab(fromUrl); }, [fromUrl, onTab]);
  return null;
}

/** Shown when a lazy tab's code failed to load: explain and offer a manual retry. */
function TabLoadError({ message, onRetry, retryLabel, testId }: {
  message: string;
  onRetry: () => void;
  retryLabel: string;
  testId: string;
}) {
  return (
    <div
      role="alert"
      aria-live="assertive"
      data-testid={testId}
      className="mt-4 rounded-md border border-danger/40 bg-danger/10 p-4 text-sm text-danger"
    >
      <p>{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-2 rounded-md border border-danger/40 bg-danger/10 px-3 py-1 text-xs font-semibold text-danger hover:bg-danger/20"
      >
        {retryLabel}
      </button>
    </div>
  );
}

export default function MarketPage() {
  const { dict } = useApp();
  const t = dict.market;
  const [tab, setTabState] = useState<MarketTab>("overview");
  // the Watchlist, notes and the chart view in the account (0008), while the Market is open
  useMarketCloudSync();
  // Start only after visiting Watchlist; keep its outbox alive when opening an instrument's Chart.
  const [prioritiesStarted, setPrioritiesStarted] = useState(false);
  useEffect(() => { if (tab === "watchlist") setPrioritiesStarted(true); }, [tab]);
  const priorities = useWatchlistPriorities(prioritiesStarted);
  // the Chart, the Economy and the Watchlist come with their own code, fetched when shown or once the page is idle
  useTabWarmUp();
  const { component: MarketChart, error: chartError, retry: retryChart } = useLazyTab("chart", tab === "chart");
  const { component: MarketEconomy, error: economyError, retry: retryEconomy } = useLazyTab("economy", tab === "economy");
  const { component: MarketWatchlist, error: watchlistError, retry: retryWatchlist } = useLazyTab("watchlist", tab === "watchlist");
  // while a section's code is on its way: its place is kept, nothing else changes
  const loading = <section className="min-h-[480px]" aria-busy="true" data-testid="market-tab-loading" />;

  // The section is kept in the address (?tab=…): a link or a reload opens the same one.
  // A click on a symbol in a TradingView widget comes back as ?tvwidgetsymbol=… and opens the Chart.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("tab");
    if (isMarketTab(fromUrl)) setTabState(fromUrl);
    else if (params.has("tvwidgetsymbol")) setTabState("chart");
  }, []);
  const setTab = (next: MarketTab, symbol?: string) => {
    setTabState(next);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    // the instrument belongs to the Chart only
    url.searchParams.delete("tvwidgetsymbol");
    if (symbol) url.searchParams.set("symbol", symbol);
    else url.searchParams.delete("symbol");
    window.history.replaceState(window.history.state, "", url.toString());
  };
  /** «Chart» buttons in the Overview and the Watchlist: the Chart of that instrument, in this browser tab. */
  const openChart = (id: InstrumentId) => {
    setTab("chart", INSTRUMENTS[id].symbol);
    window.scrollTo({ top: 0 });
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-serif text-2xl font-bold text-tx">{t.title}</h1>
      </div>

      <p className="flex items-start gap-2 rounded-md border border-line bg-s1 px-3 py-2 text-xs text-mu" data-testid="market-disclaimer">
        <Info size={14} className="mt-0.5 shrink-0 text-vi" aria-hidden="true" />
        <span>{t.disclaimer}</span>
      </p>

      <Suspense fallback={null}><TabFromAddress onTab={setTabState} /></Suspense>
      <Tabs<MarketTab> items={MARKET_TABS.map((id) => ({ id, label: t.tabs[id] }))} value={tab} onChange={(next) => setTab(next)} label={t.tabsLabel} idPrefix="market" />

      <div role="tabpanel" id={`market-panel-${tab}`} aria-labelledby={`market-tab-${tab}`} className="space-y-4" data-testid={`market-panel-${tab}`}>
        {tab === "overview" ? (
          <>
            <TodayImportant />
            <SessionsClock />
            <MarketOverview onOpenChart={openChart} />
          </>
        ) : tab === "chart" ? (
          chartError ? (
            <TabLoadError
              message={t.tabLoadError}
              onRetry={retryChart}
              retryLabel={t.retryButton}
              testId="market-tab-load-error"
            />
          ) : MarketChart ? (
            <MarketChart />
          ) : (
            loading
          )
        ) : tab === "calendar" ? (
          <MarketCalendar />
        ) : tab === "news" ? (
          <MarketNews />
        ) : tab === "economy" ? (
          economyError ? (
            <TabLoadError
              message={t.tabLoadError}
              onRetry={retryEconomy}
              retryLabel={t.retryButton}
              testId="market-tab-load-error"
            />
          ) : MarketEconomy ? (
            <MarketEconomy />
          ) : (
            loading
          )
        ) : tab === "watchlist" ? (
          watchlistError ? (
            <TabLoadError
              message={t.tabLoadError}
              onRetry={retryWatchlist}
              retryLabel={t.retryButton}
              testId="market-tab-load-error"
            />
          ) : MarketWatchlist ? (
            <MarketWatchlist onOpenChart={openChart} priorities={priorities} />
          ) : (
            loading
          )
        ) : null}
      </div>
    </div>
  );
}
