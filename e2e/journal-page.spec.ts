import { test, expect, type Page } from "@playwright/test";
import { openJournalTab } from "./helpers/forms";

// Today/yesterday trades are created in the browser so dates match the app's local day.
async function seed(page: Page) {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("e2e_seeded")) return;
    sessionStorage.setItem("e2e_seeded", "1");
    localStorage.clear();
    localStorage.setItem("ayra_guest_dismissed", "1");
    const pad = (n: number) => String(n).padStart(2, "0");
    const now = new Date();
    const at = (daysAgo: number, h: number) => {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, h, 15);
      return d.toISOString();
    };
    const todayKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    localStorage.setItem(
      "ayra_demo_v1",
      JSON.stringify({ name: "TraderOne", onboarding: { status: "done", step: 5, answers: { nickname: "TraderOne" } }, profile: { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } })
    );
    const base = { status: "closed", emotions: [], verification: "unverified", source: "manual", schemaVersion: 3 };
    const mk = (id: string, instrument: string, direction: string, r: number, openedAt: string, extra: Record<string, unknown> = {}) => ({
      ...base,
      id,
      accountId: "acc_main",
      instrument,
      direction,
      rMultiple: r,
      pnlMoney: r * 100,
      result: r > 0 ? "win" : r < 0 ? "loss" : "breakeven",
      mistakes: [],
      openedAt,
      closedAt: openedAt,
      createdAt: openedAt,
      updatedAt: openedAt,
      ...extra,
    });
    localStorage.setItem(
      "ayra_journal_v1",
      JSON.stringify({
        schemaVersion: 5,
        accounts: [{ id: "acc_main", name: "Main", type: "personal", currency: "USD", platform: "manual", createdAt: "2026-01-01T00:00:00.000Z" }],
        trades: [
          mk("t1", "XAUUSD", "long", 2, at(0, 9), { processScore: 90 }),
          mk("t2", "EURUSD", "short", -1.5, at(0, 11), { mistakes: ["fomo"], processScore: 40 }),
          mk("t3", "NAS100", "long", 1, at(1, 10)),
        ],
        strategies: [],
        plans: [
          {
            date: todayKey,
            bias: [{ instrument: "XAUUSD", direction: "bullish" }],
            levels: [],
            events: [],
            limits: { maxDailyLoss: { type: "r", value: 3 } },
            checklist: [{ key: "bias_defined", done: false }],
            createdAt: now.toISOString(),
            updatedAt: now.toISOString(),
          },
        ],
      })
    );
  });
}

test.describe("Journal page", () => {
  test.use({ reducedMotion: "reduce" });

  test("dashboard first, compact day summary, plan/checklist editing and risk remain in Daily Plan", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seed(page);
    await page.goto("/journal");

    await expect(page.getByRole("tab", { name: "Дешборд" })).toHaveAttribute("aria-selected", "true");

    await expect(page.getByTestId("journal-kpis")).toHaveCount(0);

    const today = page.getByTestId("today-panel");
    await expect(today.getByRole("heading", { name: "Чек-лист дня", exact: true })).toBeVisible();
    await expect(today.getByRole("checkbox", { name: "Определил направление рынка" })).not.toBeChecked();
    await expect(today.getByTestId("daily-risk")).toHaveText("3 R");
    await today.getByRole("button", { name: "Открыть план", exact: true }).click();
    await expect(page.locator("#plan-limits").getByRole("spinbutton", { name: "Макс. убыток за день" })).toHaveValue("3");
    const check = page.locator("#plan-checklist").getByRole("checkbox", { name: "Определил направление рынка" });
    await check.check();
    await expect(page.getByTestId("plan-save-status")).toContainText("Сохранено");
    await page.reload();
    await expect(check).toBeChecked();
    await page.goto("/journal"); await expect(page.getByTestId("today-panel").getByRole("checkbox", { name: "Определил направление рынка" })).toBeChecked();
  });

  test("table: grouped by day, filter chips, sorting, real day view, quick view drawer", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seed(page);
    await page.goto("/journal?tab=trades");
    const table = page.getByTestId("trades-table");
    await expect(table.locator("tbody")).toHaveCount(2); // today, yesterday
    await expect(table.locator("tbody").first().locator("tr")).toHaveCount(3); // day header + 2 trades

    await page.getByTestId("filter-result").click();
    await page.getByRole("listbox").getByRole("option", { name: "Победа" }).click();
    await expect(table.locator("tbody tr:not(:has(th))")).toHaveCount(2);
    await expect(page.getByTestId("filter-result")).toContainText("Результат: Победа");
    await page.getByRole("button", { name: "Сбросить фильтр «Результат»" }).click();
    await expect(table.locator("tbody tr:not(:has(th))")).toHaveCount(3);

    await table.locator("thead").getByRole("button", { name: "Результат" }).click(); // sort by result, desc
    const firstRow = table.locator("tbody tr:not(:has(th))").first();
    await expect(firstRow).toContainText("XAUUSD");

    await table.getByRole("radio", { name: "По дням" }).click();
    await page.reload();
    await expect(page.getByTestId("trades-table").getByRole("radio", { name: "По дням" })).toHaveAttribute("aria-checked", "true");

    await page.getByTestId("trades-table").getByRole("radio", { name: "Список", exact: true }).click();
    await page.getByTestId("trades-table").locator("tr", { hasText: "EURUSD" }).click();
    const view = page.getByTestId("trade-quick-view");
    await expect(view.getByRole("heading", { name: "Карточка сделки" })).toBeVisible();
    await expect(view).toContainText("FOMO");
    await page.keyboard.press("Escape");
    await expect(view).toBeHidden();
  });

  test("analytics: metrics with explanations, equity, calendar, breakdowns and matrix", async ({ page }) => {
    // All intraday fixture trades must already be closed, not future observations.
    await page.clock.setFixedTime(new Date(new Date().setUTCHours(18, 0, 0, 0)));
    await page.setViewportSize({ width: 1440, height: 900 });
    await seed(page);
    await page.goto("/journal?tab=analytics");
    await expect(page.locator('[data-metric="result"]')).toContainText("+1.50 R");
    await page.getByRole("button", { name: "Что означает «Profit Factor»" }).click();
    await expect(page.getByRole("dialog", { name: "Profit Factor" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator("text=Накопленный результат")).toBeVisible();
    await expect(page.locator("text=Итог месяца")).toBeVisible();
    await page.getByText("Дополнительный анализ", { exact: true }).click();
    await expect(page.getByTestId("slice-mistake")).toContainText("FOMO");
    await expect(page.getByTestId("slice-mistake")).toContainText("Без ошибок");
    await expect(page.getByTestId("process-matrix")).toContainText("Правильно");
  });

  test("tabs keep the chosen section in the URL (?tab=)", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seed(page);
    await page.goto("/journal?tab=trades");
    await openJournalTab(page, "Счета");
    await expect(page.getByRole("tab", { name: /Счета/ })).toHaveAttribute("aria-selected", "true");
    expect(new URL(page.url()).searchParams.get("tab")).toBe("accounts");
    await page.goto("/journal?tab=strategies");
    await expect(page.getByRole("tab", { name: /Стратегии/ })).toHaveAttribute("aria-selected", "true");
  });

  test("360px: Today stays on Dashboard, trade cards have no horizontal scroll", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await seed(page);
    await page.goto("/journal?tab=trades");
    await expect(page.getByTestId("today-panel")).toHaveCount(0);
    await expect(page.getByTestId("trades-table").locator("table")).toBeHidden();
    await expect(page.getByTestId("trades-table").getByRole("button", { name: /XAUUSD/ })).toBeVisible();
    const overflow = await page.evaluate(() => {
      const main = document.querySelector("main")!;
      return Math.max(document.documentElement.scrollWidth - window.innerWidth, main.scrollWidth - main.clientWidth);
    });
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
