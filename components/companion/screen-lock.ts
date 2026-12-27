"use client";

import { useEffect, type RefObject } from "react";

/** Something inside `root` that can still move by `dy` under the finger. */
function canScroll(from: EventTarget | null, root: HTMLElement, dy: number): boolean {
  for (let el = from instanceof Element ? from : null; el && root.contains(el); el = el.parentElement) {
    if (el.scrollHeight <= el.clientHeight + 1 || !/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
    if (dy > 0 ? el.scrollTop > 0 : el.scrollTop + el.clientHeight < el.scrollHeight - 1) return true;
  }
  return false;
}

/**
 * While the sheet of a phone is open the page under it stays where it is. The page has its own scrolling element (`main`)
 * and the document itself moves with the address bar, so both are held; a finger that has nothing left to scroll in the
 * sheet moves nothing instead of handing the gesture over to the page.
 */
export function usePageLock(root: RefObject<HTMLElement>, on: boolean) {
  useEffect(() => {
    const el = root.current;
    if (!on || !el) return;
    const held = [document.documentElement, document.querySelector<HTMLElement>("main")].filter((x): x is HTMLElement => !!x).map((x) => ({ x, was: x.style.overflow }));
    for (const { x } of held) x.style.overflow = "hidden";
    let y = 0;
    const start = (e: TouchEvent) => { y = e.touches[0]?.clientY ?? 0; };
    const move = (e: TouchEvent) => {
      if (e.touches.length !== 1 || !e.cancelable) return; // two fingers zoom
      if (e.target instanceof HTMLInputElement && e.target.type === "range") return;
      const now = e.touches[0].clientY, dy = now - y;
      y = now;
      if (!dy) return;
      if (!canScroll(e.target, el, dy)) e.preventDefault();
    };
    el.addEventListener("touchstart", start, { passive: true });
    el.addEventListener("touchmove", move, { passive: false });
    return () => {
      for (const { x, was } of held) x.style.overflow = was;
      el.removeEventListener("touchstart", start);
      el.removeEventListener("touchmove", move);
    };
  }, [root, on]);
}
