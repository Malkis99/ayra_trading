"use client";

import { useEffect, useState } from "react";

// The global modals are not part of any page's first load (AddTradeModal alone brings the Temporal polyfill). Their code
// is fetched once the page is idle (MODAL_WARM_UP), so they open without the network too (a page loaded, then the
// connection lost). A modal mounts the first time it opens and then stays mounted, so its own state and effects behave
// as before (closed, they render nothing and their effects do nothing; the trade draft is read from storage on open).
// The Journal's own trade editor (app/journal/page.tsx) takes the same code the same way: one chunk, one warm-up.
type Modals = {
  AddModal: typeof import("@/components/AddModal").AddModal;
  AddTradeModal: typeof import("@/components/AddTradeModal").AddTradeModal;
  NoteModal: typeof import("@/components/journal/NoteModal").NoteModal;
  SearchModal: typeof import("@/components/SearchModal").SearchModal;
};
const MODAL_LOADERS: { [K in keyof Modals]: () => Promise<Modals[K]> } = {
  AddModal: () => import("@/components/AddModal").then((m) => m.AddModal),
  AddTradeModal: () => import("@/components/AddTradeModal").then((m) => m.AddTradeModal),
  NoteModal: () => import("@/components/journal/NoteModal").then((m) => m.NoteModal),
  SearchModal: () => import("@/components/SearchModal").then((m) => m.SearchModal),
};
/**
 * The warm-up waits this long after the page has mounted before it asks for an idle moment (PERF-06): the first idle
 * moment after hydration can come before the page's own content has rendered (the Market opened on its Calendar), and
 * fetching and running the modals' code then delayed that content on a phone.
 */
const MODAL_WARM_UP_DELAY_MS = 2000;
/** …and then at the latest this long, even if the browser is never idle. */
const MODAL_WARM_UP_TIMEOUT_MS = 4000;

/** True from the first time `open` is true (adjusted during render, so the modal mounts in the same render it opens). */
export function useOpenedOnce(open: boolean): boolean {
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return opened || open;
}

/**
 * The modal's component once it is wanted and its code is here. A failed fetch (offline before the warm-up finished) is
 * tried again when the network is back — the request to open stays; a failure is never kept (unlike next/dynamic).
 */
export function useLazyModal<K extends keyof Modals>(name: K, wanted: boolean): Modals[K] | null {
  const [component, setComponent] = useState<Modals[K] | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!wanted || component) return;
    // listening from before the fetch: the network can come back while a fetch begun offline is still failing
    let live = true, failed = false, backOnline = false;
    const retry = () => setAttempt((n) => n + 1);
    const online = () => { if (failed) retry(); else backOnline = true; };
    window.addEventListener("online", online);
    MODAL_LOADERS[name]().then(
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
  }, [name, wanted, component, attempt]);
  return component;
}

/** Fetches the code of every global modal once the page is idle (off the first load, before anyone may need it offline). */
export function useModalWarmUp() {
  useEffect(() => {
    const warm = () => {
      // <html data-modals-warm="1"> once all are here (what the e2e tests wait for before going offline)
      void Promise.all(Object.values(MODAL_LOADERS).map((load) => load())).then(
        () => { document.documentElement.dataset.modalsWarm = "1"; },
        () => undefined
      );
    };
    let idle: number | null = null;
    const delay = window.setTimeout(() => {
      if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(warm, { timeout: MODAL_WARM_UP_TIMEOUT_MS });
      else warm(); // Safari has no requestIdleCallback
    }, MODAL_WARM_UP_DELAY_MS);
    return () => {
      window.clearTimeout(delay);
      if (idle !== null) window.cancelIdleCallback(idle);
    };
  }, []);
}
