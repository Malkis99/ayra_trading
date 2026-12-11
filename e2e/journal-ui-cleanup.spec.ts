import { test, expect, type Page } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";
import { DEFAULT_COLUMN_ORDER } from "../lib/journal/professional-trades";
import fs from "node:fs";
import path from "node:path";
test.use({ hasTouch: true, reducedMotion: "reduce" });
const table = (page: Page) => page.getByTestId("trades-table");
const key = "ayra_journal_trade_columns_v1";
async function seed(page: Page, lang = "ru", legacy = false) {
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00Z")); await seedJournalV2(page, lang);
  await page.addInitScript(({ key, legacy }) => {
    if (sessionStorage.getItem("j212")) return; sessionStorage.setItem("j212", "1");
    if (legacy) localStorage.setItem(key, '["fees","strategy"]'); else localStorage.removeItem(key);
    const data = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
    data.trades.forEach((trade: { mistakes: string[] }, index: number) => { trade.mistakes = Array.from({length: [5, 1, 2, 0][index % 4]}, (_, n) => `Stored mistake ${n + 1}: ${"Long name ".repeat(12)}`); });
    localStorage.setItem("ayra_journal_v1", JSON.stringify(data));
  }, { key, legacy });
}
async function shot(page: Page, name: string) { if (process.env.AYRA_J212_SCREENS) { fs.mkdirSync(process.env.AYRA_J212_SCREENS, { recursive: true }); await page.screenshot({path: path.join(process.env.AYRA_J212_SCREENS, name + ".png"), fullPage: true}); } }

test("global strip absent on every tab; Today exists exactly once on Dashboard and quick actions remain", async ({ page }) => {
  await seed(page); await page.goto("/journal");
  const tabs = ["dashboard", "trades", "plan", "notes", "reports", "strategies", "accounts"];
  for (const tab of tabs) {
    await page.goto(`/journal?tab=${tab}`);
    await expect(page.locator(`#journal-tab-${tab}`)).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("journal-kpis")).toHaveCount(0);
    await expect(page.getByTestId("today-panel")).toHaveCount(tab === "dashboard" ? 1 : 0);
    await expect(page.getByTestId("dashboard-discipline")).toHaveCount(tab === "dashboard" ? 1 : 0);
  }
  await page.goto("/journal");
  await page.getByTestId("today-panel").getByRole("region", { name: ru.journal.overview.todayPlan, exact:true }).getByRole("button", {name: ru.journal.overview.openPlan, exact: true}).click();
  await expect(page.getByTestId("trading-plan")).toBeVisible();
});

test("defaults/reset/order and legacy preferences preserve visibility without writing on load", async ({ page }) => {
  await seed(page, "ru", true); await page.goto("/journal?tab=trades");
  const row = table(page).locator('[data-trade-id="eur-win"]');
  await expect.poll(() => row.locator('[data-column]').evaluateAll(nodes => nodes.map(node => node.getAttribute("data-column")))).toEqual(["actions", "date", "instrument", "direction", "result", "strategy", "account", "fees"]);
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBe('["fees","strategy"]');
  await table(page).getByRole("button", {name: ru.journal.professional.columns, exact: true}).click();
  const modal = page.getByRole("dialog", { name: ru.journal.professional.columns, exact: true });
  await modal.getByRole("button", {name: ru.journal.professional.resetColumns, exact: true}).click();
  await page.keyboard.press("Escape");
  await expect.poll(() => row.locator('[data-column]').evaluateAll(nodes => nodes.map(node => node.getAttribute("data-column")))).toEqual(DEFAULT_COLUMN_ORDER);
  await table(page).getByRole("button", {name: ru.journal.professional.columns, exact: true}).click();
  await modal.getByRole("checkbox", {name: ru.journal.professional.labels.process, exact: true}).check();
  await modal.getByRole("button", {name: `${ru.journal.professional.moveLeft}: ${ru.journal.professional.labels.account}`, exact: true}).click();
  await page.keyboard.press("Escape"); await page.reload();
  await expect.poll(() => row.locator('[data-column]').evaluateAll(nodes => nodes.map(node => node.getAttribute("data-column")))).toEqual(["actions", "account", "date", ...DEFAULT_COLUMN_ORDER.slice(3), "process"]);
  await row.getByRole("button", {name: `${ru.journal.tradesTab.viewTradeTitle}: EURUSD`, exact:true}).click();
  await page.getByTestId("trade-quick-view").getByRole("button", {name: "Редактировать",exact:true}).click(); await expect(page.getByTestId("add-trade-drawer")).toBeVisible();
});

for (const [lang, width] of [["ru",1440],["en",1024],["ru",390],["en",360]] as const) test(`mistake popover and layout ${lang} ${width}`, async ({ page }) => {
  await page.setViewportSize({width,height:1000}); await seed(page,lang); await page.goto("/journal?tab=trades"); const dict = lang === "ru" ? ru : en;
  const before = await page.evaluate(() => localStorage.getItem("ayra_journal_v1"));
  await expect(table(page)).toBeVisible(); await shot(page,`${lang}-${width}-trades`);
  const counter = table(page).getByRole("button", {name: lang === "ru" ? "5 ошибок" : "5 mistakes",exact:true}).filter({visible:true});
  for (const count of [1, 2]) await expect(table(page).getByRole("button", {name: lang === "ru" ? `${count} ${count === 1 ? "ошибка" : "ошибки"}` : `${count} ${count === 1 ? "mistake" : "mistakes"}`, exact:true}).filter({visible:true})).toHaveCount(1);
  await counter.scrollIntoViewIfNeeded();
  if (width >= 768) { await counter.hover(); await expect(page.getByRole("dialog")).toBeVisible(); }
  if (width < 768) await counter.tap(); else await counter.click(); const pop = page.getByRole("dialog"); await expect(pop.getByRole("listitem")).toHaveCount(5);
  const bounds = await pop.boundingBox(); expect(bounds!.x).toBeGreaterThanOrEqual(0); expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
  expect(await pop.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true); await shot(page,`${lang}-${width}-mistakes`);
  await page.keyboard.press("Escape"); await expect(pop).toHaveCount(0); await expect(counter).toBeFocused();
  await counter.focus(); await page.keyboard.press("Space"); await expect(pop).toBeVisible(); await page.keyboard.press("Escape");
  await page.keyboard.press("Enter"); await expect(pop).toBeVisible(); await page.keyboard.press("Escape");
  expect(await page.evaluate(() => localStorage.getItem("ayra_journal_v1"))).toBe(before);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goto("/journal?tab=plan"); await expect(page.getByTestId("today-panel")).toHaveCount(0);
  await page.getByTestId("plan-actions").getByRole("button",{name:dict.journal.planPresentation.actions,exact:true}).click();
  await expect(page.getByTestId("trading-plan").getByRole("button",{name:dict.journal.tradingPlan.copyPrevPlanBtn,exact:true})).toBeVisible(); await shot(page,`${lang}-${width}-plan`);
  if (width === 1440) { await page.goto("/journal"); await shot(page,"ru-1440-dashboard"); }
});
