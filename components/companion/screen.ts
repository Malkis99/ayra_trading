"use client";

import { useSyncExternalStore } from "react";
import type { CompanionWindow, Edge } from "@/lib/companion/model";

const PHONE = "(max-width: 767px)", CALM = "(prefers-reduced-motion: reduce)";
const matches = (q: string) => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(q).matches;
export const isPhone = () => matches(PHONE);
export const reducedMotion = () => matches(CALM);
const watch = (q: string) => (notify: () => void) => {
  if (typeof window.matchMedia !== "function") return () => undefined;
  const list = window.matchMedia(q);
  list.addEventListener?.("change", notify);
  return () => list.removeEventListener?.("change", notify);
};
const watchPhone = watch(PHONE), watchCalm = watch(CALM);
export const usePhone = () => useSyncExternalStore(watchPhone, isPhone, () => false);
export const useReducedMotion = () => useSyncExternalStore(watchCalm, reducedMotion, () => false);

/** On a phone the window is a sheet of the full width: from below, or from above when the person chose the top. */
export const edgeOf = (win: Pick<CompanionWindow, "edge">, phone: boolean): Edge => (phone ? (win.edge === "top" ? "top" : "bottom") : win.edge);

/** The edge nearest to the pointer; the current one is left only when another is clearly nearer. */
export function nearestEdge(x: number, y: number, w: number, h: number, now: Edge): Edge {
  const far: Record<Edge, number> = { left: x, right: w - x, top: y, bottom: h - y };
  const best = (Object.keys(far) as Edge[]).reduce((a, b) => (far[b] < far[a] ? b : a));
  return far[best] + 40 < far[now] ? best : now;
}
/** Place along the edge (0..1) for a box of `size` held at the share `grab` of it. */
export function alongAt(at: number, grab: number, size: number, room: number): number {
  const free = room - 28 - size;
  return free < 24 ? 0.5 : Math.min(1, Math.max(0, (at - grab * size - 14) / free));
}
