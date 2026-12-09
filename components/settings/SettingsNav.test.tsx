import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { getDictionary } from "@/lib/i18n";
import { INITIAL_GAME_STATE } from "@/lib/game";
import { SettingsMenu, SettingsSectionList } from "./SettingsNav";

const app = vi.hoisted(() => ({ lang: "ru" as "ru" | "en" }));
vi.mock("@/lib/context", async () => {
  const { getDictionary: dictOf } = await import("@/lib/i18n");
  const use = () => ({ dict: dictOf(app.lang), lang: app.lang });
  return { useApp: use, useOptionalApp: use };
});
vi.mock("@/lib/game-context", () => ({ useGame: () => ({ gameState: INITIAL_GAME_STATE }) }));
vi.mock("@/lib/journal/context", () => ({
  useJournal: () => ({ cloudActive: false, syncMode: "auto", cloudStatus: {}, preferences: {} }),
}));
const auth = vi.hoisted(() => ({
  authState: "authenticated" as string,
  user: { id: "u1", email: "a@b.co", hasPassword: true } as { id: string; email: string; hasPassword?: boolean } | null,
  signOut: vi.fn(),
}));
vi.mock("@/lib/auth/auth-context", () => ({ useAuth: () => auth }));

const ru = getDictionary("ru");
beforeEach(() => {
  Object.assign(auth, { authState: "authenticated", user: { id: "u1", email: "a@b.co", hasPassword: true } });
  auth.signOut.mockReset();
  app.lang = "ru";
});
afterEach(cleanup);

describe("SETTINGS 2.0: no «Sign out» in the settings navigation (it is in the app sidebar / the phone profile menu)", () => {
  it("desktop menu and phone list, signed in: only the seven sections, no sign-out", () => {
    render(
      <>
        <SettingsMenu active="account" />
        <SettingsSectionList />
      </>
    );
    expect(screen.queryByRole("button", { name: ru.account.signOutBtn })).toBeNull();
    expect(screen.getByTestId("settings-menu").querySelectorAll("a")).toHaveLength(7);
    expect(screen.getByTestId("settings-list").querySelectorAll("a")).toHaveLength(7);
    expect(auth.signOut).not.toHaveBeenCalled();
  });
});
