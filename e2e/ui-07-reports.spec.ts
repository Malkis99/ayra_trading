import { expect, test } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";

for (const lang of ["ru", "en"] as const) {
  test(`UI-07 ${lang}: summary, coverage and independent backtest panel`, async ({ page }) => {
    const d = lang === "ru" ? ru : en;
    const t = d.journal.reports2;
    await seedJournalV2(page, lang);
    await page.setViewportSize({ width: 320, height: 520 });
    await page.goto("/journal?tab=reports");
    const summary = page.getByTestId("reports-summary");
    const recovery = summary.getByRole("button", { name: new RegExp(t.recovery) });
    await expect(recovery).toBeHidden();
    await summary.locator("summary").click();
    await expect(recovery).toBeVisible();
    await page.getByLabel(t.unit, { exact: true }).selectOption("money");
    const warning = page.getByText(d.journal.dashboardFinance.mixed, { exact: false });
    await expect(warning).toContainText(t.coverage);
    await page.getByTestId("reports-section-backtests").click();
    await expect(warning).toBeHidden();
    await expect(page.getByText(t.emptyBacktests, { exact: true })).toBeVisible();
  });

  test(`UI-07 ${lang}: delete confirmation actions fit a short mobile dialog`, async ({ page }) => {
    await seedJournalV2(page, lang);
    await page.setViewportSize({ width: 320, height: 520 });
    await page.goto("/journal?tab=notes");
    await page.getByTestId("backtest-add").waitFor();
    await page.evaluate(() => {
      const journal = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
      journal.notes = [{ id: "review", templateKey: "backtest", title: "EURUSD H1",
        createdAt: "2026-01-05T12:00:00Z", updatedAt: "2026-01-05T12:00:00Z",
        body: "Synthetic historical observations for a manual study.",
        tags: [], pinned: false, backtest: { instrument: "EURUSD", setup: "LongSetup".repeat(6),
          timeframe: "H1", periodFrom: "2026-01-01", periodTo: "2026-01-04",
          wins: 6, losses: 4, breakeven: 0, setups: 10 } }];
      localStorage.setItem("ayra_journal_v1", JSON.stringify(journal));
    });
    await page.reload();
    await page.getByTestId("backtest-card").click();
    await page.getByTestId("backtest-delete").click();
    const footer = page.getByTestId("backtest-save").locator("../../..");
    const buttons = footer.getByRole("button");
    await expect(buttons).toHaveCount(4);
    for (const button of await buttons.all()) {
      await expect(button).toBeInViewport({ ratio: 1 });
      await button.click({ trial: true });
    }
    expect(await footer.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  });
}

test("long saved R values stay inside the mobile chart", async ({ page }) => {
  await seedJournalV2(page, "en");
  await page.setViewportSize({ width: 320, height: 520 });
  await page.goto("/journal?tab=reports");
  await page.getByTestId("reports-metric-net").waitFor();
  await page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
    for (const trade of data.trades) trade.rMultiple = 12345678901234.56;
    localStorage.setItem("ayra_journal_v1", JSON.stringify(data));
  });
  await page.reload();
  const bars = page.getByRole("heading", { name: en.journal.reports2.daily, exact: true })
    .locator("..").getByRole("button").locator("strong");
  await expect(bars.first()).toBeVisible();
  for (const value of await bars.all()) {
    await expect(value).toContainText("R");
    expect(await value.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  }
});
