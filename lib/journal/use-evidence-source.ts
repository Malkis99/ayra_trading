"use client";

import { useSyncExternalStore } from "react";
import { useOptionalAuth } from "@/lib/auth/auth-context";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import { useGame } from "@/lib/game-context";
import { AppStorage } from "@/lib/storage";
import { useJournal } from "./context";
import type { EvidenceReadiness } from "./evidence-context";

const subscribe = (fn: () => void) => spaceTabChannel.subscribe(fn);

/** Shared Reports/Profile acquisition gate. Does not fetch, persist or change Auth. */
export function useEvidenceSource() {
  const journal = useJournal(), auth = useOptionalAuth(), game = useGame();
  const owner = useSyncExternalStore(subscribe, () => AppStorage.getActiveSpaceId(), () => "guest");
  const generation = auth?.authGeneration ?? 0;
  const timezone = owner.startsWith("account:") ? auth?.profile?.timezone ?? "" : game.gameState.profile?.timezone ?? "UTC";
  const source = journal.evidenceSourceScope;
  const readiness: EvidenceReadiness = {
    owner, generation, ready: journal.ready,
    ownerReady: (!auth || (auth.isSpaceReady && !auth.isLoading && auth.activeSpaceId === owner)) && source?.owner === owner && source.generation === generation,
    profileReady: owner === "guest" ? game.isLoaded : auth?.profileStatus === "loaded" && `account:${auth.profile?.id}` === owner,
    cloudFlagKnown: journal.cloudFlagKnown, cloudActive: journal.cloudActive, cloudSettled: journal.cloudSettled,
    online: journal.online, cloudStatus: journal.cloudStatus,
  };
  return { snapshot: journal.evidenceSnapshot ?? null, readiness, timezone };
}
