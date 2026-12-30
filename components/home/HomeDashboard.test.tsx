import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getDictionary } from "@/lib/i18n";
import { INITIAL_GAME_STATE } from "@/lib/game";
import { HomeDashboard } from "./HomeDashboard";

const dict = getDictionary("ru");
const addTrade = vi.fn();
const push = vi.fn();
const completeQuest = vi.fn(() => ({ completed: false }));
let primary: string | null = "p";
vi.mock("@/lib/context", () => {
  const use = () => ({ dict, lang: "ru", setAddTradeModalOpen: addTrade, showToast: vi.fn() });
  return { useApp: use, useOptionalApp: use };
});
vi.mock("@/lib/auth/auth-context", () => ({ useAuth: () => ({ isGuest: true, isPublicVisitor: false }) }));
vi.mock("@/lib/game-context", () => ({
  useGame: () => ({
    gameState: { ...INITIAL_GAME_STATE, name: "Mira" },
    gameDay: "2026-12-30", completeQuest, claimDailyReward: vi.fn(), dismissLegacyBanner: vi.fn(),
  }),
}));
vi.mock("@/lib/journal/context", () => ({
  useJournal: () => ({
    accounts: [{ type: "prop", name: "Funded Account", id: "p", initialBalance: 10000,
      propRules: { startedAt: "2026-12-01", phaseLabel: "Evaluation" } }],
    trades: [], primaryPropAccountId: primary, getTradingPlan: () => undefined,
  }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/components/Character", () => ({ Character: () => <div data-character /> }));
vi.mock("@/components/GuestBanner", () => ({ GuestBanner: () => null }));
vi.mock("@/components/market/TodayImportant", () => ({ TodayImportant: () => <div data-testid="today-important" /> }));
vi.mock("@/lib/quests-view", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/quests-view")>(),
  todaysQuests: () => ({ core: [
    { id: "q_tradelog", title: "Journal", category: "journal", xpReward: 40 },
    { id: "manual", title: "Reflect", category: "journal", xpReward: 12 },
  ] }),
}));
vi.mock("@/components/quests/quest-text", () => ({
  questShortTitle: (_d: unknown, _l: string, q: { title: string }) => q.title,
}));

afterEach(() => { cleanup(); vi.clearAllMocks(); primary = "p"; });

describe("HomeDashboard", () => {
  it("shows one personal heading and opens the trade form", () => {
    render(<HomeDashboard />);
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.textContent).toBe("Mira");
    const button = screen.getByRole("button", { name: dict.home.quickActions.addTrade });
    fireEvent.click(button);
    expect(addTrade).toHaveBeenCalledWith(true);
    expect(screen.getByTestId("today-important")).toBeTruthy();
    expect(screen.queryByText(/ДЕМО|Демо-данные для примера/)).toBeNull();
  });
  it("routes journal missions and completes self-reported quests", () => {
    render(<HomeDashboard />);
    fireEvent.click(screen.getByRole("button", { name: /Journal.*\+40 XP · \+10 Coins/ }));
    expect(push).toHaveBeenCalledWith("/quests");
    expect(completeQuest).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Reflect/ }));
    expect(completeQuest).toHaveBeenCalledWith("manual", "Reflect", "journal", 12);
  });
  it("shows one character, topic and the selected account", () => {
    const { container } = render(<main><HomeDashboard /></main>);
    expect(container.querySelectorAll("main [data-character]")).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Твой персонаж" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 4, name: "Тема дня" })).toBeTruthy();
    expect(screen.getByText(/Funded Account/)).toBeTruthy();
  });
  it("prompts for an account when selection is explicitly cleared", () => {
    primary = null;
    render(<HomeDashboard />);
    expect(screen.getByText(dict.journal.propRules.noPrimarySelectedBanner)).toBeTruthy();
  });
});
