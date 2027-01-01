"use client";

import React, { useEffect, useCallback, useMemo, useState } from "react";
import { Logo } from "@/components/brand/Logo";
import { SiteFooter } from "@/components/brand/SiteFooter";
import profileLayout from "@/components/profile/ProfileLayout.module.css";
import { usePathname, useRouter } from "next/navigation";
import { AppProvider } from "@/lib/context";
import { GameProvider, useGame } from "@/lib/game-context";
import { Sidebar } from "@/components/Sidebar";
import { Topbar } from "@/components/Topbar";
import { BottomNav } from "@/components/BottomNav";
import { Starfield } from "@/components/Starfield";
import { Toast } from "@/components/Toast";
import { Language } from "@/lib/i18n/types";
import { JournalProvider } from "@/lib/journal/context";
import { JournalTradesSync } from "@/components/JournalTradesSync";
import { QuestReadyBar } from "@/components/QuestReadyBar";
import { ProfileTimezoneSync } from "@/components/ProfileTimezoneSync";
import { ProfileAgeSync } from "@/components/ProfileAgeSync";
import { CloudDownloadNotice, GlobalInitialSyncDialog } from "@/components/journal/InitialSyncDialog";
import { SyncConflictDialog } from "@/components/journal/SyncConflictDialog";
import { AuthProvider, useAuth } from "@/lib/auth/auth-context";
import { BillingProvider } from "@/lib/billing/context";
import { useApp } from "@/lib/context";
import { hasCloudNickname, postLoginRouterUrl, POST_LOGIN_ROUTER } from "@/lib/auth/routing";
import { readDraft } from "@/lib/auth/registration-draft";
import { SpaceChangeBanner } from "./SpaceChangeBanner";
import { DeletedAccountNotice } from "@/components/settings/DeletedAccountNotice";
import { OwnerDiagnosticsBlock } from "@/components/OwnerDiagnosticsBlock";
import { UserCheck } from "lucide-react";
import { UniverseLoader } from "@/components/universe/UniverseBackdrop";
import { setLocalEraseRunning, useLocalEraseRunning } from "@/lib/auth/local-erase";
import { useLazyModal as useModal, useModalWarmUp, useOpenedOnce } from "@/components/lazy-modals";
import { MARKET_WARM_UP_DELAY_MS } from "@/components/lazy-load";
import dynamic from "next/dynamic";
import { useUniverseLayer } from "@/lib/universe-layer";
import { APP_ROOT_ATTRIBUTE } from "@/components/universe/unfold";

// The companion is not part of a page's first load (docs/companion-01.md)
const CompanionDock = dynamic(() => import("@/components/companion/CompanionDock").then((m) => m.CompanionDock), { ssr: false });
// The 3D Universe draws over the pages and outlives the change of page (lib/universe-layer.ts)
const UniverseLayer = dynamic(() => import("@/components/universe/UniverseLayer").then((m) => m.UniverseLayer), { ssr: false });
const UniverseHost = () => (useUniverseLayer().mode === "off" ? null : <UniverseLayer />);


function ShellSkeleton() {
  return (
    <div className="flex h-screen overflow-hidden bg-ink text-tx">
      {/* Sidebar Skeleton */}
      <aside className="hidden h-full w-[220px] flex-col border-r border-line bg-gradient-to-b from-[#17161e] to-[#121117] p-3 md:flex">
        <div className="mb-3 flex h-14 items-center px-1.5">
          <Logo variant="lockup" height={38} priority decorative />
        </div>
        <div className="flex flex-col gap-2 pt-2 animate-pulse">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-9 w-full rounded-xl bg-s2/50" />
          ))}
        </div>
        <div className="flex-1" />
        <div className="h-16 w-full rounded-xl bg-s2/50" />
      </aside>

      {/* Main View Area Skeleton */}
      <div className="relative flex flex-1 flex-col min-w-0 h-full overflow-hidden">
        {/* Topbar Skeleton */}
        <header className="flex h-14 items-center justify-between border-b border-line bg-[#16151d] px-4 md:px-6 animate-pulse">
          <div className="h-6 w-24 rounded bg-s2/50" />
        </header>

        {/* Content Skeleton */}
        <main className="relative z-10 flex-1 overflow-y-auto p-4 md:p-6 space-y-4 animate-pulse">
          <div className="h-28 w-full rounded-2xl bg-s2/40 border border-line/40" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="h-40 rounded-2xl bg-s2/30 border border-line/30" />
            <div className="h-40 rounded-2xl bg-s2/30 border border-line/30" />
          </div>
        </main>
      </div>
    </div>
  );
}

function FocusPageLoader() {
  return (
    <div className="flex h-screen w-full items-center justify-center bg-ink">
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-vi/30 border-t-vi motion-reduce:animate-none" aria-hidden="true" />
    </div>
  );
}

function ShellContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { isLoaded, syncCloudNickname } = useGame();
  const { dict, isAddModalOpen, isSearchOpen, isAddTradeModalOpen, setAddTradeModalOpen, isNoteModalOpen, setNoteModalOpen, noteModalLinks } = useApp();
  // on the Market the modals wait with its sections until the page has settled (components/lazy-load.ts)
  useModalWarmUp(pathname?.startsWith("/market") ? MARKET_WARM_UP_DELAY_MS : 0);
  const AddModal = useModal("AddModal", useOpenedOnce(isAddModalOpen));
  const AddTradeModal = useModal("AddTradeModal", useOpenedOnce(isAddTradeModalOpen));
  const NoteModal = useModal("NoteModal", useOpenedOnce(isNoteModalOpen));
  const SearchModal = useModal("SearchModal", useOpenedOnce(isSearchOpen));
  const {
    authState,
    loadingTimedOut,
    user,
    profile,
    isLoading: authLoading,
    isGuest,
    isConfigured,
    guestDismissed,
    lateSignInNotice,
    dismissLateSignInNotice,
    chooseGuestExplicitly,
    isSpaceReady,
    profileStatus,
  } = useAuth();

  const isPublicPath = ["/login", "/auth/", "/verify-email", "/legal/terms", "/legal/privacy", "/logout"].some(
    (p) => pathname?.startsWith(p)
  );

  // Q4.7-Б1: a deleted account's copy is being erased in this tab (lib/auth/local-erase.ts); over once the tab is on /login
  const localEraseRunning = useLocalEraseRunning();
  useEffect(() => {
    if (localEraseRunning && pathname === "/login") setLocalEraseRunning(false);
  }, [localEraseRunning, pathname]);

  // A signed-in account whose cloud profile is not loaded yet or has no nickname (onboarding not finished)
  // must not see app pages such as Home: the post-login router decides where it goes.
  const isOnboardingPath = pathname === "/awakening" || pathname === "/profile-select";
  // Sign-in screens live in the "universe": no sidebar, top bar or bottom navigation, never the app skeleton.
  const isAuthScreen = pathname === "/login" || pathname === "/verify-email" || Boolean(pathname?.startsWith("/auth/"));
  // The 3D Universe takes the whole screen. Visitors may look at it; it shows no personal data before sign-in.
  const isUniverse = pathname === "/universe";
  const universe = useUniverseLayer();
  // AUTH-PR2: someone who registered and has no session yet (Confirm email ON) does the onboarding into the draft
  const registering = useMemo(() => isGuest && pathname === "/awakening" && Boolean(readDraft()), [isGuest, pathname]);
  const mustUsePostLoginRouter =
    authState === "authenticated" &&
    Boolean(user) &&
    !isPublicPath &&
    !isOnboardingPath &&
    !(profileStatus === "loaded" && hasCloudNickname(profile));

  // Migration & routing logic
  const handleAuthAndLocalSync = useCallback(async () => {
    // Never route on data of the previous space: wait until storage switched to the auth space.
    if (authLoading || !isLoaded || !isSpaceReady) return;
    // the delete dialog sends the tab to /login itself once its erase is over
    if (localEraseRunning) return;

    // 1. If Supabase is NOT configured and on /login, send to /
    if (!isConfigured && pathname === "/login") {
      router.replace("/");
      return;
    }

    // 2. If Supabase IS configured, no session, and !guestDismissed, send to /login.
    // Home and the Universe stay open for such visitors and show only public content.
    if (isConfigured && isGuest && !guestDismissed && !isPublicPath && !registering && pathname !== "/" && !isUniverse) {
      const nextParam = pathname !== "/" ? `?next=${encodeURIComponent(pathname)}` : "";
      router.replace(`/login${nextParam}`);
      return;
    }

    // 3. Signed in, but onboarding not finished or profile not loaded: hand over to the post-login router.
    if (mustUsePostLoginRouter) {
      router.replace(postLoginRouterUrl(pathname));
      return;
    }

    // 4. Signed in with a finished profile and still on /login: the router sends to "next".
    if (user && hasCloudNickname(profile) && pathname === "/login") {
      router.replace(postLoginRouterUrl(new URLSearchParams(window.location.search).get("next")));
    }
  }, [
    authLoading,
    isLoaded,
    isConfigured,
    isGuest,
    guestDismissed,
    isPublicPath,
    isUniverse,
    registering,
    pathname,
    user,
    profile,
    mustUsePostLoginRouter,
    router,
    isSpaceReady,
    localEraseRunning,
  ]);

  useEffect(() => {
    handleAuthAndLocalSync();
  }, [handleAuthAndLocalSync]);

  // Accounts: the nickname in profiles is the source of truth (changed on another device, after a reload, …)
  const cloudNickname = authState === "authenticated" && profileStatus === "loaded" ? profile?.nickname ?? null : null;
  useEffect(() => {
    if (!cloudNickname || !isLoaded || !isSpaceReady) return;
    syncCloudNickname(cloudNickname);
  }, [cloudNickname, isLoaded, isSpaceReady, syncCloudNickname]);

  const isFocusPage = isOnboardingPath || pathname === POST_LOGIN_ROUTER;

  if (localEraseRunning && pathname !== "/login") return <UniverseLoader label={dict.account.deletion.working} />;

  if (mustUsePostLoginRouter) return <UniverseLoader label={dict.auth.continueLoading} />;

  // Focus pages read the game state on mount, so they must not render before the space is ready.
  if (isFocusPage && !loadingTimedOut) {
    if (!isLoaded || !isSpaceReady) return isAuthScreen ? <UniverseLoader label={dict.auth.continueLoading} /> : <FocusPageLoader />;
    return <>{children}</>;
  }

  // When authState === 'loading', always show neutral skeleton (never show guest or account data)
  // Public pages (login, legal) show no space data and must not remount during the switch.
  if (!isLoaded || authState === "loading" || (!isSpaceReady && !loadingTimedOut && !isPublicPath)) {
    if (loadingTimedOut) {
      return (
        <div className="flex h-screen w-full flex-col items-center justify-center p-4 bg-ink text-tx">
          <div className="w-full max-w-sm rounded-2xl border border-line bg-card p-6 text-center space-y-4 shadow-2xl backdrop-blur-md">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-violet/20 text-violet-glow border border-violet/30 font-serif text-xl font-bold">
              A
            </div>
            <div className="space-y-1">
              <h2 className="font-serif text-lg font-bold text-tx">{dict.auth.checkingAuth}</h2>
            </div>
            <button
              type="button"
              onClick={chooseGuestExplicitly}
              className="w-full rounded-xl bg-violet py-3 text-xs font-semibold text-white shadow-lg shadow-violet/30 hover:bg-violet-glow transition cursor-pointer"
            >
              {dict.auth.continueAsGuestBtn}
            </button>
            <div className="pt-2 text-left">
              <OwnerDiagnosticsBlock />
            </div>
          </div>
        </div>
      );
    }
    return isAuthScreen || isUniverse ? <UniverseLoader /> : <ShellSkeleton />;
  }

  if (isAuthScreen) {
    return (
      <>
        <SpaceChangeBanner />
        {/* above the auth screens' fixed backdrop (positioned, z-0), which would otherwise paint over it */}
        <div className="relative z-20">
          <DeletedAccountNotice onAuthScreen />
        </div>
        {children}
        <Toast />
      </>
    );
  }

  if (isUniverse) {
    return (
      <>
        {children}
        <SpaceChangeBanner />
        {/* the same companion in the whole Universe, for people who are inside; a visitor only looks at the scene */}
        {universe.mode === "on" && (!isConfigured || !isGuest || guestDismissed) && <div className="relative z-[45] [[data-universe-card]_&]:invisible"><CompanionDock still /></div>}
        <Toast />
      </>
    );
  }

  return (
    <div {...{ [APP_ROOT_ATTRIBUTE]: "" }} className="flex h-screen overflow-hidden bg-ink text-tx">
      <SpaceChangeBanner />
      {/* Late Sign-In Notice Banner */}
      {lateSignInNotice && (
        <div className="fixed top-4 right-4 z-50 flex items-center gap-3 rounded-xl border border-violet-glow bg-card/95 p-3.5 shadow-2xl backdrop-blur-md text-xs text-tx">
          <UserCheck className="h-4 w-4 text-violet-glow" />
          <span>{dict.auth.signedInBanner}</span>
          <button
            type="button"
            onClick={dismissLateSignInNotice}
            className="rounded-lg bg-violet px-3 py-1 font-semibold text-white hover:bg-violet-glow cursor-pointer"
          >
            {dict.auth.signedInContinue}
          </button>
        </div>
      )}

      {/* Fixed Desktop Sidebar */}
      <Sidebar />

      {/* Main View Area */}
      <div className="relative flex flex-1 flex-col min-w-0 h-full overflow-hidden">
        {/* Canvas Starfield Particles */}
        <Starfield />

        {/* Top Header Bar */}
        <Topbar />
        <DeletedAccountNotice />

        {/* Internal Scrollable Main Content */}
        <main data-profile-layout={pathname === "/profile" ? "" : undefined} className={`relative z-10 flex-1 overflow-y-auto p-4 md:p-6 pb-20 md:pb-6 ${pathname === "/profile" ? profileLayout.shell : ""}`}>
          {children}
          <SiteFooter />
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <BottomNav />

      {/* Overlay Modals & Toasts */}
      {AddModal && <AddModal />}
      {AddTradeModal && (
        <AddTradeModal
          isOpen={isAddTradeModalOpen}
          onClose={() => setAddTradeModalOpen(false)}
        />
      )}
      {NoteModal && (
        <NoteModal
          isOpen={isNoteModalOpen}
          onClose={() => setNoteModalOpen(false)}
          initialLinks={noteModalLinks}
        />
      )}
      {SearchModal && <SearchModal />}
      {/* The person's companion: inside the app only, never for a visitor who has not signed in or chosen guest mode */}
      {!isPublicPath && (!isConfigured || !isGuest || guestDismissed) && <CompanionDock />}
      <Toast />
    </div>
  );
}

export function Shell({
  children,
  initialLang = "ru",
}: {
  children: React.ReactNode;
  initialLang?: Language;
}) {
  return (
    <AppProvider initialLang={initialLang}>
      <AuthProvider>
        <BillingProvider>
          <GameProvider>
            <JournalProvider>
              <CloudDownloadNotice />
              <ShellContent>{children}</ShellContent>
              <UniverseHost />
              {/* Cloud sync windows (signed-in account with sync on only): opened by the Journal or the header badge */}
              <SyncConflictDialog />
              <GlobalInitialSyncDialog />
              {/* Time zone of the account in the cloud profile (after each cloud exchange; guests never) */}
              <ProfileTimezoneSync />
              {/* Identity F1: the age group of a signed-in account follows its server profile (guests never) */}
              <ProfileAgeSync />
              {/* The journal's trades for the day's study mission (catalog 3); renders nothing */}
              <JournalTradesSync />
              {/* QH-6.6: an accepted quest whose record is saved is ready to verify (the bar pays nothing by itself) */}
              <QuestReadyBar />
            </JournalProvider>
          </GameProvider>
        </BillingProvider>
      </AuthProvider>
    </AppProvider>
  );
}
