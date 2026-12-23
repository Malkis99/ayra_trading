import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { openJournalTab, pickOption } from "./helpers/forms";

test.describe("T6a Journal v1 E2E Flow", () => {
  test.beforeEach(async ({ page }) => {
    // Clear localStorage before test
    await page.goto("/");
    await page.evaluate(() => localStorage.clear());
    // Seed basic onboarding done state so page loads directly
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
    });
    await page.goto("/journal?tab=trades");
  });

  test("Create account -> Add trade -> Verify money/R persistence -> Edit -> Export JSON -> Delete", async ({
    page,
  }) => {
    // 1. Go to Accounts tab and create account
    await openJournalTab(page, "Счета");
    await page.click("button:has-text('Добавить счёт')");

    await page.fill("input[placeholder='Основной счёт']", "Prop Challenge");
    await pickOption(page, "account-type-select", "Проп");
    await pickOption(page, "account-currency-select", "USD");
    await page.fill("input[placeholder='10000']", "50000");
    await page.click("button[type='submit']:has-text('Сохранить')");

    await expect(page.locator("text=Prop Challenge").first()).toBeVisible();

    // 2. Go to Trades tab and add trade
    await openJournalTab(page, "Сделки");
    await page.click("button:has-text('Добавить сделку')");

    // Fill trade form
    await page.fill("input[placeholder='XAUUSD, EURUSD...']", "XAUUSD");
    await page.fill("input[placeholder='150 / -50']", "300");
    await page.fill("input[placeholder='2.5 / -1']", "3");

    await page.click("button:has-text('Сохранить сделку')");

    // Dedicated columns show the same trade in money and R without the removed global switch.
    const table = page.getByTestId("trades-table");
    const trade = table.locator("tbody tr[data-trade-id]");
    await expect(trade).toHaveCount(1);
    await expect(trade.locator('[data-column="instrument"]')).toContainText("XAUUSD");
    await expect(trade.locator('[data-column="pnl"]')).toHaveText(/\+300\s\$/);
    await expect(trade.locator('[data-column="realizedR"]')).toHaveText("+3.00 R");
    await expect(trade.locator('[data-column="returnPercent"]')).toHaveText("—");

    // 4. Reload page and check persistence
    await page.reload();
    await openJournalTab(page, "Сделки");
    await expect(page.locator("text=XAUUSD").first()).toBeVisible();

    // Reload must preserve both financial values, not just the symbol.
    await expect(trade.locator('[data-column="pnl"]')).toHaveText(/\+300\s\$/);
    await expect(trade.locator('[data-column="realizedR"]')).toHaveText("+3.00 R");

    // 6. Open trade card, edit and save
    await page.click("tr:has-text('XAUUSD')");
    await page.click("button:has-text('Редактировать')");
    // the form appears empty and takes the saved trade a moment later: text typed in between joined it («XAUUSDNAS100»)
    await expect(page.locator("input[placeholder='XAUUSD, EURUSD...']")).toHaveValue("XAUUSD");
    await page.fill("input[placeholder='XAUUSD, EURUSD...']", "NAS100");
    await page.click("button:has-text('Сохранить сделку')");

    await expect(trade.locator('[data-column="instrument"]')).toContainText("NAS100");
    await expect(trade.locator('[data-column="pnl"]')).toHaveText(/\+300\s\$/);
    await expect(trade.locator('[data-column="realizedR"]')).toHaveText("+3.00 R");

    // Verify the actual export before deletion, including the unchanged net PnL and stored R.
    await page.getByTestId("journal-export").click();
    const exporting = page.getByTestId("export-dialog");
    await exporting.getByRole("radio", { name: "JSON AYRA", exact: true }).click();
    const [download] = await Promise.all([page.waitForEvent("download"), exporting.getByTestId("export-download").click()]);
    const payload = JSON.parse(fs.readFileSync((await download.path())!, "utf8"));
    expect(payload).toMatchObject({ app: "ayra", kind: "trades", exportVersion: "1.3" });
    expect(payload.trades).toHaveLength(1);
    expect(payload.trades[0]).toMatchObject({ instrument: "NAS100", pnlMoney: 300, rMultiple: 3 });
    expect(payload.accounts).toHaveLength(1);
    expect(payload.accounts[0]).toMatchObject({ name: "Prop Challenge", currency: "USD", startBalance: 50000 });

    // 7. Delete trade with confirmation
    await page.click("tr:has-text('NAS100')");
    await page.click("button:has-text('Удалить')");
    await expect(page.locator("text=Удалить сделку?")).toBeVisible();
    await page.getByTestId("trade-quick-view").getByRole("alert").getByRole("button", { name: "Удалить", exact: true }).click();

    await expect(page.locator("text=NAS100")).not.toBeVisible();
    await page.reload();
    await expect(table.locator("tbody tr[data-trade-id]")).toHaveCount(0);
    await expect(page.locator("text=NAS100")).not.toBeVisible();
  });
});
