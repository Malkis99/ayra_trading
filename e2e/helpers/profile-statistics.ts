import type { Page } from "@playwright/test";
import { seedJournalV2 } from "./journal-v2";

export const STATISTICS_NOW = "2026-12-05T12:00:00Z";
/** Isolated fixtures only; dates and values are independently asserted by the Statistics tests. */
export async function seedStatistics(page: Page, lang: "ru" | "en") {
  await page.clock.setFixedTime(new Date(STATISTICS_NOW));
  await seedJournalV2(page, lang);
  await page.addInitScript(() => {
    if (sessionStorage.getItem("statistics-seeded")) return;
    sessionStorage.setItem("statistics-seeded", "1");
    const game = JSON.parse(localStorage.getItem("ayra_demo_v1")!);
    game.name = "LongTraderName_Statistics"; game.level = 2; game.xp = 35; game.coins = 107;
    game.createdAt = "2026-10-01"; game.lastQuestDate = "2026-12-05";
    game.dailyStats = {
      "2026-12-04": { totalQuestsCompleted: 2, xpGained: 40, coinsGained: 0, questsCompleted: {}, questsSkipped: 0, questsReplaced: 0, isRestDay: false, shieldUsed: false, rewardsClaimed: 0 },
      "2026-11-01": { totalQuestsCompleted: 3, xpGained: 60, coinsGained: 0, questsCompleted: {}, questsSkipped: 0, questsReplaced: 0, isRestDay: false, shieldUsed: false, rewardsClaimed: 0 },
    };
    localStorage.setItem("ayra_demo_v1", JSON.stringify(game));
    const journal = JSON.parse(localStorage.getItem("ayra_journal_v1")!), base = journal.trades[0];
    const extra = (id: string, at: string, more = {}) => ({ ...base, id, openedAt: at, closedAt: at, createdAt: at, updatedAt: at, processScore: undefined, ...more });
    journal.trades.push(extra("old", "2001-01-01T10:00:00Z", { rMultiple: 10, pnlMoney: 1000 }),
      extra("unknown", "2026-12-04T10:00:00Z", { rMultiple: undefined, pnlMoney: 12 }),
      extra("open", "2026-12-05T10:00:00Z", { status: "open", closedAt: undefined, rMultiple: undefined, result: undefined }),
      extra("future", "2027-01-01T10:00:00Z", { rMultiple: 99 }),
      extra("deleted", "2026-12-04T10:00:00Z", { deletedAt: "2026-12-04T12:00:00Z", rMultiple: 99 }));
    journal.plans = [{ date: "2026-12-04", bias: [], levels: [], events: [], checklist: [], limits: {}, firstSavedAt: "2026-12-04T09:00:00Z", createdAt: "2026-12-04T09:00:00Z", updatedAt: "2026-12-04T11:00:00Z", review: { rating: 0, followedPlan: "yes", emotions: [], completedAt: "2026-12-04T11:00:00Z" } }];
    localStorage.setItem("ayra_journal_v1", JSON.stringify(journal));
  });
}
