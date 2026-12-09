import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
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
vi.mock("@/lib/auth/auth-context", () => ({
  useAuth: () => ({ authState: "authenticated", user: { id: "u1", email: "a@b.co" }, isGuest: false, isPublicVisitor: false, signOut: vi.fn() }),
}));

beforeEach(() => {
  nav.pathname = "/journal";
  app.lang = "ru";
});
afterEach(cleanup);

describe("SETTINGS 2.0: the app sidebar", () => {
  it("has no «Sign out» (it lives at the end of the settings navigation)", () => {
    render(<Sidebar />);
    expect(screen.queryByRole("button", { name: "Выйти" })).toBeNull();
    expect(document.querySelector("[data-testid='sidebar-sign-out']")).toBeNull();
  });

  it("Settings is marked current on any settings page; Help on help; EN text", () => {
    nav.pathname = "/settings/account";
    app.lang = "en";
    render(<Sidebar />);
    expect(screen.getByRole("link", { name: "Settings" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByRole("link", { name: "Help" }).getAttribute("aria-current")).toBeNull();
  });
});
