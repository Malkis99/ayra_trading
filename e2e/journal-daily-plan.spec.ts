import { test, expect, type Page } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";
import fs from "node:fs";
import path from "node:path";

test.use({ timezoneId: "UTC", reducedMotion: "reduce" });
const root = (page: Page) => page.getByTestId("trading-plan");
const status = (page: Page) => page.getByTestId("plan-save-status");
async function seed(page: Page, lang = "ru", zone = "Asia/Tbilisi", now = "2026-11-29T12:00:00Z") {
  await page.clock.setFixedTime(new Date(now)); await seedJournalV2(page, lang);
  await page.addInitScript(({ zone }) => {
    if (sessionStorage.getItem("j22-seed")) return;
    sessionStorage.setItem("j22-seed", "1");
    const profile = JSON.parse(localStorage.getItem("ayra_demo_v1")!); profile.profile.timezone = zone;
    localStorage.setItem("ayra_demo_v1", JSON.stringify(profile));
    const data = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
    // Compare a canonical v6 journal; legacy migrations have their own unit coverage.
    data.schemaVersion = 6;
    data.trades = data.trades.map((trade: Record<string, unknown>) => ({ ...trade, schemaVersion: 6, deletedAt: null, attachmentIds: [], ruleChecks: {}, strategyId: trade.strategyId ?? null, strategyVersion: null, processScore: trade.processScore ?? null, processScoreSnapshot: null }));
    const template = { bias: [], levels: [], events: [], createdAt: "2026-11-28T08:00:00Z", updatedAt: "2026-11-28T08:00:00Z" };
    data.plans = [
      { ...template, date: "2026-11-29", bias: [{ instrument: "EURUSD", direction: "bullish" }], levels: [{ instrument: "EURUSD", price: 1.23, label: "Current level" }], events: [{ time: "14:00", text: "Current event" }], firstSavedAt: "2026-11-29T08:00:00Z", limits: { maxRiskPerTrade: { type: "percent", value: .5 }, maxDailyLoss: { type: "r", value: 2 }, maxTrades: 3 }, checklist: [{ key: "bias_defined", done: true }, { key: "events_checked", done: false }], note: "Current note", review: { rating: 3, followedPlan: "yes", emotions: [], lesson: "Keep this review", completedAt: "2026-11-29T09:00:00Z" }, futureMetadata: { keep: true } },
      { ...template, date: "2026-11-28", limits: { maxRiskPerTrade: { type: "percent", value: 1 }, maxDailyLoss: { type: "r", value: 1 }, maxTrades: 2 }, checklist: [{ key: "bias_defined", done: true }, { text: "Check the session", done: true }], note: "Previous note" },
    ];
    data.weekPlans = []; localStorage.setItem("ayra_journal_v1", JSON.stringify(data));
  }, { zone });
}
const journal = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!));
async function saved(page: Page, lang = "ru") { await expect(status(page)).toHaveText((lang === "ru" ? ru : en).journal.planWorkspace.saved); }

test("daily plan edits, checklist and limits survive reload without rewriting trades", async ({ page }) => {
  await seed(page); await page.goto("/journal?tab=plan");
  const before = (await journal(page)).trades;
  await root(page).getByPlaceholder(ru.journal.tradingPlan.notePlaceholder).fill("Updated daily note");
  await page.locator("#plan-checklist").getByRole("checkbox", { name: ru.journal.tradingPlan.checklistItems.events_checked }).check();
  await root(page).getByRole("spinbutton", { name: ru.journal.tradingPlan.maxTrades, exact: true }).fill("4");
  await page.locator("#plan-review summary").click();
  await page.locator("#plan-review").getByRole("button", { name: "4★", exact: true }).click();
  await page.locator("#plan-review").getByPlaceholder(ru.journal.tradingPlan.lessonPlaceholder).fill("Respect the configured cap");
  await page.locator("#plan-review").getByRole("button", { name: ru.journal.tradingPlan.completeDayBtn, exact: true }).click();
  await saved(page); await page.reload();
  await expect(root(page).getByPlaceholder(ru.journal.tradingPlan.notePlaceholder)).toHaveValue("Updated daily note");
  await expect(page.locator("#plan-checklist").getByRole("checkbox", { name: ru.journal.tradingPlan.checklistItems.events_checked })).toBeChecked();
  await expect(root(page).getByRole("spinbutton", { name: ru.journal.tradingPlan.maxTrades, exact: true })).toHaveValue("4");
  const after = await journal(page); expect(after.trades).toEqual(before);
  expect(after.plans.find((plan: { date: string }) => plan.date === "2026-11-29").futureMetadata).toEqual({ keep: true });
  expect(after.plans.find((plan: { date: string }) => plan.date === "2026-11-29").review).toMatchObject({ rating: 4, lesson: "Respect the configured cap" });
});

test("date navigation flushes rapid edits, keeps dates distinct and weekly plan remains available", async ({ page }) => {
  await seed(page); await page.goto("/journal?tab=plan");
  const note = root(page).getByPlaceholder(ru.journal.tradingPlan.notePlaceholder);
  await note.fill("Saved before navigating"); await root(page).getByRole("button", { name: ru.journal.prevBtn, exact: true }).click();
  await expect(note).toHaveValue("Previous note");
  await root(page).getByRole("button", { name: ru.journal.nextBtn, exact: true }).click(); await expect(note).toHaveValue("Saved before navigating");
  await root(page).getByRole("radio", { name: ru.journal.tradingPlan.weekTab, exact: true }).click();
  await root(page).getByPlaceholder(ru.journal.tradingPlan.weekGoalPlaceholder).first().fill("Use the existing risk limits");
  await saved(page); await page.reload();
  await root(page).getByRole("radio", { name: ru.journal.tradingPlan.weekTab, exact: true }).click();
  await expect(root(page).getByPlaceholder(ru.journal.tradingPlan.weekGoalPlaceholder).first()).toHaveValue("Use the existing risk limits");
});

test("copy confirms reset and copies only limits/checklist, not stale prices/events/review", async ({ page }) => {
  await seed(page); await page.goto("/journal?tab=plan");
  const before = (await journal(page)).plans.find((plan: { date: string }) => plan.date === "2026-11-29");
  await clickCopy(page);
  const confirm = page.getByRole("dialog", { name: ru.journal.planWorkspace.copyTitle });
  if (process.env.AYRA_J212_SCREENS) { fs.mkdirSync(process.env.AYRA_J212_SCREENS, { recursive: true }); await page.screenshot({ path: path.join(process.env.AYRA_J212_SCREENS, "ru-copy-confirmation.png") }); }
  await confirm.getByRole("button", { name: ru.confirmDialog.cancel, exact: true }).filter({ hasText: ru.confirmDialog.cancel }).click();
  await expect(page.getByTestId("plan-actions").locator("[data-report-control]")).toBeFocused();
  expect((await journal(page)).plans.find((plan: { date: string }) => plan.date === "2026-11-29")).toEqual(before);
  await clickCopy(page);
  await confirm.getByRole("button", { name: ru.journal.planWorkspace.copyAction, exact: true }).click(); await saved(page);
  const after = (await journal(page)).plans.find((plan: { date: string }) => plan.date === "2026-11-29");
  expect(after.limits.maxTrades).toBe(2); expect(after.note).toBe("Current note"); expect(after.bias).toEqual(before.bias); expect(after.events).toEqual(before.events); expect(after.levels).toEqual(before.levels); expect(after.review).toEqual(before.review);
  expect((await journal(page)).weekPlans).toEqual([]);
  expect((await journal(page)).plans.find((plan: { date: string }) => plan.date === "2026-11-28").note).toBe("Previous note");
  expect(after.checklist.every((item: { done: boolean }) => !item.done)).toBe(true);
  expect(after.checklist.some((item: { text?: string }) => item.text === "Check the session")).toBe(true);
});

test("failed write stays unsaved, blocks date change and succeeds only after explicit retry", async ({ page }) => {
  await seed(page); await page.goto("/journal?tab=plan"); const before = (await journal(page)).plans;
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Object.defineProperty(window, "j22Restore", { value: () => { Storage.prototype.setItem = original; } });
    Storage.prototype.setItem = function(key, value) { if (key === "ayra_journal_v1") throw new DOMException("Denied", "QuotaExceededError"); original.call(this, key, value); };
  });
  const note = root(page).getByPlaceholder(ru.journal.tradingPlan.notePlaceholder); await note.fill("Pending draft");
  await expect(status(page)).toHaveText(ru.journal.planWorkspace.error);
  await root(page).getByRole("button", { name: ru.journal.prevBtn, exact: true }).click(); await expect(note).toHaveValue("Pending draft");
  await clickCopy(page);
  await page.getByRole("dialog", { name: ru.journal.planWorkspace.copyTitle }).getByRole("button", { name: ru.journal.planWorkspace.copyAction, exact: true }).click();
  await expect(status(page)).toHaveText(ru.journal.planWorkspace.error);
  expect((await journal(page)).plans).toEqual(before);
  await page.evaluate(() => { (window as Window & { j22Restore?: () => void }).j22Restore?.(); });
  await root(page).getByRole("button", { name: ru.journal.planWorkspace.retry, exact: true }).click(); await saved(page);
  await page.reload(); await expect(note).toHaveValue("Pending draft");
  await expect(root(page).getByRole("spinbutton", { name: ru.journal.tradingPlan.maxTrades, exact: true })).toHaveValue("2");
});

test("profile timezone owns the selected day and tomorrow link uses a calendar date", async ({ page }) => {
  await seed(page, "en", "America/New_York", "2026-11-29T02:00:00Z"); await page.goto("/journal?tab=plan");
  await expect(root(page).locator('button[data-value="2026-11-28"]')).toBeVisible();
  await expect(root(page).getByPlaceholder(en.journal.tradingPlan.notePlaceholder)).toHaveValue("Previous note");
  await page.goto("/journal?tab=plan&day=tomorrow&focus=limits");
  await expect(root(page).locator('button[data-value="2026-11-29"]')).toBeVisible();
  await expect(page.locator("#plan-limits")).toBeInViewport();
});

for (const [lang, width] of [["ru", 1440], ["en", 1440], ["ru", 390], ["en", 360]] as const) test(`daily plan ${lang} ${width}: compact, accessible, real limits and no overflow`, async ({ page }) => {
  await seed(page, lang); await page.setViewportSize({ width, height: 1000 }); await page.goto("/journal?tab=plan");
  const dict = lang === "ru" ? ru : en;
  await expect(root(page).getByRole("region", { name: dict.journal.planWorkspace.overview })).toContainText("0.5 %");
  await expect(root(page)).toContainText(dict.journal.planWorkspace.riskScope);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const next = root(page).getByRole("button", { name: dict.journal.nextBtn, exact: true }); await next.focus(); await page.keyboard.press("Enter");
  await expect(root(page).locator('button[data-value="2026-11-30"]')).toBeVisible();
  await root(page).getByRole("button", { name: dict.journal.prevBtn, exact: true }).click();
  await expect(root(page).locator('button[data-value="2026-11-29"]')).toBeVisible();
  if (process.env.AYRA_J22_SCREENS) {
    fs.mkdirSync(process.env.AYRA_J22_SCREENS, { recursive: true });
    if (width < 768) await root(page).scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(process.env.AYRA_J22_SCREENS, `${lang}-${width}-plan.png`), fullPage: true });
    await page.locator("#plan-limits").scrollIntoViewIfNeeded();
    await expect(page.locator("#plan-limits")).toBeInViewport();
    await page.screenshot({ path: path.join(process.env.AYRA_J22_SCREENS, `${lang}-${width}-risk.png`) });
  }
});

async function clickCopy(page: import("@playwright/test").Page) {
  const trigger = root(page).getByTestId("plan-actions").locator("[data-report-control]");
  if (await trigger.getAttribute("aria-expanded") !== "true") await trigger.click();
  await root(page).getByRole("button", { name: ru.journal.tradingPlan.copyPrevPlanBtn, exact: true }).click();
}
