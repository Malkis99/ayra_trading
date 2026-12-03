import { test, expect } from "@playwright/test";
import { openJournalTab } from "./helpers/forms";
import { getDemoTrades } from "../lib/journal/demo-trades";
import type { Trade } from "../lib/journal/types";

const NOW = "2026-11-29T12:00:00Z";
test.use({ timezoneId: "UTC" });

test.describe("T6b Journal Dashboard, Calendar & Reports E2E Flow", () => {
  test.beforeEach(async ({ page }) => {
    await page.clock.setFixedTime(new Date(NOW));
    await page.goto("/");
    await page.evaluate(() => localStorage.clear());
    await page.evaluate(() => {
      const state = {
        name: "TestTrader",
        level: 1,
        xp: 0,
        coins: 0,
        createdAt: "2026-10-05",
        completedQuestsToday: {},
        lastQuestDate: "2026-10-05",
        onboarding: { status: "done", step: 5, subStep: 0, answers: {} },
        profile: {
          appearance: {
            skinTone: "skin_fair",
            hairstyle: "hair_buzz",
            hairColor: "hair_black",
            outfit: "outfit_obsidian",
          },
          minorMode: false,
          timezone: "UTC",
        },
      };
      localStorage.setItem("ayra_demo_v1", JSON.stringify(state));
      localStorage.setItem(
        "ayra_journal_v1",
        JSON.stringify({
          schemaVersion: 1,
          accounts: [
            {
              id: "acc_real_1",
              name: "Main USD",
              type: "personal",
              currency: "USD",
              startBalance: 10000,
              platform: "manual",
              createdAt: "2026-10-05T00:00:00.000Z",
            },
          ],
          trades: [],
        })
      );
    });
    await page.goto("/journal?tab=trades");
  });

  test("Dashboard demo mode -> KPI & Equity Curve -> Calendar Month -> Reports Slices & Matrix -> Exit Demo -> Add Real Trade", async ({
    page,
  }) => {
    // 1. Enable Demo Mode from empty state
    await openJournalTab(page, "Дешборд");
    await expect(page.locator("button:has-text('Показать пример')")).toBeVisible();
    await page.click("button:has-text('Показать пример')");

    // Verify Demo Banner & KPI Cards
    await expect(page.locator("text=Демо-данные (только просмотр)")).toBeVisible();
    await expect(page.locator("text=Накопленный результат")).toBeVisible();

    // Dashboard has its own metrics; the shared strip and its switch no longer exist.
    const demo = getDemoTrades(new Date(NOW));
    const recent = demo.filter(trade => Date.parse(NOW) - Date.parse(trade.closedAt!) <= 30 * 86400000);
    const sumR = (trades: typeof demo) => Number(trades.reduce((sum, trade) => sum + trade.rMultiple!, 0).toFixed(2));
    await expect(page.getByTestId("dashboard-value-result")).toHaveText(`+${sumR(recent).toFixed(2)} R`);
    await expect(page.getByTestId("journal-kpis")).toHaveCount(0);

    // Always open a populated calendar day and verify its actual result.
    const date = demo[demo.length - 1].closedAt!.slice(0, 10);
    const dayTrades = demo.filter(trade => trade.closedAt!.startsWith(date));
    const monthTrades = demo.filter(trade => trade.closedAt!.startsWith("2026-11"));
    await expect(page.getByText("Итог месяца", { exact: true }).locator("..").locator("b")).toHaveText(`+${sumR(monthTrades).toFixed(2)} R`);
    await page.getByRole("button", { name: new RegExp(`^${date}:`) }).click();
    const dayModal = page.getByTestId("day-trades-modal");
    await expect(dayModal).toBeVisible();
    await expect(dayModal).toContainText(`+${sumR(dayTrades).toFixed(2)} R`);
    await expect(dayModal).toContainText(dayTrades[0].instrument);
    await dayModal.getByRole("button", { name: "Отмена", exact: true }).click();
    await expect(dayModal).toBeHidden();

    // 4. Reports Tab & Process x Outcome Matrix
    await openJournalTab(page, "Отчёты");
    // Match the Dashboard's 30-day slice explicitly; Reports now defaults to all history.
    const reportsPeriod = page.getByLabel("Период", { exact: true });
    await expect(reportsPeriod).toHaveValue("all");
    await reportsPeriod.selectOption("30d");
    await page.getByTestId("reports-section-process").click();
    await expect(page.locator("text=Матрица «Процесс × Результат»")).toBeVisible();
    await expect(page.locator("text=Правильно")).toBeVisible();

    // The same financial slice now lives in Date & Time → Sessions.
    await page.getByTestId("reports-section-time").click();
    await expect(reportsPeriod).toHaveValue("30d");
    await page.getByRole("button", {name: "Сессии", exact: true}).click();
    await expect(page.getByTestId("reports-table")).toBeVisible();
    const londonR = sumR(recent.filter(trade => trade.session === "london"));
    const london = page.getByTestId("reports-table").getByRole("row").filter({ has: page.getByRole("cell", { name: /^Лондон(?:\s|$)/ }) });
    await expect(london.locator('[data-report="totalR"]')).toHaveText(`${londonR > 0 ? "+" : ""}${londonR.toFixed(2)} R`);

    // 5. Exit Demo Mode
    await openJournalTab(page, "Дешборд");
    await page.click("button:has-text('Выйти из примера')");
    await expect(page.locator("text=Демо-данные (только просмотр)")).not.toBeVisible();

    // 6. Add real trade and verify it appears in Dashboard and Calendar
    await page.click("button:has-text('Добавить сделку')");
    await page.fill("input[placeholder='XAUUSD, EURUSD...']", "XAUUSD");
    await page.fill("input[placeholder='150 / -50']", "500");
    await page.fill("input[placeholder='2.5 / -1']", "2.5");
    await page.click("button:has-text('Сохранить сделку')");

    // Verify trade appears in Dashboard recent trades
    await expect(page.locator("text=XAUUSD").first()).toBeVisible();
    await expect(page.getByTestId("dashboard-value-result")).toHaveText("+2.50 R");

    // Units are still configurable in Settings → Journal. The same real test trade must retain its values.
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!).trades);
    // The existing repository stamps legacy row schema versions on its next write.
    // Compare every trade field except that migration marker, including all financial values and timestamps.
    const tradeValues = (trades: Trade[]) => trades.map(({ schemaVersion: _schemaVersion, ...trade }) => trade);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ instrument: "XAUUSD", pnlMoney: 500, rMultiple: 2.5 });
    for (const [label, value, expected] of [["$", "money", /\+500,00\s\$/], ["%", "percent", "+5.00%"], ["R", "R", "+2.50 R"]] as const) {
      await page.goto("/settings/journal");
      const units = page.getByTestId("journal-settings-unit");
      await units.getByRole("radio", { name: label, exact: true }).click();
      await expect(units.getByRole("radio", { name: label, exact: true })).toHaveAttribute("aria-checked", "true");
      await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!).preferences?.defaultUnit)).toBe(value);
      await page.goto("/journal?tab=dashboard");
      await expect(page.getByTestId("dashboard-value-result")).toHaveText(expected);
      expect(tradeValues(await page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!).trades))).toEqual(tradeValues(stored));
    }
  });
});
