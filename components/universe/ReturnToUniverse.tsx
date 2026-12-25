"use client";

import React, { type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { findAppRoot } from "@/components/universe/unfold";

/** The Universe opens next to the planet the person came from (app/universe/page.tsx). */
export const RETURN_TO_UNIVERSE_URL = "/universe?from=trading";
const FADE_MS = 420;

/** The way back to the 3D Universe: the site sinks softly into the dark, then the scene opens. An ordinary link otherwise. */
export function ReturnToUniverse({ className, onLeave, children }: { className?: string; onLeave?: () => void; children: ReactNode }) {
  const router = useRouter();
  const leave = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    onLeave?.();
    const root = findAppRoot();
    if (!root || typeof root.animate !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    e.preventDefault();
    const fade = root.animate([{ transform: "none", opacity: 1 }, { transform: "scale(.94)", opacity: 0 }], { duration: FADE_MS, easing: "ease-in", fill: "forwards" });
    window.setTimeout(() => router.push(RETURN_TO_UNIVERSE_URL), FADE_MS);
    // if the page does not change (no connection), the site comes back by itself
    window.setTimeout(() => fade.cancel(), 6000);
  };
  return (
    <Link href={RETURN_TO_UNIVERSE_URL} onClick={leave} className={className} data-testid="return-to-universe">
      {children}
    </Link>
  );
}

/** The AYRA stone in the line style of the menu icons. */
export function UniverseIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 2.5 17 11l-5 10.5L7 11Z" />
      <path d="M7 11h10" />
      <path d="M17.6 7.6c2.7-.2 4.6.3 4.8 1.5.4 2-4 4.6-9.9 5.9S1.9 15.8 1.5 13.9c-.2-1.2 1.5-2.6 4.2-3.7" />
    </svg>
  );
}
