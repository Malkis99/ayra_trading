import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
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

const lastControl = (root: Element) => {
  const all = Array.from(root.querySelectorAll("a, button"));
  return all[all.length - 1];
};

describe("SETTINGS 2.0: «Sign out» at the end of the settings navigation", () => {
  it("desktop menu: the last item, after «Privacy», apart from the sections; one sign-out on a double click", async () => {
    let resolve!: () => void;
    auth.signOut.mockReturnValue(new Promise<void>((r) => { resolve = r; }));
    render(<SettingsMenu active="account" />);
    const menu = screen.getByTestId("settings-menu");
    const button = screen.getByTestId("settings-menu-sign-out") as HTMLButtonElement;
    expect(button.textContent).toBe(ru.account.signOutBtn);
    expect(lastControl(menu)).toBe(button);
    const privacy = screen.getByRole("link", { name: ru.settings.sections.privacy.title });
    expect(privacy.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(button.parentElement?.className).toContain("border-t"); // the thin line above it
    await act(async () => { fireEvent.click(button); fireEvent.click(button); });
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(button.disabled).toBe(true);
    await act(async () => resolve());
    expect(button.disabled).toBe(false);
  });

  it("phone list: the last entry, after «Privacy», in its own block; one sign-out on a double click", async () => {
    auth.signOut.mockResolvedValue(undefined);
    render(<SettingsSectionList />);
    const list = screen.getByTestId("settings-list");
    const button = screen.getByTestId("settings-list-sign-out");
    expect(lastControl(list)).toBe(button);
    expect(screen.getByTestId("settings-list-privacy").compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await act(async () => { fireEvent.click(button); fireEvent.click(button); });
    expect(auth.signOut).toHaveBeenCalledTimes(1);
  });

  it("a guest, or a session still loading: no «Sign out» in either", () => {
    for (const state of [{ authState: "guest", user: null }, { authState: "loading", user: null }]) {
      Object.assign(auth, state);
      render(
        <>
          <SettingsMenu active="profile" />
          <SettingsSectionList />
        </>
      );
      expect(screen.queryByTestId("settings-menu-sign-out")).toBeNull();
      expect(screen.queryByTestId("settings-list-sign-out")).toBeNull();
      cleanup();
    }
  });

  it("EN: «Sign out»", () => {
    app.lang = "en";
    render(<SettingsMenu active="privacy" />);
    expect(screen.getByTestId("settings-menu-sign-out").textContent).toBe(getDictionary("en").account.signOutBtn);
  });
});
