"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useAuth } from "@/lib/auth/auth-context";
import { AppStorage } from "@/lib/storage";
import {
  loadAcademyProgress, peekAcademyProgress, subscribeAcademyProgress, updateAcademyProgress, type ProgressSnapshot, type ProgressWrite,
} from "@/lib/storage/academy-progress";
import type { AcademyProgress } from "./progress";

export type ProgressUpdate = (epoch: number, change: (progress: AcademyProgress) => AcademyProgress) => Promise<ProgressWrite>;

export interface AcademyProgressState {
  /** False until the signed-in space (or the guest) is known on this tab and its progress was read: nothing is shown before. */
  ready: boolean;
  space: string;
  snapshot: ProgressSnapshot | null;
  /** Stores a change based on the snapshot of the given epoch; resolves once it committed or was refused. */
  update: ProgressUpdate;
}

const serverSnapshot = () => null;

/** The active space's Academy progress on this device, live across tabs, erases and space switches. */
export function useAcademyProgress(): AcademyProgressState {
  const { activeSpaceId, isSpaceReady } = useAuth();
  const known = isSpaceReady && typeof window !== "undefined" && AppStorage.getActiveSpaceId() === activeSpaceId;
  useEffect(() => {
    if (known) void loadAcademyProgress(activeSpaceId);
  }, [known, activeSpaceId]);
  const getSnapshot = useCallback(() => (known ? peekAcademyProgress(activeSpaceId) : null), [known, activeSpaceId]);
  const snapshot = useSyncExternalStore(subscribeAcademyProgress, getSnapshot, serverSnapshot);
  const update = useCallback<ProgressUpdate>((epoch, change) => updateAcademyProgress(activeSpaceId, epoch, change), [activeSpaceId]);
  return { ready: known && snapshot !== null, space: activeSpaceId, snapshot, update };
}
