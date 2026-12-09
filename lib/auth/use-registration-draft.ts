"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { INITIAL_GAME_STATE, type GameState } from "@/lib/game";
import { validateAvatarAppearance, type AvatarAppearance } from "@/lib/avatar";
import { readDraft, updateDraft, type RegistrationDraft } from "./registration-draft";

/**
 * AUTH-PR2: the onboarding of someone who registered and has no session yet. The same calls the onboarding page makes
 * on the game (lib/game-context.tsx), but every answer goes into the registration draft only: the guest's game, journal
 * and progress on this device are neither read nor changed. `gameState` is a view for the page: the draft's answers on
 * a fresh state (no guest wardrobe, level or name).
 */
export function useRegistrationOnboarding(enabled: boolean) {
  const [draft, setDraft] = useState<RegistrationDraft | null>(() => (enabled ? readDraft() : null));
  const ref = useRef(draft);

  const change = useCallback((fn: (d: RegistrationDraft) => RegistrationDraft) => {
    const current = ref.current;
    if (!current) return;
    // not saved (full or blocked storage, or another registration started meanwhile): kept in this page only
    const next = updateDraft(current.id, fn) ?? fn(current);
    ref.current = next;
    setDraft(next);
  }, []);

  const saveOnboardingAnswer = useCallback(
    (key: string, value: unknown) =>
      change((d) => ({
        ...d,
        name: key === "nickname" && typeof value === "string" && value.trim() ? value.trim() : d.name,
        onboarding: {
          ...d.onboarding,
          answers: { ...d.onboarding.answers, [key]: value },
          status: d.onboarding.status === "done" ? "done" : "inProgress",
        },
      })),
    [change]
  );

  const setOnboardingStep = useCallback(
    (step: number, subStep: number) =>
      change((d) =>
        d.onboarding.step === step && d.onboarding.subStep === subStep && d.onboarding.status !== "none"
          ? d
          : {
              ...d,
              onboarding: {
                ...d.onboarding,
                step,
                subStep,
                status: d.onboarding.status === "done" ? "done" : "inProgress",
                startedAt: d.onboarding.startedAt || new Date().toISOString(),
              },
            }
      ),
    [change]
  );

  const completeOnboarding = useCallback(
    () =>
      change((d) => ({
        ...d,
        onboarding: { ...d.onboarding, status: "done", step: 5, subStep: 0, finishedAt: d.onboarding.finishedAt || new Date().toISOString() },
      })),
    [change]
  );

  const updateAvatarAppearance = useCallback(
    (appearance: AvatarAppearance) => {
      const valid = validateAvatarAppearance(appearance);
      change((d) => ({
        ...d,
        profile: { ...d.profile, appearance: valid },
        onboarding: { ...d.onboarding, answers: { ...d.onboarding.answers, appearance: valid } },
      }));
    },
    [change]
  );

  const updateMinorMode = useCallback((minorMode: boolean) => change((d) => ({ ...d, profile: { ...d.profile, minorMode } })), [change]);

  /** «Continue here» after another tab wrote: the stored draft wins. */
  const reload = useCallback((): RegistrationDraft | null => {
    const d = readDraft();
    if (d && ref.current && d.id === ref.current.id) {
      ref.current = d;
      setDraft(d);
    }
    return ref.current;
  }, []);

  const gameState: GameState | null = useMemo(
    () =>
      draft
        ? {
            ...INITIAL_GAME_STATE,
            name: draft.name,
            onboarding: draft.onboarding,
            profile: { ...INITIAL_GAME_STATE.profile, ...draft.profile },
          }
        : null,
    [draft]
  );

  return {
    draft,
    gameState,
    saveOnboardingAnswer,
    setOnboardingStep,
    completeOnboarding,
    updateAvatarAppearance,
    updateMinorMode,
    reload,
  };
}
