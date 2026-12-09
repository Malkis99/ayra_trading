import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { AppProvider } from "@/lib/context";
import { AppStorage } from "@/lib/storage";
import { INITIAL_GAME_STATE } from "@/lib/game";
import { createDraft, readDraft, writeDraft } from "@/lib/auth/registration-draft";
import ContinuePage from "./page";

const USER_ID = "11111111-2222-3333-4444-555555555555";
const EMAIL = "fresh@example.com";

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => nav, usePathname: () => "/auth/continue", useSearchParams: () => new URLSearchParams() }));

type Auth = Record<string, unknown> & { profileStatus: string; profile: { nickname: string | null } | null };
const auth = vi.hoisted(() => ({}) as Auth);
vi.mock("@/lib/auth/auth-context", () => ({ useAuth: () => auth }));
vi.mock("@/lib/game-context", () => ({
  useGame: () => ({
    isLoaded: true,
    setGameState: (s: unknown) => AppStorage.setItem("ayra_demo_v1", JSON.stringify(s), USER_ID),
  }),
}));

/** the profile row read: `rows` answers in turn (null = no row), the last one repeats */
function profileReads(rows: Array<{ nickname: string | null } | null>) {
  let i = 0;
  auth.refreshProfile = vi.fn(async () => {
    const row = rows[Math.min(i++, rows.length - 1)];
    auth.profile = row;
    auth.profileStatus = row ? "loaded" : "missing";
  });
}

beforeEach(() => {
  localStorage.clear();
  AppStorage.setUserId(USER_ID);
  nav.replace.mockReset();
  Object.assign(auth, {
    authState: "authenticated",
    user: { id: USER_ID, email: EMAIL },
    profile: null,
    profileStatus: "missing",
    activeSpaceId: `account:${USER_ID}`,
    isSpaceReady: true,
    checkNicknameAvailable: vi.fn(async () => true),
    saveNickname: vi.fn(async () => ({ success: true })),
    reportRouteReason: vi.fn(),
    fetchConfirmedEmail: vi.fn(async () => EMAIL),
  });
  profileReads([null]);
});
afterEach(() => {
  cleanup();
  AppStorage.setUserId(null);
});

const finishedDraft = () => {
  const d = createDraft(EMAIL);
  writeDraft({ ...d, name: "FreshNick", onboarding: { ...d.onboarding, status: "done", step: 5, answers: { nickname: "FreshNick", ageRange: "18-24" } } });
};
const renderPage = () =>
  render(
    <AppProvider initialLang="ru">
      <ContinuePage />
    </AppProvider>
  );
const noRowScreen = () => screen.queryByText("Профиль не найден на сервере");

describe("AUTH-PR2 /auth/continue: a missing profile row", () => {
  it("an existing account (onboarded on this device) without a row: the explanation at once, no rereads, no loop", async () => {
    AppStorage.setItem("ayra_demo_v1", JSON.stringify({ ...INITIAL_GAME_STATE, onboarding: { ...INITIAL_GAME_STATE.onboarding, status: "done" } }), USER_ID);
    renderPage();
    await waitFor(() => expect(noRowScreen()).not.toBeNull());
    expect(auth.refreshProfile).not.toHaveBeenCalled();
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("a just-confirmed registration is not blocked: the row is read again and, once there, the usual routing goes on", async () => {
    finishedDraft();
    profileReads([null, { nickname: null }]);
    renderPage();
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/"), { timeout: 5000 });
    expect(noRowScreen()).toBeNull();
    expect(auth.saveNickname).toHaveBeenCalledWith("FreshNick");
    expect(readDraft()).toBeNull();
  });

  it("a just-confirmed registration whose row never appears: the same explanation after the rereads (the guard stays)", async () => {
    finishedDraft();
    renderPage();
    await waitFor(() => expect(noRowScreen()).not.toBeNull(), { timeout: 8000 });
    expect(auth.refreshProfile).toHaveBeenCalledTimes(3);
    expect(nav.replace).not.toHaveBeenCalled();
    // the answers are kept in the account's space for when the row is there
    expect(JSON.parse(AppStorage.getItem("ayra_demo_v1", USER_ID)!).onboarding.answers.nickname).toBe("FreshNick");
  }, 10_000);
});
