"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth/auth-context";
import { useGame } from "@/lib/game-context";
import { decideAgeSync } from "@/lib/auth/age-group";

/**
 * Identity F1: keeps the device's age group (the 16–17 restrictions of the interface) equal to the signed-in account's
 * server profile, which is the authority (lib/auth/age-group.ts). Renders nothing; guests never.
 *   * the server has a group (sign-in, another device, a change refused for 24 hours) -> the device takes it;
 *   * the server has none yet and onboarding is done here -> the device's answer goes as the first choice, once.
 * Not on /awakening: the answer there is being chosen and goes to the server when the person finishes.
 */
export function ProfileAgeSync() {
  const { user, profile, profileStatus, isSpaceReady, saveAgeGroup } = useAuth();
  const { gameState, isLoaded, applyServerAgeGroup } = useGame();
  const pathname = usePathname();
  const sent = useRef<string | null>(null);

  const ready = Boolean(user && isSpaceReady && isLoaded && profileStatus === "loaded" && profile && profile.id === user.id);
  const answer = gameState.onboarding.answers?.ageRange;
  const minorMode = gameState.profile.minorMode;
  const status = gameState.onboarding.status;

  useEffect(() => {
    if (!ready || !user || !profile || pathname?.startsWith("/awakening")) return;
    const action = decideAgeSync(profile, { answer, minorMode, onboardingDone: status === "done" || status === "legacy" });
    if (action.kind === "pull") {
      applyServerAgeGroup(action.ageGroup, action.minorMode);
    } else if (action.kind === "push") {
      const key = `${user.id}:${action.ageGroup}`;
      if (sent.current === key) return; // one attempt per account and value; a failure waits for the next sign-in
      sent.current = key;
      void saveAgeGroup(action.ageGroup);
    }
  }, [ready, user, profile, pathname, answer, minorMode, status, applyServerAgeGroup, saveAgeGroup]);

  return null;
}
