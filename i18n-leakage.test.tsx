import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, waitFor } from "@testing-library/react";
import { AppProvider } from "./lib/context";
import { GameProvider } from "./lib/game-context";
import { JournalProvider } from "./lib/journal/context";
import { AuthProvider } from "./lib/auth/auth-context";
import ProfilePage from "./app/profile/page";
import HomePage from "./app/page";
import QuestsPage from "./app/quests/page";
import PlansPage from "./app/plans/page";
import { AddModal } from "./components/AddModal";
import { ALLOWED_LATIN_WORDS } from "./lib/i18n/allowed-latin";
import { bundledMembershipStyles } from "./lib/billing/universe-appearance";

// Mock next/navigation (the search string can be set per test to open a profile tab)
let mockSearch = "";
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(mockSearch),
}));

function renderWithProviders(ui: React.ReactNode, lang: "ru" | "en" = "ru") {
  localStorage.setItem("ayra_lang", lang);
  return render(
    <AppProvider initialLang={lang}>
      <AuthProvider>
        <GameProvider>
          <JournalProvider>
            {ui}
          </JournalProvider>
        </GameProvider>
      </AuthProvider>
    </AppProvider>
  );
}

describe("i18n Leakage rendered page tests", () => {
  beforeEach(() => {
    localStorage.clear();
    mockSearch = "";
    const originalFetch = globalThis.fetch;
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      if (input === "/api/billing/universe/catalog") return Promise.resolve(new Response(JSON.stringify({ styles: bundledMembershipStyles }), { status: 200 }));
      return originalFetch(input, init);
    });
  });

  afterEach(() => { vi.restoreAllMocks(); });

  it("renders ProfilePage in RU (all tabs) without disallowed English words in visible text", async () => {
    const allowed = new Set([
      ...ALLOWED_LATIN_WORDS,
      "TraderOne", // Default Latin user nickname
      // Quest name from lib/quests.ts (trading term, also shown on Home)
      "Daily",
      "Bias",
    ]);

    const tabs = ["overview", "stats", "wardrobe", "achievements", "edit"];

    for (const tab of tabs) {
      mockSearch = `tab=${tab}`;

      const { container, unmount } = renderWithProviders(<ProfilePage />, "ru");
      await waitFor(() => expect(container.textContent).toContain(bundledMembershipStyles[0].names.ru));
      const clone = container.cloneNode(true) as HTMLElement;
      clone.querySelectorAll("style, script").forEach((el) => el.remove());
      // join text nodes with spaces, so neighbouring elements ("+40 XP" and a quest title) do not glue into one word
      const parts: string[] = [];
      const walker = document.createTreeWalker(clone, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) parts.push(walker.currentNode.textContent || "");
      const text = parts.join(" ");

      let cleaned = text;
      allowed.forEach((word) => {
        const regex = new RegExp(`\\b${word}\\b`, "gi");
        cleaned = cleaned.replace(regex, "");
      });

      const latinMatches = cleaned.match(/\b[A-Za-z]{2,}\b/g) || [];
      expect(latinMatches, tab).toEqual([]);
      unmount();
    }
  });

  it("renders ProfilePage in EN (all tabs) without Cyrillic characters", async () => {
    for (const tab of ["overview", "stats", "wardrobe", "achievements", "edit"]) {
      mockSearch = `tab=${tab}`;
      const { container, unmount } = renderWithProviders(<ProfilePage />, "en");
      await waitFor(() => expect(container.textContent).toContain(bundledMembershipStyles[0].names.en));
      const text = container.textContent || "";
      const cyrillicMatches = text.match(/[а-яА-ЯёЁ]/g) || [];
      expect(cyrillicMatches, tab).toEqual([]);
      unmount();
    }
  });

  it("renders HomePage, QuestsPage, PlansPage and AddModal in EN without Cyrillic", () => {
    const { container: homeContainer } = renderWithProviders(<HomePage />, "en");
    expect(homeContainer.textContent || "").not.toMatch(/[а-яА-ЯёЁ]/);

    const { container: questsContainer } = renderWithProviders(<QuestsPage />, "en");
    expect(questsContainer.textContent || "").not.toMatch(/[а-яА-ЯёЁ]/);

    const { container: plansContainer } = renderWithProviders(<PlansPage />, "en");
    expect(plansContainer.textContent || "").not.toMatch(/[а-яА-ЯёЁ]/);

    const { container: modalContainer } = renderWithProviders(<AddModal />, "en");
    expect(modalContainer.textContent || "").not.toMatch(/[а-яА-ЯёЁ]/);
  });
});
