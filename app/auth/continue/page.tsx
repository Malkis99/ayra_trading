"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle } from "lucide-react";
import { useApp } from "@/lib/context";
import { useAuth } from "@/lib/auth/auth-context";
import { useGame } from "@/lib/game-context";
import { resolvePostLoginRoute, readAccountGameState, safeNextAfterLogin } from "@/lib/auth/routing";
import { isValidLatinNickname } from "@/lib/stats";
import { UniverseCard, UniverseLoader, UniverseScreen } from "@/components/universe/UniverseBackdrop";
import { NicknameConflictModal } from "@/components/NicknameConflictModal";
import { readDraft, removeDraft } from "@/lib/auth/registration-draft";
import { decideDraftBind } from "@/lib/auth/registration-bind";
import { INITIAL_GAME_STATE } from "@/lib/game";
import { shouldOfferProfileSelect } from "@/lib/storage/profile-transfer";

const PROFILE_RETRY_DELAYS_MS = [400, 800, 1600];

/**
 * Post-login router: the single place that decides where to go after signing in.
 * Waits for an authenticated session, the account's own storage space and its cloud profile,
 * then calls resolvePostLoginRoute exactly once.
 */
function ContinueRouter() {
  const router = useRouter();
  const rawNext = useSearchParams().get("next");
  const { dict } = useApp();
  const { isLoaded, setGameState } = useGame();
  const {
    authState,
    user,
    profile,
    profileStatus,
    activeSpaceId,
    isSpaceReady,
    refreshProfile,
    checkNicknameAvailable,
    saveNickname,
    reportRouteReason,
    fetchConfirmedEmail,
  } = useAuth();

  const decidedRef = useRef(false);
  const [retries, setRetries] = useState(0);
  const [conflictNickname, setConflictNickname] = useState<string | null>(null);
  const [noRowAfterOnboarding, setNoRowAfterOnboarding] = useState(false);
  // AUTH-PR2: a registration finished before the code was just applied in this tab (its row is created at sign-up)
  const boundFinishedRef = useRef(false);
  const [missingRereads, setMissingRereads] = useState(0);

  const accountSpaceReady = Boolean(user) && isSpaceReady && activeSpaceId === `account:${user?.id}` && isLoaded;
  const profileFailed = profileStatus === "error" && retries >= PROFILE_RETRY_DELAYS_MS.length;

  // Transient profile read failures: retry a few times before asking the user.
  useEffect(() => {
    if (authState !== "authenticated" || profileStatus !== "error" || retries >= PROFILE_RETRY_DELAYS_MS.length) return;
    const timer = setTimeout(() => {
      setRetries((r) => r + 1);
      refreshProfile();
    }, PROFILE_RETRY_DELAYS_MS[retries]);
    return () => clearTimeout(timer);
  }, [authState, profileStatus, retries, refreshProfile]);

  useEffect(() => {
    if (decidedRef.current || noRowAfterOnboarding) return;
    if (authState === "guest") {
      decidedRef.current = true;
      router.replace("/login");
      return;
    }
    if (authState !== "authenticated" || !user || !accountSpaceReady) return;
    if (profileStatus === "idle") {
      refreshProfile();
      return;
    }
    if (profileStatus !== "loaded" && profileStatus !== "missing") return;

    decidedRef.current = true;
    void (async () => {
      // AUTH-PR2: this device's registration draft becomes the account's onboarding only for the e-mail the Auth server
      // confirmed for this session and only for a new account (lib/auth/registration-bind.ts); written before routing
      const draft = readDraft();
      if (draft) {
        const decision = decideDraftBind({
          draft,
          confirmedEmail: await fetchConfirmedEmail().catch(() => null),
          profile: profileStatus === "loaded" ? profile : null,
          accountState: readAccountGameState(user.id),
          initialState: INITIAL_GAME_STATE,
        });
        if (decision.action === "apply") {
          setGameState(decision.state);
          boundFinishedRef.current = decision.state.onboarding.status === "done";
          // removed only once the account's copy holds the answers (a failed write keeps it for the next sign-in)
          const saved = readAccountGameState(user.id)?.onboarding?.answers;
          if (JSON.stringify(saved) === JSON.stringify(decision.state.onboarding.answers)) removeDraft();
        } else if (decision.action === "drop") {
          removeDraft();
        }
      }

      const accountState = readAccountGameState(user.id);
      // No profile row is normal for a new account (-> /awakening). After onboarding it means the server
      // never created the row, and saving the nickname cannot work: say so instead of looping.
      if (profileStatus === "missing" && accountState?.onboarding?.status === "done") {
        // a just-confirmed registration: its row is made when the account is created, so «no row» here is first read
        // again (a late or lagging read) before it is called missing. An existing account goes to the explanation at once.
        if (boundFinishedRef.current && missingRereads < PROFILE_RETRY_DELAYS_MS.length) {
          await new Promise((r) => setTimeout(r, PROFILE_RETRY_DELAYS_MS[missingRereads]));
          await refreshProfile();
          decidedRef.current = false;
          setMissingRereads((n) => n + 1);
          return;
        }
        decidedRef.current = false;
        setNoRowAfterOnboarding(true);
        return;
      }

      resolvePostLoginRoute({
        user,
        profile: profileStatus === "loaded" ? profile : null,
        rawNextParam: rawNext,
        guestState: accountState,
        checkNicknameAvailable,
        saveNickname,
      }).then((res) => {
        reportRouteReason(res.source);
        if (res.nicknameConflict && res.candidateNickname && isValidLatinNickname(res.candidateNickname)) {
          setConflictNickname(res.candidateNickname);
          return;
        }
        // the onboarding was finished before the code: the guest profile on this device is offered here, as the
        // onboarding page does after its own finish (an explicit choice; the guest journal never moves by itself)
        const offer = boundFinishedRef.current && res.source === "onboarding_answers" && res.destination === "/" && shouldOfferProfileSelect(user.id);
        router.replace(offer ? "/profile-select" : res.destination);
      });
    })();
  }, [
    authState,
    user,
    profile,
    profileStatus,
    accountSpaceReady,
    noRowAfterOnboarding,
    rawNext,
    router,
    refreshProfile,
    checkNicknameAvailable,
    saveNickname,
    reportRouteReason,
    fetchConfirmedEmail,
    setGameState,
    missingRereads,
  ]);

  if (conflictNickname) {
    return (
      <NicknameConflictModal
        initialNickname={conflictNickname}
        onResolved={() => router.replace(safeNextAfterLogin(rawNext))}
      />
    );
  }

  if (profileFailed || noRowAfterOnboarding) {
    return (
      <UniverseScreen>
        <UniverseCard className="space-y-4 text-center">
        <div role="alert" className="space-y-4">
          <AlertCircle className="mx-auto h-8 w-8 text-vi" aria-hidden="true" />
          <h1 className="font-serif text-lg font-bold text-tx">
            {profileFailed ? dict.auth.continueProfileErrorTitle : dict.auth.continueNoRowTitle}
          </h1>
          <p className="text-sm text-mu">
            {profileFailed ? dict.auth.continueProfileErrorText : dict.auth.continueNoRowText}
          </p>
          <button
            type="button"
            onClick={() => {
              setRetries(0);
              setNoRowAfterOnboarding(false);
              refreshProfile();
            }}
            className="btn min-h-[44px] w-full justify-center"
          >
            {dict.auth.continueRetryBtn}
          </button>
        </div>
        </UniverseCard>
      </UniverseScreen>
    );
  }

  return <ContinueLoader label={dict.auth.continueLoading} />;
}

function ContinueLoader({ label }: { label?: string }) {
  return <UniverseLoader label={label} />;
}

export default function AuthContinuePage() {
  return (
    <Suspense fallback={<ContinueLoader />}>
      <ContinueRouter />
    </Suspense>
  );
}
