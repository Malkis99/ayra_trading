"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useAuth } from "@/lib/auth/auth-context";
import { AppStorage } from "@/lib/storage";
import { readAcademyProgress, subscribeAcademyProgress, updateAcademyProgress, type ProgressSnapshot, type ProgressWrite } from "@/lib/storage/academy-progress";
import type { AcademyProgress } from "./progress";

export interface AcademyProgressState {
  /** False until the signed-in space (or the guest) is known on this tab: nothing is shown before, so no other space flashes. */
  ready: boolean;
  space: string;
  snapshot: ProgressSnapshot | null;
  update: (change: (progress: AcademyProgress) => AcademyProgress) => ProgressWrite;
}

const serverSnapshot = () => null;

/** The active space's Academy progress on this device, live across tabs and space switches. */
export function useAcademyProgress(): AcademyProgressState {
  const { activeSpaceId, isSpaceReady } = useAuth();
  const ready = isSpaceReady && typeof window !== "undefined" && AppStorage.getActiveSpaceId() === activeSpaceId;
  const getSnapshot = useCallback(() => (ready ? readAcademyProgress(activeSpaceId) : null), [ready, activeSpaceId]);
  const snapshot = useSyncExternalStore(subscribeAcademyProgress, getSnapshot, serverSnapshot);
  const update = useCallback(
    (change: (progress: AcademyProgress) => AcademyProgress): ProgressWrite => updateAcademyProgress(activeSpaceId, change),
    [activeSpaceId],
  );
  return { ready: ready && snapshot !== null, space: activeSpaceId, snapshot, update };
}
