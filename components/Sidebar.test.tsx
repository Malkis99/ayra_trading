import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getDictionary } from "@/lib/i18n";
import { INITIAL_GAME_STATE } from "@/lib/game";
import { Sidebar } from "./Sidebar";

const nav = vi.hoisted(() => ({ pathname: "/journal" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));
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

describe("SETTINGS 2.0: «Sign out» at the bottom of the sidebar", () => {
  it("signed in: the last control, below Settings and Help, with the usual sign-out", async () => {
    let resolve!: () => void;
    auth.signOut.mockReturnValue(new Promise<void>((r) => { resolve = r; }));
    render(<Sidebar />);
    const button = screen.getByTestId("sidebar-sign-out");
    expect(button.textContent).toBe(ru.account.signOutBtn);
    // order: … Settings, Help, then Sign out — nothing after it
    const settings = screen.getByRole("link", { name: ru.nav.settings });
    const help = screen.getByRole("link", { name: ru.nav.help });
    expect(settings.compareDocumentPosition(help) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(help.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const all = Array.from(document.querySelectorAll("aside a, aside button"));
    expect(all[all.length - 1]).toBe(button);
    // a double click signs out once
    await act(async () => { fireEvent.click(button); fireEvent.click(button); });
    expect(auth.signOut).toHaveBeenCalledTimes(1);
    expect((button as HTMLButtonElement).disabled).toBe(true);
    await act(async () => resolve());
    expect((button as HTMLButtonElement).disabled).toBe(false);
  });

  it("a guest or a public visitor: no «Sign out»", () => {
    Object.assign(auth, { authState: "guest", user: null, isGuest: true });
    render(<Sidebar />);
    expect(screen.queryByTestId("sidebar-sign-out")).toBeNull();
    cleanup();
    Object.assign(auth, { isGuest: false, isPublicVisitor: true });
    render(<Sidebar />);
    expect(screen.queryByTestId("sidebar-sign-out")).toBeNull();
  });

  it("still loading the session: no «Sign out» yet", () => {
    Object.assign(auth, { authState: "loading", user: null });
    render(<Sidebar />);
    expect(screen.queryByTestId("sidebar-sign-out")).toBeNull();
  });

  it("Settings is marked current on any settings page; EN text", () => {
    nav.pathname = "/settings/account";
    app.lang = "en";
    render(<Sidebar />);
    expect(screen.getByRole("link", { name: "Settings" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByTestId("sidebar-sign-out").textContent).toBe(getDictionary("en").account.signOutBtn);
  });
});
