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
const trades: { status: string; openedAt: string; closedAt: string; result: string; rMultiple: number }[] = [];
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
    trades, primaryPropAccountId: primary, getTradingPlan: () => undefined,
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

afterEach(() => { cleanup(); trades.length = 0; vi.useRealTimers(); vi.clearAllMocks(); primary = "p"; });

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

describe("Home dashboard data boundaries", () => {
  it("counts only closed trades within the last seven days, including both boundaries", () => {
    const now = Date.parse("2026-12-30T12:00:00Z");
    vi.useFakeTimers();
    vi.setSystemTime(now);
    function trade(offset: number, r: number, status = "closed") {
      const date = new Date(now + offset).toISOString();
      trades.push({ status, openedAt: date, closedAt: date, result: r > 0 ? "win" : "loss", rMultiple: r });
    }
    const day = 86400000;
    trade(-day, 2);
    trade(day, -9);
    trade(-9 * day, 20);
    trade(-day, -4, "open");
    trade(-7 * day, 1);
    trade(0, 3);
    trade(-7 * day - 1, -1);
    trade(1, -8);
    render(<HomeDashboard />);
    expect(screen.getByText("+6.00 R")).toBeTruthy();
    expect(screen.getByText(dict.profile.overviewV2.winRate).parentElement?.textContent).toContain("100%");
    expect(screen.getByText(dict.journal.tradesWord).parentElement?.textContent).toContain("3");
  });

  it("does not invent a checklist or trades when there is no data", () => {
    render(<HomeDashboard />);
    expect(screen.getByText(dict.journal.tradingPlan.checklistTitle).parentElement?.textContent).toContain("—");
    expect(screen.getByText(dict.home.journalBlock.desc)).toBeTruthy();
  });
});
