import { useSyncExternalStore } from "react";

/**
 * Where the 3D Universe is drawn. The frame lives in the shell, not in the /universe page: it has to stay on screen while
 * the site opens under it (a frame moved or mounted again would load from the start).
 * - "off": not on screen
 * - "on": the /universe page is open
 * - "leaving": flying into a world; the page under the frame has changed already and the frame is about to open like a portal
 */
export type UniverseLayerMode = "off" | "on" | "leaving";

/** Worlds the person can come back from. */
export type UniverseWorld = "trading";
export const readUniverseWorld = (value: string | null): UniverseWorld | null => (value === "trading" ? value : null);

export interface UniverseLayerState {
  mode: UniverseLayerMode;
  /** came back from signing in: the character appears at once */
  appear: boolean;
  /** came back from the site: the scene opens next to this world and moves away from it */
  from: UniverseWorld | null;
  /** a new number means a new frame */
  key: number;
}

const OFF: UniverseLayerState = { mode: "off", appear: false, from: null, key: 0 };
let state = OFF;
const listeners = new Set<() => void>();

function set(next: UniverseLayerState) {
  state = next;
  listeners.forEach((notify) => notify());
}

/** The /universe page is on screen. */
export function openUniverse(appear: boolean, from: UniverseWorld | null = null) {
  set({ mode: "on", appear, from, key: state.key + (state.mode === "leaving" ? 1 : 0) });
}

/** The /universe page is gone. During the flight the frame stays: it is the flight that takes the page away. */
export function closeUniverse() {
  if (state.mode === "on") set({ ...state, mode: "off", appear: false });
}

export function leaveUniverse() {
  if (state.mode === "on") set({ ...state, mode: "leaving" });
}

/** The flight is over (or was cut short). */
export function finishUniverse() {
  if (state.mode === "leaving") set({ ...state, mode: "off", appear: false, key: state.key + 1 });
}

export const getUniverseLayer = () => state;

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
};

export const useUniverseLayer = () => useSyncExternalStore(subscribe, getUniverseLayer, () => OFF);
