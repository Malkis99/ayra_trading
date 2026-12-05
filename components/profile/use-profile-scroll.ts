"use client";

import { useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import { AppStorage } from "@/lib/storage";
import { profileScrollStorage } from "@/lib/storage/profile-scroll";

const subscribeOwner = (notify: () => void) => spaceTabChannel.subscribe(notify);
const desktopQuery = "(min-width: 1024px)";
const desktopSnapshot = () => typeof window !== "undefined" && (
  typeof window.matchMedia === "function" ? window.matchMedia(desktopQuery).matches : window.innerWidth >= 1024
);
const serverDesktopSnapshot = () => false;
const subscribeViewport = (notify: () => void) => {
  if (typeof window === "undefined") return () => {};
  if (typeof window.matchMedia !== "function") {
    window.addEventListener("resize", notify);
    return () => window.removeEventListener("resize", notify);
  }
  const media = window.matchMedia(desktopQuery);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};

/** Per-tab, per-space scroll positions in this browser tab; no product-data writes. */
export function useProfileScroll(view: string) {
  const root = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const owner = useSyncExternalStore(subscribeOwner, () => AppStorage.getActiveSpaceId(), () => "guest");
  const desktop = useSyncExternalStore(subscribeViewport, desktopSnapshot, serverDesktopSnapshot);

  useLayoutEffect(() => {
    const main = root.current?.closest("main");
    const pane = desktop ? content.current : main;
    if (!pane) return;
    const url = window.location.pathname + window.location.search;
    const cleanups: (() => void)[] = [];
    const remember = (element: HTMLElement, scrollView: string) => {
      const target = profileScrollStorage.read(owner, scrollView, desktop);
      let restoring = true;
      // CSS can clamp scrollTop before React commits the new media-query snapshot.
      // Such events belong to neither the old pane nor its saved viewport position.
      const current = () => AppStorage.getActiveSpaceId() === owner && window.location.pathname + window.location.search === url && desktopSnapshot() === desktop;
      const save = () => {
        if (restoring || !current()) return;
        profileScrollStorage.write(owner, scrollView, desktop, element.scrollTop);
      };
      const restore = () => {
        if (!restoring || !current()) return;
        element.scrollTop = target;
        if (Math.abs(element.scrollTop - target) < 1) restoring = false;
      };
      // Late journal/fonts/content may expand the pane after mount. User input wins.
      const cancel = () => { restoring = false; };
      const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(restore);
      observer?.observe(element);
      if (element.firstElementChild) observer?.observe(element.firstElementChild);
      restore();
      element.addEventListener("scroll", save, { passive: true });
      for (const event of ["wheel", "pointerdown", "keydown"] as const) element.addEventListener(event, cancel, { passive: true });
      window.addEventListener("pagehide", save);
      cleanups.push(() => {
        observer?.disconnect();
        element.removeEventListener("scroll", save);
        for (const event of ["wheel", "pointerdown", "keydown"] as const) element.removeEventListener(event, cancel);
        window.removeEventListener("pagehide", save);
      });
    };
    remember(pane, view);
    if (desktop && stage.current) remember(stage.current, "stage");
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [owner, view, desktop]);

  return { root, stage, content };
}
