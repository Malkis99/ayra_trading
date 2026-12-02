"use client";

import { useState } from "react";
import { useIdleWarmUp, useLazyComponent } from "@/components/lazy-load";

// The global modals are not part of any page's first load (AddTradeModal alone brings the Temporal polyfill). Their code
// is fetched once the page is idle (useModalWarmUp), so they open without the network too (a page loaded, then the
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

/** True from the first time `open` is true (adjusted during render, so the modal mounts in the same render it opens). */
export function useOpenedOnce(open: boolean): boolean {
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return opened || open;
}

/** The modal's component once it is wanted and its code is here (a failed fetch is tried again when the network is back). */
export function useLazyModal<K extends keyof Modals>(name: K, wanted: boolean): Modals[K] | null {
  return useLazyComponent(MODAL_LOADERS[name], wanted);
}

const warmModals = () => {
  // <html data-modals-warm="1"> once all are here (what the e2e tests wait for before going offline)
  void Promise.all(Object.values(MODAL_LOADERS).map((load) => load())).then(
    () => { document.documentElement.dataset.modalsWarm = "1"; },
    () => undefined
  );
};

/** Fetches the code of every global modal once the page is idle (off the first load, before anyone may need it offline). */
export function useModalWarmUp(delayMs: number) {
  useIdleWarmUp(warmModals, delayMs);
}
