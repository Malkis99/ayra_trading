import { test, expect } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";
import { mkdirSync } from "node:fs";

for (const [lang, width] of [["ru", 390], ["en", 1440]] as const) {
  test(`Reports ${lang}: all history by default and reset, manual period survives every section`, async ({ page }) => {
    const d = lang === "ru" ? ru : en, t = d.journal.reports2;
    await page.clock.setFixedTime(new Date("2026-12-01T12:00:00Z"));
    await seedJournalV2(page, lang);
    await page.addInitScript(() => {
      if (sessionStorage.getItem("reports-history-seeded")) return;
      sessionStorage.setItem("reports-history-seeded", "1");
      const journal = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
      Object.assign(journal.trades[3], { openedAt: "2020-01-01T10:00:00Z", closedAt: "2020-01-01T11:00:00Z", strategyId: "strategy", strategyVersion: 2 });
      journal.trades[0].strategyVersion = 1;
      journal.notes = [{ id: "old-study", title: "Historical study", body: "Synthetic study", tags: [], pinned: false, templateKey: "backtest",
        createdAt: "2020-01-03T12:00:00Z", updatedAt: "2020-01-03T12:00:00Z",
        backtest: { instrument: "NAS100", timeframe: "H1", setup: "Historical setup", periodFrom: "2020-01-01", periodTo: "2020-01-02", setups: 2, wins: 1, losses: 1, breakeven: 0, avgWinR: 2, avgLossR: -1 } }];
      localStorage.setItem("ayra_journal_v1", JSON.stringify(journal));
    });
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/journal?tab=reports");
    const period = page.getByLabel(t.period, { exact: true });
    await expect(period).toHaveValue("all");
    await expect(period.locator("option:checked")).toHaveText(t.allTime);
    await expect(page.getByTestId("reports-metric-trades").locator("strong")).toHaveText("4");
    await expect(page.getByTestId("reports-metric-net")).toContainText("+3.25 R");
    mkdirSync("docs/screenshots/reports-all-time", { recursive: true });
    await page.screenshot({ path: `docs/screenshots/reports-all-time/${lang}-${width}.png`, fullPage: true });
    const records = await page.evaluate(() => localStorage.getItem("ayra_journal_v1"));
    const sections = ["overview", "time", "symbols", "risk", "strategies", "comparison", "backtests", "process"];
    for (const section of sections) {
      await page.getByTestId(`reports-section-${section}`).click();
      await expect(page.getByTestId(`reports-section-${section}`)).toHaveAttribute("aria-selected", "true");
      await expect(period).toHaveValue("all");
      const panel = page.getByTestId("reports-panel");
      await expect(panel).toHaveAttribute("data-section", section);
      if (section === "symbols") await expect(panel.getByTestId("reports-table")).toContainText("NAS100");
      if (section === "strategies") await expect(panel.getByTestId("reports-table")).toContainText(`${t.version} 2`);
      if (section === "time") await expect(panel.getByTestId("reports-table")).toContainText("+1.00 R");
      if (section === "risk") await expect(panel.getByTestId("reports-table")).toContainText("+3.25 R");
      if (section === "comparison") {
        await page.getByLabel(t.compareKind, { exact: true }).selectOption("instrument");
        await panel.getByRole("checkbox", { name: "NAS100", exact: true }).check();
        await panel.getByRole("checkbox", { name: "EURUSD", exact: true }).check();
        await expect(panel.getByTestId("reports-table")).toContainText("NAS100");
      }
      if (section === "backtests") await expect(panel.getByRole("cell", { name: "Historical setup", exact: true })).toBeVisible();
      if (section === "process") await expect(panel.getByLabel(d.journal.planActual.day).locator('option[value="2020-01-01"]')).toHaveCount(1);
    }
    await period.selectOption("30d");
    for (const section of sections) {
      await page.getByTestId(`reports-section-${section}`).click();
      await expect(period).toHaveValue("30d");
      if (section === "overview") {
        await expect(page.getByTestId("reports-metric-trades").locator("strong")).toHaveText("3");
        await expect(page.getByTestId("reports-metric-net")).toContainText("+2.25 R");
      }
      if (section === "symbols") await expect(page.getByTestId("reports-table")).not.toContainText("NAS100");
      if (section === "backtests") await expect(page.getByTestId("reports-backtests")).toContainText(t.emptyBacktests);
    }
    await page.getByRole("button", { name: t.reset, exact: true }).click();
    await expect(period).toHaveValue("all");
    await page.getByTestId("reports-section-overview").click();
    await expect(page.getByTestId("reports-metric-trades").locator("strong")).toHaveText("4");
    await expect(page.getByTestId("reports-metric-net")).toContainText("+3.25 R");
    expect(await page.evaluate(() => localStorage.getItem("ayra_journal_v1"))).toBe(records);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
