import { test, expect } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";
import fs from "node:fs";
import { migrateJournalData } from "../lib/journal/repository";
const keys = ["bias_defined", "key_levels_marked", "events_checked", "risk_limits_checked", "ready_to_follow_plan"] as const;
const date = "2026-11-29";
for (const lang of ["ru", "en"]) for (const width of [390, 1440]) test(`Today checklist persists in Daily Plan ${lang} ${width}`, async ({ page }) => {
  const dict = lang === "ru" ? ru : en;
  await page.clock.setFixedTime(new Date("2026-11-29T19:30:00Z"));
  await seedJournalV2(page, lang); await page.setViewportSize({ width, height: 1000 });
  await page.addInitScript(({ keys, date }) => {
    if (sessionStorage.getItem("today-edit-fixture")) return; sessionStorage.setItem("today-edit-fixture", "1");
    const data = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
    data.plans = [{ date, bias: [], levels: [], events: [], checklist: keys.map(key => ({ key, done: false })), limits: { maxDailyLoss: { type: "percent", value: .5 } }, futureMetadata: { keep: true }, createdAt: `${date}T08:00:00Z`, updatedAt: `${date}T08:00:00Z` }];
    localStorage.setItem("ayra_journal_v1", JSON.stringify(data));
  }, { keys, date });
  await page.goto("/journal?tab=dashboard&date=2026-11-28"); const today = page.getByTestId("today-panel");
  await expect(today.getByRole("checkbox")).toHaveCount(5); await expect(today.getByTestId("daily-risk")).toHaveText("0.5 %");
  await expect(today.locator("time")).toHaveAttribute("datetime", date);
  await today.scrollIntoViewIfNeeded();
  if (process.env.DASHBOARD_SHOTS) { fs.mkdirSync(process.env.DASHBOARD_SHOTS, { recursive:true }); await page.screenshot({ path: `${process.env.DASHBOARD_SHOTS}/${lang}-${width}-full-today.png` }); }
  const source = await page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!));
  for (const key of keys) await today.getByRole("checkbox", { name: dict.journal.tradingPlan.checklistItems[key], exact: true }).check();
  await page.reload(); await expect(today.getByRole("checkbox").first()).toBeChecked();
  for (const box of await today.getByRole("checkbox").all()) await expect(box).toBeChecked();
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!));
  expect(stored.plans[0].checklist.map((item: { done:boolean }) => item.done)).toEqual([true,true,true,true,true]);
  expect(stored.plans[0].limits).toEqual(source.plans[0].limits); expect(stored.plans[0].futureMetadata).toEqual({ keep:true });
  const canonical = migrateJournalData(source, new Date("2026-11-29T19:30:00Z"));
  expect(stored.trades).toEqual(canonical.trades); expect(stored.accounts).toEqual(canonical.accounts);
  await today.getByRole("checkbox").first().focus(); await page.keyboard.press("Space"); await expect(today.getByRole("checkbox").first()).not.toBeChecked();
  await today.getByRole("button", { name: dict.journal.overview.openPlan, exact:true }).click();
  expect(new URL(page.url()).searchParams.get("date")).toBe(date);
  const planChecks = page.locator("#plan-checklist"); await expect(planChecks.getByRole("checkbox").first()).not.toBeChecked();
  await planChecks.getByRole("checkbox", { name: dict.journal.tradingPlan.checklistItems.bias_defined, exact:true }).check();
  await expect(page.getByTestId("plan-save-status")).toHaveText(dict.journal.planWorkspace.saved);
  await page.goto("/journal"); await expect(today.getByRole("checkbox").first()).toBeChecked();
  // A click after profile-timezone midnight cannot overwrite yesterday or manufacture today's plan.
  await page.clock.setFixedTime(new Date("2026-11-29T20:01:00Z"));
  const beforeMidnightClick = await page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!).plans);
  await today.getByRole("checkbox").first().click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!).plans)).toEqual(beforeMidnightClick);
  await page.reload(); await expect(today.getByRole("checkbox")).toHaveCount(0); await expect(today).toContainText(dict.journal.dashboard2.emptyChecklist);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
