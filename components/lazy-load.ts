"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Shared by the global modals (components/lazy-modals.ts) and the Market's sections (components/market/lazy-tabs.ts):
// code that is not part of a page's first load, fetched when it is wanted or once the page is idle.

/**
 * Tries a failed fetch gets from one return of the network (an «online» event). An import is several files (up to 4
 * today), each fetched and failing on its own: a try made right after the network came back can still join, and fail
 * with, files asked for while offline — each such failure clears at least one of them, so a few tries are enough.
 * Bounded, never a loop: a file missing after a deploy costs at most this many requests per return of the network.
 */
const TRIES_PER_RETURN = 5;
/** The warm-up asks for an idle moment, and then at the latest this long, even if the browser is never idle. */
const WARM_UP_TIMEOUT_MS = 4000;
/**
 * On the Market the warm-ups wait this long after the page has mounted before they ask for an idle moment (PERF-06): it
 * hydrates sooner, and the first idle moment came before the section in the address had rendered — fetching and running
 * other code then delayed it (a link straight to the Calendar, measured on a phone, Fast 4G). Other pages do not wait:
 * there the code is wanted early (the Journal's trade editor, also when the connection is lost right after opening it).
 */
export const MARKET_WARM_UP_DELAY_MS = 2000;

/**
 * The component once it is wanted and its code is here (null while it is fetched). A failed fetch (offline before the
 * warm-up finished) is tried again when the network is back — the request stays; a failure is never kept (unlike
 * next/dynamic). `load` must be stable (a module-level loader).
 */
export function useLazyComponent<T>(load: () => Promise<T>, wanted: boolean): T | null {
  // Existing implementation unchanged

  const [component, setComponent] = useState<T | null>(null);
  const [attempt, setAttempt] = useState(0);
  const tries = useRef(0); // left from the last return of the network
  useEffect(() => {
    if (!wanted || component) return;
    let live = true, failed = false;
    const retry = () => {
      tries.current--;
      setAttempt((n) => n + 1);
    };
    // listening from before the fetch: the network can come back while a fetch begun offline is still failing
    const online = () => {
      tries.current = TRIES_PER_RETURN;
      if (failed) retry();
    };
    window.addEventListener("online", online);
    load().then(
      (c) => { if (live) setComponent(() => c); },
      () => {
        if (!live) return;
        if (tries.current > 0) retry();
        else failed = true; // waits for the network to come back
      }
    );
    return () => {
      live = false;
      window.removeEventListener("online", online);
    };
  }, [load, wanted, component, attempt]);
  return component;
}

/**
 * Similar to useLazyComponent but exposes error state and a manual retry function.
 * Returns `component` when loaded, `error` true if the last fetch failed, and a `retry` function to try again.
 * A failed fetch is also retried automatically when the network comes back online.
 */
export function useLazyComponentWithRetry<T>(
  load: () => Promise<T>,
  wanted: boolean
): { component: T | null; error: boolean; retry: () => void } {
  const [state, setState] = useState<{ component: T | null; error: boolean }>({ component: null, error: false });
  const [attempt, setAttempt] = useState(0);
  const tries = useRef(0);

  const retry = useCallback(() => {
    tries.current = TRIES_PER_RETURN;
    setState((s) => ({ ...s, error: false }));
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!wanted || state.component) return;
    let live = true;
    const online = () => {
      tries.current = TRIES_PER_RETURN;
      if (state.error) retry();
    };
    window.addEventListener("online", online);
    if (!state.error) {
      load().then(
        (c) => {
          if (live) setState({ component: c, error: false });
        },
        () => {
          if (!live) return;
          if (tries.current > 0) {
            tries.current--;
            setAttempt((n) => n + 1);
          } else {
            setState((s) => ({ ...s, error: true }));
          }
        }
      );
    }
    return () => {
      live = false;
      window.removeEventListener("online", online);
    };
  }, [load, wanted, state.component, state.error, attempt, retry]);

  return { component: state.component, error: state.error, retry };
}

/** Runs `warm` once the page is idle, after `delayMs` (0: from the start). */
export function useIdleWarmUp(warm: () => void, delayMs: number) {
  // Existing implementation unchanged

  useEffect(() => {
    let idle: number | null = null;
    let timer: number | null = null;
    if (typeof window.requestIdleCallback === "function") {
      const ask = () => { idle = window.requestIdleCallback(warm, { timeout: WARM_UP_TIMEOUT_MS }); };
      if (delayMs > 0) timer = window.setTimeout(ask, delayMs);
      else ask();
    } else {
      timer = window.setTimeout(warm, Math.max(delayMs, WARM_UP_TIMEOUT_MS / 2)); // Safari has no requestIdleCallback
    }
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      if (idle !== null) window.cancelIdleCallback(idle);
    };
  }, [warm, delayMs]);
}
