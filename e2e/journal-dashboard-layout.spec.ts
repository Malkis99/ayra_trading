import { test, expect } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import fs from "node:fs";
test.use({ timezoneId: "UTC", reducedMotion: "reduce" });
for (const lang of ["ru", "en"]) for (const width of [360, 390, 768, 1280, 1440]) {
  test(`dashboard layout ${lang} ${width}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-11-29T12:00:00Z"));
    await seedJournalV2(page, lang); await page.setViewportSize({ width, height: 1000 });
    await page.goto("/journal?tab=dashboard");
    await expect(page.locator('[data-metric="result"]')).toBeVisible();
    await expect(page.locator("[data-metric]")).toHaveCount(10);
    await expect(page.getByTestId("today-panel")).toHaveCount(0);
    const dashboard = await page.getByTestId("dashboard-2").boundingBox(), calendar = await page.getByTestId("dashboard-calendar").boundingBox();
    expect(calendar!.width).toBeGreaterThan(dashboard!.width * .95);
    if (width >= 1280) {
      const recent = await page.getByTestId("dashboard-recent").boundingBox(), discipline = await page.getByTestId("dashboard-discipline").boundingBox(), curve = await page.getByTestId("dashboard-curve").boundingBox();
      expect(recent!.x).toBeLessThan(discipline!.x); expect(discipline!.x).toBeLessThan(curve!.x);
      expect(Math.abs(recent!.y - curve!.y)).toBeLessThan(2);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (process.env.DASHBOARD_SHOTS) {
      fs.mkdirSync(process.env.DASHBOARD_SHOTS, { recursive: true });
      await page.screenshot({ path: `${process.env.DASHBOARD_SHOTS}/${lang}-${width}.png` });
      if ([390, 1440].includes(width)) {
        await page.getByTestId("dashboard-calendar").scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${process.env.DASHBOARD_SHOTS}/${lang}-${width}-calendar.png` });
      }
    }
  });
}

test("all panels follow search/account filters, units are honest, recent trade opens existing quick view", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00Z")); await seedJournalV2(page); await page.goto("/journal?tab=dashboard");
  const source = await page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!).trades);
  await page.getByTestId("dashboard-toolbar").getByRole("textbox").fill("XAU");
  await expect(page.locator('[data-metric="result"]')).toContainText("-0.50 R");
  await expect(page.getByTestId("dashboard-recent").getByRole("button").filter({ hasText: "XAUUSD" })).toHaveCount(1);
  await expect(page.getByTestId("dashboard-distribution")).toContainText("100.0%");
  await page.getByTestId("dashboard-calendar").getByRole("button", { name: /^2026-11-28:/ }).click();
  await expect(page.getByTestId("day-trades-modal")).toContainText("XAUUSD"); await expect(page.getByTestId("day-trades-modal")).not.toContainText("EURUSD");
  await page.keyboard.press("Escape");
  await page.getByTestId("dashboard-toolbar").getByRole("textbox").fill("");
  await page.getByTestId("dashboard-calendar").getByRole("radio", { name: "$", exact: true }).click();
  await expect(page.locator('[data-metric="result"] dd').first()).toHaveText("—");
  await expect(page.getByTestId("dashboard-calendar").getByRole("radio", { name: "%", exact: true })).toBeDisabled();
  await page.getByTestId("dashboard-toolbar").getByRole("button", { name: /^Счёт/ }).click();
  await page.getByRole("option", { name: "Second EUR", exact: true }).click();
  await expect(page.locator('[data-metric="result"]')).toContainText("75");
  await expect(page.getByTestId("dashboard-recent")).toContainText("GBPUSD");
  await expect(page.getByTestId("dashboard-recent")).not.toContainText("XAUUSD");
  await page.getByTestId("dashboard-recent").getByRole("button").filter({ hasText: "GBPUSD" }).click();
  await expect(page.getByRole("heading", { name: "Карточка сделки" })).toBeVisible(); await page.keyboard.press("Escape");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!).trades)).toEqual(source);
});

for (const count of [0, 1, 2]) test(`empty/single-trade and ${count} prop summaries retain account data`, async ({ page }) => {
  await seedJournalV2(page); await page.addInitScript(count => {
    if (sessionStorage.getItem("dashboard-fixture")) return; sessionStorage.setItem("dashboard-fixture", "1");
    const data = JSON.parse(localStorage.getItem("ayra_journal_v1")!); data.trades = count ? data.trades.slice(0, 1) : [];
    data.accounts.slice(0, count).forEach((account: Record<string, unknown>) => { account.type = "prop"; account.propRules = { startedAt: "2026-11-01T00:00:00Z", initialBalance: 10000, phaseLabel: "Phase 1", maxDailyLoss: { type: "percent", value: 5, base: "initialBalance" } }; });
    localStorage.setItem("ayra_journal_v1", JSON.stringify(data));
  }, count);
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00Z")); await page.goto("/journal?tab=dashboard");
  await expect(page.getByTestId("dashboard-prop")).toHaveCount(count);
  if (!count) await expect(page.locator('[data-metric="result"] dd').first()).toHaveText("—");
  else await expect(page.getByTestId("dashboard-curve")).toContainText("Одна подтверждённая сделка");
  if (process.env.DASHBOARD_SHOTS) await page.screenshot({ path: `${process.env.DASHBOARD_SHOTS}/ru-prop-${count}.png` });
  if (count) {
    const before = await page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!).accounts);
    await page.getByTestId("dashboard-prop").first().getByRole("button").click();
    await expect(page.getByRole("dialog")).toBeVisible(); await page.keyboard.press("Escape");
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!).accounts)).toEqual(before);
  }
});
