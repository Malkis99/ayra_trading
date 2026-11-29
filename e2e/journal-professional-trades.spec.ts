import { test, expect, type Page } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { pickOption } from "./helpers/forms";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";
import { DEFAULT_COLUMNS, EXTRA_COLUMNS } from "../lib/journal/professional-trades";
import type { Trade } from "../lib/journal/types";
import fs from "node:fs";
import path from "node:path";

test.use({ timezoneId: "UTC", reducedMotion: "reduce" });
const table = (page: Page) => page.getByTestId("trades-table");
const drawer = (page: Page) => page.getByTestId("add-trade-drawer");
async function seed(page: Page, lang = "ru") {
  await page.clock.setFixedTime(new Date("2026-11-28T12:00:00Z"));
  await seedJournalV2(page, lang);
  await page.addInitScript(() => {
    if (sessionStorage.getItem("j211b-seed")) return;
    sessionStorage.setItem("j211b-seed", "1");
    const data = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
    Object.assign(data.trades[0], { fees: 10, riskPercent: .5, riskAmount: 100, entryPrice: 100, stopLoss: 95, takeProfit: 115, strategyVersion: 7, ruleChecks: { original_rule: "passed" }, source: "import", verification: "imported" });
    Object.assign(data.trades[1], { fees: 0, riskPercent: 0, riskAmount: 0 });
    data.strategies[0].rules = [{ id: "original_rule", text: "NEW VERSION RULE MUST NOT BE CLAIMED", group: "entry", weight: "required" }];
    localStorage.setItem("ayra_journal_v1", JSON.stringify(data));
  });
}
async function allColumns(page: Page, lang: "ru" | "en" = "ru") {
  const p = (lang === "ru" ? ru : en).journal.professional;
  await table(page).getByRole("button", { name: p.columns, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: p.columns, exact: true });
  for (const key of EXTRA_COLUMNS) await dialog.getByRole("checkbox", { name: p.labels[key], exact: true }).check();
  await page.keyboard.press("Escape");
}
const rows = (page: Page) => page.evaluate<Trade[]>(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!).trades);
async function edit(page: Page) {
  await page.goto("/journal?tab=trades");
  await table(page).locator('[data-trade-id="eur-win"]').getByRole("button", { name: `${ru.journal.tradesTab.viewTradeTitle}: EURUSD`, exact: true }).click();
  await page.getByTestId("trade-quick-view").getByRole("button", { name: "Редактировать", exact: true }).click();
}
async function save(page: Page) {
  await drawer(page).getByRole("button", { name: "Сохранить сделку", exact: true }).click(); await expect(drawer(page)).toBeHidden();
}
test("J2.1.1-B: columns persist/reset, locked core, both views share values, no source mutation", async ({ page }) => {
  await seed(page); await page.goto("/journal?tab=trades"); const before = await rows(page);
  await allColumns(page);
  const row = table(page).locator('[data-trade-id="eur-win"]');
  await expect(row.locator('[data-column="fees"]')).toContainText("10");
  await expect(row.locator('[data-column="pnl"]')).toContainText("200");
  await expect(row.locator('[data-column="pnl"]')).toHaveClass(/text-long/);
  await expect(table(page).locator('[data-trade-id="gold-loss"] [data-column="pnl"]')).toHaveClass(/text-short/);
  await expect(row.locator('[data-column="realizedR"]')).toContainText("2.00 R");
  await expect(row.locator('[data-column="plannedRR"]')).toHaveText("1:3.00");
  await expect(row.locator('[data-column="riskPercent"]')).toContainText("0,5%");
  await expect(row.locator('[data-column="returnPercent"]')).toHaveText("—");
  await expect(row.locator('[data-column="rules"]')).toHaveAttribute("title", /original_rule/);
  await expect(row.locator('[data-column="rules"]')).not.toHaveAttribute("title", /NEW VERSION RULE/);
  await expect(table(page).locator('[data-trade-id="gold-loss"] [data-column="fees"]')).toContainText("0");
  await expect(table(page).locator('[data-trade-id="previous"] [data-column="fees"]')).toHaveText("—");
  await page.reload(); await expect(row.locator('[data-column="fees"]')).toContainText("10");
  await table(page).getByRole("radio", { name: "По дням", exact: true }).click();
  await page.getByTestId("trade-day").locator("summary").first().focus(); await page.keyboard.press("Enter");
  await expect(row.locator('[data-column="fees"]')).toContainText("10");
  expect(await rows(page)).toEqual(before);
  await table(page).getByRole("button", { name: "Столбцы", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Столбцы", exact: true });
  await expect(dialog.getByRole("checkbox", { name: "Символ", exact: true })).toBeDisabled();
  await dialog.getByRole("checkbox", { name: "Комиссия", exact: true }).uncheck(); await page.keyboard.press("Escape");
  await expect(row.locator('[data-column="fees"]')).toHaveCount(0);
  await table(page).getByRole("button", { name: "Столбцы", exact: true }).click();
  await dialog.getByRole("button", { name: "По умолчанию" }).click(); await page.keyboard.press("Escape");
  await expect(row.locator('[data-column]')).toHaveCount(5 + DEFAULT_COLUMNS.length); expect(await rows(page)).toEqual(before);
});
test("J2.1.1-B: numeric fee sorting keeps zero, missing and currencies distinct", async ({ page }) => {
  await seed(page); await page.goto("/journal?tab=trades"); await allColumns(page);
  await table(page).getByRole("columnheader", { name: "Комиссия", exact: true }).getByRole("button").click();
  await table(page).getByRole("columnheader", { name: "Комиссия", exact: true }).getByRole("button").click();
  const firstDay = table(page).locator("tbody").first();
  expect(await firstDay.locator("tr[data-trade-id]").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-trade-id")))).toEqual(["gold-loss", "eur-win", "euro-account"]);
});
test("J2.1.1-B: 1 percent, no invented base, live net R, manual priority, currency and reload", async ({ page }) => {
  await seed(page); await page.goto("/journal?tab=trades");
  await page.getByRole("button", { name: "Добавить сделку", exact: true }).first().click();
  await page.getByTestId("instrument-input").fill("AUDUSD");
  const pct = drawer(page).getByRole("textbox", { name: "Риск (%)", exact: true });
  const cash = drawer(page).getByRole("textbox", { name: ru.journal.addTradeModal.riskAmountLabel, exact: true });
  const r = drawer(page).getByRole("textbox", { name: ru.journal.resultRLabel, exact: true });
  const pnl = page.locator("input[placeholder='150 / -50']");
  await expect(pct).toHaveValue("1"); await pnl.fill("250"); await expect(cash).toHaveValue(""); await expect(r).toHaveValue("");
  await pct.fill("0.5"); await expect(cash).toHaveValue(""); await cash.fill("100"); await expect(r).toHaveValue("2.5");
  await pnl.fill("-100"); await expect(r).toHaveValue("-1"); await pnl.fill("0"); await expect(r).toHaveValue("0");
  await pnl.fill("50"); await expect(r).toHaveValue("0.5"); await cash.fill("50"); await expect(r).toHaveValue("1");
  await drawer(page).getByRole("button", { name: ru.journal.addTradeModal.sectionRisk, exact: false }).click();
  await drawer(page).getByRole("textbox", { name: ru.journal.addTradeModal.feesLabel, exact: true }).fill("10"); await expect(r).toHaveValue("1");
  await r.fill("7"); await pnl.fill("250"); await cash.fill("100"); await expect(r).toHaveValue("7");
  await drawer(page).getByRole("button", { name: ru.journal.professional.enableAutoR }).click(); await expect(r).toHaveValue("2.5");
  await pickOption(page, "account-select", "Second EUR (EUR)"); await expect(r).toHaveValue("2.5");
  await save(page); const record = (await rows(page)).find(row => row.instrument === "AUDUSD")!;
  expect(record).toMatchObject({ riskPercent: .5, riskAmount: 100, pnlMoney: 250, fees: 10, rMultiple: 2.5, accountId: "eur" });
  await page.reload(); await table(page).getByText("AUDUSD", { exact: true }).locator("visible=true").first().click();
  await page.getByTestId("trade-quick-view").getByRole("button", { name: "Редактировать", exact: true }).click();
  await expect(pct).toHaveValue("0.5"); await expect(r).toHaveValue("2.5");
});
test("J2.1.1-B: history is never defaulted or recalculated without opt-in", async ({ page }) => {
  await seed(page); await edit(page); const before = (await rows(page))[0];
  await expect(drawer(page).getByRole("textbox", { name: "Риск (%)", exact: true })).toHaveValue("0.5");
  await page.locator("input[placeholder='150 / -50']").fill("500");
  await expect(drawer(page).getByRole("textbox", { name: ru.journal.resultRLabel, exact: true })).toHaveValue("2");
  await save(page); expect((await rows(page))[0]).toMatchObject({ rMultiple: 2, riskPercent: .5, fees: 10, strategyVersion: before.strategyVersion });
});
test("J2.1.1-B: a smaller percent plan cap supplies the default, R caps do not invent percent", async ({ page }) => {
  await seed(page);
  await page.addInitScript(() => { const data = JSON.parse(localStorage.getItem("ayra_journal_v1")!); data.plans = [{ date: "2026-11-28", bias: [], levels: [], events: [], checklist: [], limits: { maxRiskPerTrade: { type: "percent", value: .5 } }, createdAt: "2026-11-28T08:00:00Z" }]; localStorage.setItem("ayra_journal_v1", JSON.stringify(data)); });
  await page.goto("/journal?tab=trades"); await page.getByRole("button", { name: "Добавить сделку", exact: true }).first().click();
  await expect(drawer(page).getByRole("textbox", { name: "Риск (%)", exact: true })).toHaveValue("0.5");
});
for (const lang of ["ru", "en"] as const) for (const width of [360, 390, 768, 1024, 1440]) test(`J2.1.1-B: ${lang} ${width}, columns, mobile quick view, keyboard and screenshots`, async ({ page }) => {
  await seedJournalV2(page, lang); await page.setViewportSize({ width, height: 1000 }); await page.goto("/journal?tab=trades");
  const p = (lang === "ru" ? ru : en).journal.professional;
  const screen = async (name: string) => { if (process.env.AYRA_J211B_SCREENS && [360, 390, 1440].includes(width)) { if (name !== "quick-view" && name !== "columns") await table(page).evaluate(node => node.scrollIntoView({ block: "start" })); const root = process.env.AYRA_J211B_SCREENS; fs.mkdirSync(root, { recursive: true }); await page.screenshot({ path: path.join(root, `${lang}-${width}-${name}.png`), fullPage: true }); } };
  await expect(table(page)).toContainText("EURUSD"); await screen("default-list");
  if (width >= 768) {
    await allColumns(page, lang); await expect(table(page).getByRole("columnheader", { name: p.labels.riskPercent, exact: true })).toBeVisible();
    await screen("expanded-list");
    const region = table(page).getByRole("region", { name: p.table, exact: true });
    await region.evaluate(node => { node.scrollLeft = 700; });
    await screen("financial-columns");
    expect(await region.evaluate(node => node.scrollLeft)).toBeGreaterThan(0);
    await region.evaluate(node => { node.scrollLeft = 0; });
    await table(page).getByRole("button", { name: p.columns, exact: true }).focus(); await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: p.columns, exact: true }); await expect(dialog).toBeVisible(); await screen("columns"); await page.keyboard.press("Escape");
    await expect(table(page).getByRole("button", { name: p.columns, exact: true })).toBeFocused();
  } else await expect(table(page).getByRole("button", { name: p.columns, exact: true })).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await table(page).getByRole("radio", { name: lang === "ru" ? "По дням" : "By day", exact: true }).click();
  await page.getByTestId("trade-day").locator("summary").first().focus(); await page.keyboard.press("Enter"); await screen("days");
  await table(page).getByText("EURUSD", { exact: true }).locator("visible=true").first().click(); await expect(page.getByTestId("trade-quick-view")).toBeVisible(); await screen("quick-view");
  await page.keyboard.press("Escape"); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const d = lang === "ru" ? ru : en;
  await page.getByRole("button", { name: width < 640 ? d.journal.overview.addTrade : d.home.quickActions.addTrade, exact: true }).first().click();
  await page.getByTestId("instrument-input").fill("AUDUSD");
  await page.locator("input[placeholder='150 / -50']").fill("250");
  await expect(drawer(page).getByRole("textbox", { name: d.journal.resultRLabel, exact: true })).toHaveValue("");
  await drawer(page).getByRole("textbox", { name: d.journal.addTradeModal.riskAmountLabel, exact: true }).fill("100");
  await expect(drawer(page).getByRole("textbox", { name: d.journal.resultRLabel, exact: true })).toHaveValue("2.5");
  await expect(drawer(page).getByRole("textbox", { name: p.labels.riskPercent, exact: true })).toHaveValue("1");
  if (process.env.AYRA_J211B_SCREENS && [360, 390, 1440].includes(width)) await page.screenshot({ path: path.join(process.env.AYRA_J211B_SCREENS, `${lang}-${width}-auto-risk-editor.png`), fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
