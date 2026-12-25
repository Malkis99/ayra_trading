import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getDictionary } from "@/lib/i18n";
import { INITIAL_GAME_STATE } from "@/lib/game";
import { Sidebar } from "./Sidebar";

const nav = vi.hoisted(() => ({ pathname: "/journal" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname, useRouter: () => ({ push: vi.fn() }) }));
const app = vi.hoisted(() => ({ lang: "ru" as "ru" | "en" }));
vi.mock("@/lib/context", async () => {
  const { getDictionary: dictOf } = await import("@/lib/i18n");
  const use = () => ({ dict: dictOf(app.lang), lang: app.lang });
  return { useApp: use, useOptionalApp: use };
});
vi.mock("@/lib/game-context", () => ({ useGame: () => ({ gameState: INITIAL_GAME_STATE }) }));
const auth = vi.hoisted(() => ({
  authState: "authenticated" as string,
  user: { id: "u1", email: "a@b.co" } as { id: string; email: string } | null,
  isGuest: false,
  isPublicVisitor: false,
  signOut: vi.fn(),
}));
vi.mock("@/lib/auth/auth-context", () => ({ useAuth: () => auth }));

beforeEach(() => {
  Object.assign(auth, { authState: "authenticated", user: { id: "u1", email: "a@b.co" }, isGuest: false, isPublicVisitor: false });
  auth.signOut.mockReset();
  nav.pathname = "/journal";
  app.lang = "ru";
});
afterEach(cleanup);

const ru = getDictionary("ru");

describe("the way back to the Universe", () => {
  it("is a link of its own after the sections of the site, for visitors too", () => {
    for (const isPublicVisitor of [false, true]) {
      Object.assign(auth, { isPublicVisitor });
      render(<Sidebar />);
      const back = screen.getByRole("link", { name: ru.universe.back });
      expect(back.getAttribute("href")).toBe("/universe?from=trading");
      expect(back.closest("nav")).toBeNull();
      expect(screen.getByRole("link", { name: ru.nav.academy }).compareDocumentPosition(back) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      cleanup();
    }
  });
});

describe("SETTINGS 2.0: «Sign out» at the bottom of the app sidebar (wide screens)", () => {
  it("signed in: the last item, below Settings and Help, under a thin line; one sign-out on a double click", async () => {
    let resolve!: () => void;
    auth.signOut.mockReturnValue(new Promise<void>((r) => { resolve = r; }));
    render(<Sidebar />);
    const button = screen.getByTestId("sidebar-sign-out") as HTMLButtonElement;
    expect(button.textContent).toBe(ru.account.signOutBtn);
    const help = screen.getByRole("link", { name: ru.nav.help });
    expect(screen.getByRole("link", { name: ru.nav.settings }).compareDocumentPosition(help) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(help.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const all = Array.from(document.querySelectorAll("aside a, aside button"));
    expect(all[all.length - 1]).toBe(button);
    expect(button.parentElement?.className).toContain("border-t");
    await act(async () => { fireEvent.click(button); fireEvent.click(button); });
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect(button.disabled).toBe(true);
    await act(async () => resolve());
    expect(button.disabled).toBe(false);
  });

  it("a guest, a public visitor or a session still loading: no «Sign out»", () => {
    for (const state of [
      { authState: "guest", user: null, isGuest: true },
      { authState: "guest", user: null, isPublicVisitor: true },
      { authState: "loading", user: null },
    ]) {
      Object.assign(auth, state);
      render(<Sidebar />);
      expect(screen.queryByTestId("sidebar-sign-out")).toBeNull();
      cleanup();
    }
  });

  it("EN: «Sign out»; Settings marked current on a settings page", () => {
    nav.pathname = "/settings/account";
    app.lang = "en";
    render(<Sidebar />);
    expect(screen.getByTestId("sidebar-sign-out").textContent).toBe("Sign out");
    expect(screen.getByRole("link", { name: "Settings" }).getAttribute("aria-current")).toBe("page");
  });
});
