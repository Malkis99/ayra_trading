"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { AppStorage } from "@/lib/storage";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import { COMPANION_EVENT, companionStorage, parseCompanion, parseCompanionDesk, parseCompanionState } from "@/lib/storage/companion";
import type { CompanionDesk } from "./desk";
import type { CompanionSettings, CompanionState, CompanionWindow } from "./model";

const subscribe = (notify: () => void) => {
  const off = spaceTabChannel.subscribe(notify);
  window.addEventListener("storage", notify);
  window.addEventListener(COMPANION_EVENT, notify);
  return () => {
    off();
    window.removeEventListener("storage", notify);
    window.removeEventListener(COMPANION_EVENT, notify);
  };
};
const nothing = () => null;

export function useCompanion() {
  const owner = useSyncExternalStore(subscribe, () => AppStorage.getActiveSpaceId(), () => "guest");
  // raw strings are stable snapshots, also on the server and with blocked storage
  const rawSettings = useSyncExternalStore(subscribe, useCallback(() => companionStorage.readSettings(owner), [owner]), nothing);
  const rawState = useSyncExternalStore(subscribe, useCallback(() => companionStorage.readState(owner), [owner]), nothing);
  const rawDesk = useSyncExternalStore(subscribe, useCallback(() => companionStorage.readDesk(owner), [owner]), nothing);
  const settings = useMemo(() => parseCompanion(rawSettings), [rawSettings]);
  const state = useMemo(() => parseCompanionState(rawState), [rawState]);
  const desk = useMemo(() => parseCompanionDesk(rawDesk), [rawDesk]);
  const update = useCallback((patch: Partial<CompanionSettings>) => companionStorage.updateSettings(owner, patch), [owner]);
  const updateState = useCallback((change: (s: CompanionState) => CompanionState) => companionStorage.updateState(owner, change), [owner]);
  const updateDesk = useCallback((change: (d: CompanionDesk) => CompanionDesk) => companionStorage.updateDesk(owner, change), [owner]);
  /** One choice about the window over what is saved now. */
  const updateWindow = useCallback((patch: Partial<CompanionWindow>) => companionStorage.updateSettings(owner, { win: { ...parseCompanion(companionStorage.readSettings(owner)).win, ...patch } }), [owner]);
  return { owner, settings, state, desk, update, updateState, updateDesk, updateWindow };
}
export type CompanionStore = ReturnType<typeof useCompanion>;
