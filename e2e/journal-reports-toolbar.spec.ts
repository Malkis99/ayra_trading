import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { seedJournalV2 } from "./helpers/journal-v2";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";

test.use({ reducedMotion: "reduce" });
for (const lang of ["ru", "en"] as const) {
  const d = lang === "ru" ? ru : en, t = d.journal.reports2;
  for (const [width, height] of [
    [320, 844], [360, 844], [375, 844], [390, 844], [414, 844],
    [430, 844], [768, 900], [1024, 900], [1440, 900], [390, 520],
  ]) {
    test(`UI-03 ${lang} ${width}x${height}: compact controls and accessible secondary panel`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await seedJournalV2(page, lang);
      await page.goto("/journal?tab=reports");
      await expect(page.getByTestId("reports-metric-net")).toContainText("+3.25 R");
      await expect(page.getByText(d.journal.subtitle, { exact: true })).toHaveCount(0);
      const header = page.getByTestId("journal-header");
      const buttons = header.getByRole("button");
      const boxes = [];
      for (const button of await buttons.all()) {
        if (!(await button.isVisible())) continue;
        const box = (await button.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        boxes.push(box);
      }
      expect(boxes).toHaveLength(3);
      for (let i = 1; i < boxes.length; i++) {
        expect(boxes[i].x).toBeGreaterThanOrEqual(boxes[i - 1].x + boxes[i - 1].width);
      }
      await expect(page.getByLabel(t.period, { exact: true })).toBeVisible();
      await expect(page.getByTestId("reports-account-picker").locator("[data-report-control]")).toBeVisible();
      await expect(page.getByLabel(t.instrument, { exact: true })).toBeHidden();
      expect((await page.getByTestId("reports-metric-net").boundingBox())!.y).toBeLessThan(500);
      const more = page.getByTestId("reports-more-filters").locator("[data-report-control]");
      await more.focus();
      await page.keyboard.press("Enter");
      await expect(more).toHaveAttribute("aria-expanded", "true");
      for (const name of [t.instrument, t.strategy, t.session, t.direction, t.search, t.source, t.verification]) {
        const field = page.getByLabel(name, { exact: true });
        await field.scrollIntoViewIfNeeded();
        await expect(field).toBeInViewport();
        await field.focus();
        await expect(field).toBeFocused();
      }
      await page.keyboard.press("Escape");
      await expect(more).toBeFocused();
      await expect(page.getByLabel(t.instrument, { exact: true })).toBeHidden();
      await more.click();
      await page.getByRole("heading", { name: d.journal.title, exact: true }).click();
      await expect(more).toHaveAttribute("aria-expanded", "false");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }
  test(`UI-03 ${lang}: filters, active constraints, sections, CSV and financial warnings remain read-only`, async ({ page }) => {
    await seedJournalV2(page, lang);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/journal?tab=reports");
    await expect(page.getByTestId("reports-metric-net")).toContainText("+3.25 R");
    const before = await page.evaluate(() => localStorage.getItem("ayra_journal_v1"));
    const more = page.getByTestId("reports-more-filters").locator("[data-report-control]");
    await more.click();
    await page.getByLabel(t.instrument, { exact: true }).focus();
    await page.getByLabel(t.instrument, { exact: true }).selectOption("EURUSD");
    await page.keyboard.press("Escape");
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByTestId("reports-active-filters")).toContainText("EURUSD");
    // Fixture EURUSD is a single +200 USD trade with recorded +2R.
    await expect(page.getByTestId("reports-metric-net")).toContainText("+2.00 R");
    for (const id of ["time", "symbols", "risk", "strategies", "comparison", "backtests", "process", "overview"]) {
      await page.getByTestId(`reports-section-${id}`).click();
      await expect(page.getByTestId("reports-panel")).toHaveAttribute("data-section", id);
      await expect(page.getByTestId("reports-active-filters")).toContainText("EURUSD");
      await expect(page.getByLabel(t.period, { exact: true })).toHaveValue("all");
    }
    const exp = page.getByTestId("reports-export").getByRole("button", { name: t.exportShort, exact: true });
    await exp.click();
    const downloaded = page.waitForEvent("download");
    await page.getByRole("button", { name: t.exportTrades, exact: true }).click();
    const csv = readFileSync((await (await downloaded).path())!, "utf8");
    expect(csv).toContain('"EURUSD"');
    expect(csv).not.toContain('"XAUUSD"');
    await page.getByRole("button", { name: t.reset, exact: true }).click();
    await expect(page.getByTestId("reports-active-filters")).toHaveCount(0);
    await expect(page.getByTestId("reports-metric-net")).toContainText("+3.25 R");
    await page.getByLabel(t.unit, { exact: true }).selectOption("money");
    await expect(page.getByText(d.journal.dashboardFinance.mixed, { exact: false })).toBeVisible();
    const picker = page.getByTestId("reports-account-picker");
    await picker.locator("[data-report-control]").click();
    await picker.getByRole("checkbox", { name: "Main USD · USD", exact: true }).check();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("reports-metric-net")).toContainText(lang === "ru" ? "250,00" : "250.00");
    expect(await page.evaluate(() => localStorage.getItem("ayra_journal_v1"))).toBe(before);
  });
}
