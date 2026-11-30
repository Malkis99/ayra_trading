import { test, expect } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { seedRiskArchive, readRiskArchive } from "./helpers/risk-archive";
import { ru } from "../lib/i18n/dictionaries/ru";

test.use({ timezoneId: "UTC", reducedMotion: "reduce" });
test("retired systems cannot hide or restrict daily limits, create receipts or alter preserved risk data", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00Z"));
  await seedJournalV2(page); await page.goto("/journal?tab=plan");
  const archived = await seedRiskArchive(page);
  let riskRequests = 0;
  page.on("request", request => { if (request.url().includes("/rpc/journal_risk_")) riskRequests++; });
  await page.reload();
  await expect(page.getByTestId("risk-day-plan")).toHaveCount(0);
  const cap = page.getByRole("spinbutton", { name: ru.journal.tradingPlan.maxRiskPerTrade, exact: true });
  await expect(cap).toBeVisible(); await expect(cap).toBeEnabled(); await cap.fill("2");
  await expect(page.getByTestId("plan-save-status")).toHaveText(ru.journal.planWorkspace.saved);
  await page.reload(); await expect(cap).toHaveValue("2");
  // Historical plans are editable too; no Builder historical-version restriction.
  await page.getByTestId("trading-plan").getByRole("button", { name: ru.journal.prevBtn, exact: true }).click();
  await cap.fill("0.75"); await expect(page.getByTestId("plan-save-status")).toHaveText(ru.journal.planWorkspace.saved);
  await page.reload();
  await page.goto("/journal?tab=accounts");
  await expect(page.getByTestId("risk-builder")).toHaveCount(0);
  await expect(page.getByRole("button", { name: ru.risk.configure, exact: true })).toHaveCount(0);
  await page.goto("/journal?tab=trades");
  await page.getByRole("button", { name: "Добавить сделку", exact: true }).first().click();
  await expect(page.getByTestId("risk-trade-preview")).toHaveCount(0);
  await page.getByTestId("instrument-input").fill("GBPUSD");
  await page.getByTestId("add-trade-drawer").getByRole("button", { name: "Сохранить сделку", exact: true }).click();
  await expect(page.getByTestId("add-trade-drawer")).toBeHidden();
  expect(await readRiskArchive(page)).toEqual(archived); expect(riskRequests).toBe(0);
});

test("unavailable Builder IndexedDB cannot block Daily Plan or Daily Review", async ({ page }) => {
  await seedJournalV2(page);
  await page.addInitScript(() => {
    const open = indexedDB.open.bind(indexedDB);
    indexedDB.open = (name, version) => {
      if (name === "ayra-journal-risk-v1") throw new DOMException("denied", "SecurityError");
      return version === undefined ? open(name) : open(name, version);
    };
  });
  await page.goto("/journal?tab=plan");
  await page.getByRole("spinbutton", { name: ru.journal.tradingPlan.maxTrades, exact: true }).fill("3");
  await expect(page.getByTestId("plan-save-status")).toHaveText(ru.journal.planWorkspace.saved);
  await page.locator("#plan-review summary").click();
  await expect(page.getByRole("button", { name: ru.journal.tradingPlan.completeDayBtn, exact: true })).toBeVisible();
});
