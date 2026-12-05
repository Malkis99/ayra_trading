"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { AppStorage } from "@/lib/storage";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import { parseProfileDisplay, profileDisplayStorage, PROFILE_DISPLAY_EVENT, type ProfileDisplay } from "@/lib/storage/profile-display";

const subscribe = (notify: () => void) => {
  const unsubscribe = spaceTabChannel.subscribe(notify);
  window.addEventListener("storage", notify);
  window.addEventListener(PROFILE_DISPLAY_EVENT, notify);
  return () => { unsubscribe(); window.removeEventListener("storage", notify); window.removeEventListener(PROFILE_DISPLAY_EVENT, notify); };
};
const serverOwner = () => "guest";
const serverSnapshot = () => null;

export function useProfileDisplay() {
  const owner = useSyncExternalStore(subscribe, () => AppStorage.getActiveSpaceId(), serverOwner);
  const snapshot = useCallback(() => profileDisplayStorage.read(owner), [owner]);
  // Primitive snapshot is stable across renders, including SSR and restricted storage.
  const raw = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const display = useMemo(() => parseProfileDisplay(raw), [raw]);
  const save = useCallback((next: ProfileDisplay) => profileDisplayStorage.write(owner, next), [owner]);
  return { owner, display, save };
}
