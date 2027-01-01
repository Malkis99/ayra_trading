import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { useIdleWarmUp, useLazyComponent, useLazyComponentWithRetry } from "./lazy-load";
import MarketPage from "@/app/market/page";

type LazyTabName = "chart" | "economy" | "watchlist";
type LazyState = { component: React.ComponentType<Record<string, unknown>> | null; error: boolean; retry: () => void };

const lazyPage = vi.hoisted(() => ({
  states: {} as Partial<Record<"chart" | "economy" | "watchlist", LazyState>>,
  calls: [] as { name: string; shown: boolean }[],
  priorities: [] as boolean[],
  prioritiesValue: { gives: "priorities" },
  warmUps: 0,
  dict: {
    market: {
      title: "Market title",
      disclaimer: "Market disclaimer",
      tabsLabel: "Market sections",
      tabs: { overview: "Overview", chart: "Chart", calendar: "Calendar", news: "News", economy: "Economy", watchlist: "Watchlist" },
      tabLoadError: "Section did not load",
      retryButton: "Retry section",
    },
  },
}));

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/context", () => ({ useApp: () => ({ dict: lazyPage.dict }) }));
vi.mock("@/components/ui", () => ({ Tabs: () => null }));
vi.mock("@/components/market/SessionsClock", () => ({ SessionsClock: () => null }));
vi.mock("@/components/market/MarketOverview", () => ({ MarketOverview: () => null }));
vi.mock("@/components/market/MarketCalendarNews", () => ({ MarketCalendar: () => null, MarketNews: () => null }));
vi.mock("@/components/market/TodayImportant", () => ({ TodayImportant: () => null }));
vi.mock("@/components/market/lazy-tabs", () => ({
  useLazyTab: (name: string, shown: boolean) => {
    lazyPage.calls.push({ name, shown });
    return lazyPage.states[name as LazyTabName] ?? { component: null, error: false, retry: () => undefined };
  },
  useTabWarmUp: () => { lazyPage.warmUps += 1; },
}));
const economyLoads = vi.hoisted(() => ({ count: 0 }));
vi.mock("@/components/market/MarketEconomy", () => {
  economyLoads.count += 1;
  return { MarketEconomy: () => null };
});
const chartLoads = vi.hoisted(() => ({ count: 0 }));
vi.mock("@/components/market/MarketChart", () => {
  chartLoads.count += 1;
  throw new Error("chunk failed");
});
vi.mock("@/lib/market/instruments", () => ({ INSTRUMENTS: new Proxy({}, { get: () => ({ symbol: "SYM" }) }) }));
vi.mock("@/lib/market/cloud-sync-engine", () => ({ useMarketCloudSync: () => undefined }));
vi.mock("@/lib/market/use-watchlist-priorities", () => ({
  useWatchlistPriorities: (started: boolean) => {
    lazyPage.priorities.push(started);
    return lazyPage.prioritiesValue;
  },
}));

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); });

/** A loader whose every call is settled by the test, in order. */
function controlled() {
  const calls: { resolve: (v: string) => void; reject: () => void }[] = [];
  const load = vi.fn(() => new Promise<string>((resolve, reject) => { calls.push({ resolve, reject: () => reject(new Error("ChunkLoadError")) }); }));
  return { load, calls };
}
const online = () => act(() => { window.dispatchEvent(new Event("online")); });

describe("useLazyComponent", () => {
  it("is fetched only when wanted, and kept", async () => {
    const { load, calls } = controlled();
    const { result, rerender } = renderHook(({ wanted }) => useLazyComponent(load, wanted), { initialProps: { wanted: false } });
    expect(load).not.toHaveBeenCalled();
    rerender({ wanted: true });
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => calls[0].resolve("Section"));
    expect(result.current).toBe("Section");
    rerender({ wanted: false });
    expect(result.current).toBe("Section");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("a fetch failed offline waits for the network to come back, then is tried again", async () => {
    const { load, calls } = controlled();
    const { result } = renderHook(() => useLazyComponent(load, true));
    await act(async () => calls[0].reject());
    expect(load).toHaveBeenCalledTimes(1); // no loop while offline
    online();
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    await act(async () => calls[1].resolve("Section"));
    expect(result.current).toBe("Section");
  });

  it("the network coming back while the fetch begun offline is still failing is not missed", async () => {
    const { load, calls } = controlled();
    const { result } = renderHook(() => useLazyComponent(load, true));
    online(); // before the failure
    await act(async () => calls[0].reject());
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    await act(async () => calls[1].resolve("Section"));
    expect(result.current).toBe("Section");
  });

  it("a try that joins files still failing from offline is followed by another (CI run 46858003913)", async () => {
    const { load, calls } = controlled();
    const { result } = renderHook(() => useLazyComponent(load, true));
    online();
    await act(async () => calls[0].reject()); // the first file begun offline
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    await act(async () => calls[1].reject()); // the second one, joined by that try
    await waitFor(() => expect(load).toHaveBeenCalledTimes(3));
    await act(async () => calls[2].resolve("Section"));
    expect(result.current).toBe("Section");
  });

  it("never loops: a file that stays missing costs a bounded number of tries per return of the network", async () => {
    const { load, calls } = controlled();
    renderHook(() => useLazyComponent(load, true));
    await act(async () => calls[0].reject());
    online();
    for (let i = 1; i <= 5; i++) {
      await waitFor(() => expect(calls.length).toBeGreaterThan(i));
      await act(async () => calls[i].reject());
    }
    await act(async () => undefined);
    expect(load).toHaveBeenCalledTimes(6); // the first fetch and 5 tries
    online(); // another return of the network gives another few
    await waitFor(() => expect(load).toHaveBeenCalledTimes(7));
  });

  it("stops caring once no longer mounted", async () => {
    const { load, calls } = controlled();
    const { unmount } = renderHook(() => useLazyComponent(load, true));
    unmount();
    await act(async () => calls[0].reject());
    online();
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe("useLazyComponentWithRetry", () => {
  /** A loader whose every call is settled by the test, in order. */
  function controlled() {
    const calls: { resolve: (v: string) => void; reject: () => void }[] = [];
    const load = vi.fn(() => new Promise<string>((resolve, reject) => { calls.push({ resolve, reject: () => reject(new Error("ChunkLoadError")) }); }));
    return { load, calls };
  }
  const online = () => act(() => { window.dispatchEvent(new Event("online")); });

  it("loads and clears error when component settles", async () => {
    const { load, calls } = controlled();
    const { result, rerender } = renderHook(({ wanted }) => useLazyComponentWithRetry(load, wanted), { initialProps: { wanted: false } });
    expect(load).not.toHaveBeenCalled();
    rerender({ wanted: true });
    await act(async () => calls[0].resolve("Section"));
    expect(result.current.component).toBe("Section");
    expect(result.current.error).toBe(false);
    rerender({ wanted: false });
    expect(result.current.component).toBe("Section");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("sets error after initial load failure, retry function resets it", async () => {
    const { load, calls } = controlled();
    const { result } = renderHook(() => useLazyComponentWithRetry(load, true));
    await act(async () => calls[0].reject()); // first attempt fails, tries.current=0 -> error = true
    expect(result.current.component).toBeNull();
    expect(result.current.error).toBe(true);
    await act(async () => { result.current.retry(); });
    expect(result.current.component).toBeNull(); // still null until new load resolves
    expect(result.current.error).toBe(false); // retry cleared error
    expect(load).toHaveBeenCalledTimes(2); // retry triggered second load attempt
    await act(async () => calls[1].resolve("Section"));
    expect(result.current.component).toBe("Section");
    expect(result.current.error).toBe(false);
    // no duplicate load after the component arrived
    await act(async () => undefined);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("automatically retries on network coming back when error is set", async () => {
    const { load, calls } = controlled();
    const { result, rerender } = renderHook(() => useLazyComponentWithRetry(load, true));
    await act(async () => calls[0].reject());
    expect(result.current.error).toBe(true);
    online();
    await act(async () => calls[1].resolve("Section"));
    expect(result.current.component).toBe("Section");
    expect(result.current.error).toBe(false);
  });

  it("error remains true after tries exhausted, retry clears it", async () => {
    const { load, calls } = controlled();
    const { result } = renderHook(() => useLazyComponentWithRetry(load, true));
    // First attempt fails; since tries.current=0, error true.
    await act(async () => calls[0].reject());
    expect(result.current.error).toBe(true);
    // Second retry (our retry function) clears error without network event
    await act(async () => { result.current.retry(); });
    expect(result.current.error).toBe(false);
    // Now successful load
    await act(async () => calls[1].resolve("Section"));
    expect(result.current.component).toBe("Section");
    expect(result.current.error).toBe(false);
  });

  it("a manual retry gives a bounded number of automatic tries before the error returns", async () => {
    const { load, calls } = controlled();
    const { result } = renderHook(() => useLazyComponentWithRetry(load, true));
    await act(async () => calls[0].reject()); // tries.current=0: the first failure shows the error at once
    expect(result.current.error).toBe(true);
    await act(async () => { result.current.retry(); });
    expect(result.current.error).toBe(false);
    // The retry grants TRIES_PER_RETURN (=5) more tries after itself: the retry's own attempt and 5 auto-tries; the
    // sixth failure sets the error. No loop: the number of tries is exact.
    for (let i = 1; i <= 6; i++) {
      await waitFor(() => expect(calls.length).toBeGreaterThan(i));
      await act(async () => calls[i].reject());
    }
    await act(async () => undefined);
    expect(load).toHaveBeenCalledTimes(7); // the first fetch, the manual retry and 5 auto-tries
    expect(result.current.error).toBe(true);
    online(); // another return of the network gives another few
    await waitFor(() => expect(load).toHaveBeenCalledTimes(8));
  });

  it("stops listening to the network once no longer mounted", async () => {
    const remove = vi.spyOn(window, "removeEventListener");
    const { load, calls } = controlled();
    const { unmount } = renderHook(() => useLazyComponentWithRetry(load, true));
    unmount();
    expect(remove.mock.calls.some(([type]) => type === "online")).toBe(true);
    remove.mockRestore();
    await act(async () => calls[0].reject());
    online();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("error remains true after tries exhausted, retry clears it", async () => {
    const { load, calls } = controlled();
    const { result } = renderHook(() => useLazyComponentWithRetry(load, true));
    // First attempt fails; since tries.current=0, error true.
    await act(async () => calls[0].reject());
    expect(result.current.error).toBe(true);
    // Second retry (our retry function) clears error without network event
    await act(async () => { result.current.retry(); });
    expect(result.current.error).toBe(false);
    // Now successful load
    await act(async () => calls[1].resolve("Section"));
    expect(result.current.component).toBe("Section");
    expect(result.current.error).toBe(false);
  });
});

describe("useIdleWarmUp", () => {
  it("asks for an idle moment at once, or only after the delay", () => {
    vi.useFakeTimers();
    const ric = vi.fn((cb: IdleRequestCallback) => { cb({ didTimeout: false, timeRemaining: () => 50 }); return 1; });
    vi.stubGlobal("requestIdleCallback", ric);
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    const now = vi.fn(), later = vi.fn();
    renderHook(() => useIdleWarmUp(now, 0));
    renderHook(() => useIdleWarmUp(later, 2000));
    expect(now).toHaveBeenCalledTimes(1);
    expect(later).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(2000); });
    expect(later).toHaveBeenCalledTimes(1);
  });

  it("does nothing once unmounted before the delay", () => {
    vi.useFakeTimers();
    vi.stubGlobal("requestIdleCallback", vi.fn(() => 1));
    vi.stubGlobal("cancelIdleCallback", vi.fn());
    const warm = vi.fn();
    const { unmount } = renderHook(() => useIdleWarmUp(warm, 2000));
    unmount();
    act(() => { vi.advanceTimersByTime(5000); });
    expect(window.requestIdleCallback).not.toHaveBeenCalled();
    expect(warm).not.toHaveBeenCalled();
  });
});

describe("useLazyTab (the real Market loader)", () => {
  // the page tests use the mocked lazy-tabs; here the real hook and its loaders are imported
  const loadReal = async () => {
    window.history.replaceState({}, "", "/market");
    vi.resetModules();
    return vi.importActual<typeof import("@/components/market/lazy-tabs")>("@/components/market/lazy-tabs");
  };

  it("returns the shared state: nothing before shown, then the component, with a retry function", async () => {
    const { useLazyTab } = await loadReal();
    economyLoads.count = 0;
    const { result, rerender } = renderHook(({ shown }) => useLazyTab("economy", shown), { initialProps: { shown: false } });
    expect(result.current.component).toBeNull();
    expect(result.current.error).toBe(false);
    expect(typeof result.current.retry).toBe("function");
    expect(economyLoads.count).toBe(0);
    rerender({ shown: true });
    await waitFor(() => expect(economyLoads.count).toBe(1));
    await waitFor(() => expect(result.current.component).toBeTypeOf("function"));
    expect(result.current.error).toBe(false);
  });

  it("shows the error when a section's code fails to load", async () => {
    const { useLazyTab } = await loadReal();
    chartLoads.count = 0;
    const { result } = renderHook(() => useLazyTab("chart", true));
    await waitFor(() => expect(result.current.error).toBe(true));
    expect(result.current.component).toBeNull();
    expect(typeof result.current.retry).toBe("function");
    expect(chartLoads.count).toBe(1);
  });

  it("the error's retry asks for the section's code again and clears the error while it tries", async () => {
    const { useLazyTab } = await loadReal();
    chartLoads.count = 0;
    const { result } = renderHook(() => useLazyTab("chart", true));
    await waitFor(() => expect(result.current.error).toBe(true));
    const before = chartLoads.count;
    expect(before).toBe(1);
    await act(async () => { result.current.retry(); });
    await waitFor(() => expect(result.current.error).toBe(true)); // the stub still fails, and the tries are bounded
    expect(chartLoads.count).toBe(before + 6); // the manual retry's own attempt and 5 auto-tries
  });
});

describe("MarketPage lazy sections", () => {
  const marker = (id: string) => {
    const Component = () => React.createElement("div", { "data-testid": `lazy-${id}` });
    Component.displayName = `LazyMarker${id}`;
    return Component;
  };
  const openTab = (tab: "overview" | "chart" | "calendar" | "news" | "economy" | "watchlist") => {
    window.history.replaceState({}, "", `/market?tab=${tab}`);
    return render(React.createElement(MarketPage));
  };

  beforeEach(() => {
    lazyPage.states = {};
    lazyPage.calls = [];
    lazyPage.priorities = [];
    lazyPage.warmUps = 0;
    window.history.replaceState({}, "", "/market");
  });

  it("with no tab in the address shows the Overview and asks for no lazy section as shown", () => {
    const view = render(React.createElement(MarketPage));
    const panel = screen.getByTestId("market-panel-overview");
    expect(panel).toBeTruthy();
    expect(panel.getAttribute("role")).toBe("tabpanel");
    expect(panel.getAttribute("aria-labelledby")).toBe("market-tab-overview");
    const heading = screen.getByRole("heading", { level: 1, name: lazyPage.dict.market.title });
    expect(heading.tagName).toBe("H1");
    expect(lazyPage.calls.every((c) => !c.shown)).toBe(true);
    expect(screen.queryByTestId("market-tab-loading")).toBeNull();
    expect(screen.queryByTestId("market-tab-load-error")).toBeNull();
    view.unmount();
  });

  it("asks each lazy section from its own loader and shows the chosen tab's component", () => {
    lazyPage.states.chart = { component: marker("chart"), error: false, retry: vi.fn() };
    lazyPage.states.economy = { component: marker("economy"), error: false, retry: vi.fn() };
    lazyPage.states.watchlist = { component: marker("watchlist"), error: false, retry: vi.fn() };
    for (const id of ["chart", "economy", "watchlist"] as const) {
      lazyPage.calls = [];
      const view = openTab(id);
      expect(new Set(lazyPage.calls.map((c) => c.name))).toEqual(new Set(["chart", "economy", "watchlist"]));
      expect(new Set(lazyPage.calls.filter((c) => c.shown).map((c) => c.name))).toEqual(new Set([id]));
      expect(screen.getByTestId(`lazy-${id}`)).toBeTruthy();
      expect(screen.queryByTestId("market-tab-load-error")).toBeNull();
      expect(screen.queryByTestId("market-tab-loading")).toBeNull();
      view.unmount();
    }
  });

  it("keeps the loading placeholder while a section's code is on its way", () => {
    for (const id of ["chart", "economy", "watchlist"] as const) {
      lazyPage.states = {};
      const view = openTab(id);
      expect(screen.getByTestId("market-tab-loading")).toBeTruthy();
      expect(screen.queryByTestId("market-tab-load-error")).toBeNull();
      expect(screen.queryByTestId(`lazy-${id}`)).toBeNull();
      view.unmount();
    }
  });

  it("shows the load error for each section and its own retry button calls that section's retry", () => {
    for (const id of ["chart", "economy", "watchlist"] as const) {
      const retries = { chart: vi.fn(), economy: vi.fn(), watchlist: vi.fn() };
      lazyPage.states = {
        chart: { component: marker("chart"), error: false, retry: retries.chart },
        economy: { component: marker("economy"), error: false, retry: retries.economy },
        watchlist: { component: marker("watchlist"), error: false, retry: retries.watchlist },
      };
      lazyPage.states[id] = { component: marker(id), error: true, retry: retries[id] };
      const view = openTab(id);
      const box = screen.getByTestId("market-tab-load-error");
      expect(box.getAttribute("role")).toBe("alert");
      expect(screen.getByTestId(`market-panel-${id}`).contains(box)).toBe(true);
      expect(box.textContent).toContain(lazyPage.dict.market.tabLoadError);
      expect(screen.queryByTestId(`lazy-${id}`)).toBeNull();
      expect(screen.queryByTestId("market-tab-loading")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: lazyPage.dict.market.retryButton }));
      expect(retries[id]).toHaveBeenCalledTimes(1);
      for (const other of ["chart", "economy", "watchlist"] as const) {
        if (other !== id) expect(retries[other]).not.toHaveBeenCalled();
      }
      view.unmount();
    }
  });

  it("retry from the error shows the loading placeholder while it tries, then the section without the error", () => {
    const retry = vi.fn();
    lazyPage.states = {
      chart: { component: null, error: true, retry },
      economy: { component: null, error: false, retry: vi.fn() },
      watchlist: { component: null, error: false, retry: vi.fn() },
    };
    window.history.replaceState({}, "", "/market?tab=chart");
    const view = render(React.createElement(MarketPage));
    const box = screen.getByTestId("market-tab-load-error");
    expect(box.getAttribute("role")).toBe("alert");
    expect(screen.getByTestId("market-panel-chart").contains(box)).toBe(true);
    expect(screen.getByRole("button", { name: lazyPage.dict.market.retryButton })).toBeTruthy();
    expect(screen.queryByTestId("market-tab-loading")).toBeNull();
    expect(screen.queryByTestId("lazy-chart")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: lazyPage.dict.market.retryButton }));
    expect(retry).toHaveBeenCalledTimes(1);
    // a new attempt is on its way: the error is gone, the placeholder is shown
    lazyPage.states.chart = { component: null, error: false, retry };
    view.rerender(React.createElement(MarketPage));
    expect(screen.queryByTestId("market-tab-load-error")).toBeNull();
    expect(screen.getByTestId("market-tab-loading")).toBeTruthy();
    // the code arrived: the section replaces the placeholder
    lazyPage.states.chart = { component: marker("chart"), error: false, retry };
    view.rerender(React.createElement(MarketPage));
    expect(screen.getByTestId("lazy-chart")).toBeTruthy();
    expect(screen.queryByTestId("market-tab-loading")).toBeNull();
    expect(screen.queryByTestId("market-tab-load-error")).toBeNull();
    expect(retry).toHaveBeenCalledTimes(1);
    view.unmount();
  });

  it("passes priorities and the Chart opener to the Watchlist and starts priorities only on it", () => {
    const received: Record<string, unknown>[] = [];
    const Watchlist = (props: Record<string, unknown>) => {
      received.push(props);
      return React.createElement("div", { "data-testid": "lazy-watchlist" });
    };
    lazyPage.states.watchlist = { component: Watchlist, error: false, retry: vi.fn() };
    const view = openTab("watchlist");
    expect(screen.getByTestId("lazy-watchlist")).toBeTruthy();
    expect(received[0]?.priorities).toBe(lazyPage.prioritiesValue);
    expect(typeof received[0]?.onOpenChart).toBe("function");
    expect(lazyPage.priorities[0]).toBe(false);
    expect(lazyPage.priorities[lazyPage.priorities.length - 1]).toBe(true);
    view.unmount();
  });
});