import { test, expect, type Page } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";
import fs from "node:fs";
import path from "node:path";

test.use({ timezoneId: "UTC", reducedMotion: "reduce", viewport: { width: 1440, height: 1000 } });
async function seed(page: Page, lang = "ru", historical = false) {
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00Z"));
  await seedJournalV2(page, lang);
  await page.addInitScript(({ historical }) => {
    if (sessionStorage.getItem("j211c-seed")) return;
    sessionStorage.setItem("j211c-seed", "1");
    const data = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
    Object.assign(data.strategies[0], { rules: [{ id: "entry", text: "Wait for the confirmed entry", group: "entry", weight: "required" }, { id: "unused", text: "Optional exit", group: "exit", weight: "optional" }] });
    Object.assign(data.trades[0], { strategyId: "strategy", strategyVersion: historical ? 7 : 1, ruleChecks: { entry: "passed", unused: "na" }, mistakes: ["early_entry"], pnlMoney: 500, rMultiple: undefined, processScore: 85,
      processScoreSnapshot: { score: 85, formulaVersion: "1.0", components: [{ key: "rules", score: 100, weight: 100, rawContribution: 100 }], mistakesPenalty: 15, calculatedAt: "2026-11-28T12:00:00Z" } });
    localStorage.setItem("ayra_journal_v1", JSON.stringify(data));
    localStorage.setItem("ayra_journal_trade_columns_v1", JSON.stringify(["strategy", "process", "pnl", "fees", "realizedR", "session", "rules", "outcome"]));
  }, { historical });
}
const table = (page: Page) => page.getByTestId("trades-table");
const row = (page: Page) => table(page).locator('[data-trade-id="eur-win"]');
const quick = (page: Page) => page.getByTestId("trade-quick-view");
const record = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!).trades.find((trade: { id: string }) => trade.id === "eur-win"));
async function shot(page: Page, name: string) {
  const dir = process.env.AYRA_J211C_SCREENS;
  if (dir) { fs.mkdirSync(dir, { recursive: true }); await page.screenshot({ path: path.join(dir, `${name}.png`), fullPage: true }); }
}
async function openSection(page: Page, title: string) {
  // Initial editor hydration sets both values and expanded sections in one effect.
  // Read aria-expanded only after that effect, not before a click's auto-wait.
  await expect(page.getByTestId("add-trade-drawer").getByTestId("instrument-input")).not.toHaveValue("");
  const button = page.getByTestId("add-trade-drawer").getByRole("button", { name: new RegExp(title) });
  if (await button.getAttribute("aria-expanded") !== "true") await button.click();
}
test("score review: penalty explained, unchanged does not write, removing mistake recomputes on save", async ({ page }) => {
  await seed(page); await page.goto("/journal?tab=trades");
  await shot(page, "ru-1440-table");
  await row(page).getByRole("button", { name: `${ru.journal.tradesTab.viewTradeTitle}: EURUSD` }).click();
  await quick(page).getByText(ru.journal.polish.review, { exact: true }).click();
  await expect(quick(page)).toContainText("85/100"); await expect(quick(page)).toContainText("100%");
  await expect(quick(page)).toContainText("−15"); await expect(quick(page)).toContainText("Ранний вход");
  const before = await record(page);
  await quick(page).getByRole("button", { name: ru.journal.recalculateProcessBtn }).click();
  await expect(quick(page).getByRole("status")).toHaveText(ru.journal.polish.current);
  expect(await record(page)).toEqual(before);
  await shot(page, "ru-1440-score");
  await quick(page).getByRole("button", { name: "Редактировать", exact: true }).click();
  const editor = page.getByTestId("add-trade-drawer");
  await openSection(page, ru.journal.addTradeModal.sectionPsychology);
  await editor.getByRole("button", { name: "Ранний вход", exact: true }).click();
  await editor.getByRole("button", { name: "Сохранить сделку", exact: true }).click();
  await expect(editor).toBeHidden();
  expect(await record(page)).toMatchObject({ processScore: 100, strategyVersion: 1, mistakes: [], pnlMoney: 500, processScoreSnapshot: { mistakesPenalty: 0 } });
});
test("historical rules stay read-only and editor preserves strategy version and snapshot", async ({ page }) => {
  await seed(page, "ru", true); await page.goto("/journal?tab=trades");
  const before = await record(page);
  await row(page).getByRole("button", { name: "Правила: EURUSD", exact: true }).click();
  const popover = page.getByRole("dialog", { name: "Быстрое изменение: Правила", exact: true });
  await expect(popover).toContainText(ru.journal.polish.blocked); await expect(popover.getByRole("radio")).toHaveCount(0);
  await popover.getByRole("button", { name: ru.journal.polish.editor }).click();
  const editor = page.getByTestId("add-trade-drawer");
  await openSection(page, ru.journal.addTradeModal.sectionPsychology);
  await editor.getByRole("button", { name: "Ранний вход", exact: true }).click();
  await editor.getByRole("button", { name: "Сохранить сделку", exact: true }).click(); await expect(editor).toBeHidden();
  const after = await record(page);
  expect(after.strategyVersion).toBe(7); expect(after.processScoreSnapshot).toEqual(before.processScoreSnapshot);
  expect(after.ruleChecks).toEqual(before.ruleChecks);
});
test("recalculation write failure never reports success; a confirmed retry updates the displayed score", async ({ page }) => {
  await seed(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem("j211c-stale")) return;
    sessionStorage.setItem("j211c-stale", "1");
    const data = JSON.parse(localStorage.getItem("ayra_journal_v1")!); data.trades[0].processScore = 70;
    localStorage.setItem("ayra_journal_v1", JSON.stringify(data));
  });
  await page.goto("/journal?tab=trades"); await table(page).getByText("EURUSD", { exact: true }).locator("visible=true").first().click();
  const before = await record(page);
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Object.defineProperty(window, "j211cRestore", { configurable: true, value: () => { Storage.prototype.setItem = original; } });
    Storage.prototype.setItem = function(key, value) { if (key === "ayra_journal_v1") throw new DOMException("Storage denied", "QuotaExceededError"); return original.call(this, key, value); };
  });
  await quick(page).getByRole("button", { name: ru.journal.recalculateProcessBtn }).click();
  await expect(quick(page).getByRole("status")).toHaveText(ru.journal.polish.reviewError);
  expect(await record(page)).toEqual(before); await expect(quick(page)).toContainText("70/100");
  await page.evaluate(() => { (window as Window & { j211cRestore?: () => void }).j211cRestore?.(); });
  await quick(page).getByRole("button", { name: ru.journal.recalculateProcessBtn }).click();
  await expect(quick(page).getByRole("status")).toHaveText(ru.journal.polish.updated);
  await expect(quick(page)).toContainText("85/100"); expect((await record(page)).processScore).toBe(85);
});
test("an unlinked future snapshot is preserved when editing mistakes", async ({ page }) => {
  await seed(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem("j211c-future")) return;
    sessionStorage.setItem("j211c-future", "1");
    const data = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
    Object.assign(data.trades[0], { strategyId: null, strategyVersion: null });
    data.trades[0].processScoreSnapshot.formulaVersion = "2.0";
    localStorage.setItem("ayra_journal_v1", JSON.stringify(data));
  });
  await page.goto("/journal?tab=trades"); const before = await record(page);
  await table(page).getByText("EURUSD", { exact: true }).locator("visible=true").first().click();
  await quick(page).getByRole("button", { name: "Редактировать", exact: true }).click();
  await openSection(page, ru.journal.addTradeModal.sectionPsychology);
  const editor = page.getByTestId("add-trade-drawer");
  await editor.getByRole("button", { name: "Ранний вход", exact: true }).click();
  await editor.getByRole("button", { name: "Сохранить сделку", exact: true }).click(); await expect(editor).toBeHidden();
  const after = await record(page);
  expect(after.processScoreSnapshot).toEqual(before.processScoreSnapshot); expect(after.processScore).toBe(before.processScore);
  expect(after.strategyVersion).toBeNull(); expect(after.mistakes).toEqual([]);
});
test("inline session/rules/instrument: portal follows horizontal scrolling, N/A, keyboard and both layouts", async ({ page }) => {
  await seed(page); await page.goto("/journal?tab=trades");
  await row(page).getByRole("button", { name: "Правила: EURUSD", exact: true }).click();
  const rules = page.getByRole("dialog", { name: "Быстрое изменение: Правила", exact: true });
  await expect(rules).toBeVisible();
  await rules.getByRole("radiogroup", { name: "Wait for the confirmed entry" }).getByRole("radio", { name: ru.journal.addTradeModal.ruleFailed, exact: true }).click();
  await expect(rules.getByRole("status")).toHaveText(ru.journal.polish.saved);
  expect((await record(page)).processScore).toBe(0);
  await rules.getByRole("radiogroup", { name: "Wait for the confirmed entry" }).getByRole("radio", { name: ru.journal.addTradeModal.ruleNA, exact: true }).click();
  await expect(rules.getByRole("status")).toHaveText(ru.journal.polish.saved);
  expect((await record(page)).processScore).toBeNull();
  await rules.getByRole("radiogroup", { name: "Wait for the confirmed entry" }).getByRole("radio", { name: ru.journal.addTradeModal.rulePassed, exact: true }).click();
  await expect(rules.getByRole("status")).toHaveText(ru.journal.polish.saved);
  expect((await record(page)).processScore).toBe(85);
  const region = table(page).getByRole("region", { name: ru.journal.professional.table });
  await region.evaluate(node => { node.scrollLeft = 400; });
  const box = await rules.boundingBox(); expect(box!.x).toBeGreaterThanOrEqual(0); expect(box!.x + box!.width).toBeLessThanOrEqual(1440);
  await shot(page, "ru-1440-rules"); await page.keyboard.press("Escape");
  await expect(rules).toBeHidden();
  await row(page).getByRole("button", { name: "Сессия: EURUSD", exact: true }).click();
  const sessions = page.getByRole("dialog", { name: "Быстрое изменение: Сессия" });
  await sessions.getByRole("button", { name: ru.journal.sessions.london, exact: true }).click();
  await expect(sessions.getByRole("status")).toHaveText(ru.journal.polish.saved);
  expect((await record(page)).session).toBe("london");
  await page.keyboard.press("Escape");
  await row(page).getByRole("button", { name: "Инструмент: EURUSD" }).click();
  const symbols = page.getByRole("dialog", { name: "Быстрое изменение: Инструмент" });
  await symbols.getByRole("textbox").fill("USDJPY"); await symbols.getByRole("button", { name: "USDJPY", exact: true }).click();
  await expect(symbols.getByRole("status")).toHaveText(ru.journal.polish.saved);
  expect((await record(page)).instrument).toBe("USDJPY"); await page.keyboard.press("Escape");
  await table(page).getByRole("radio", { name: "По дням", exact: true }).click();
  await page.getByTestId("trade-day").locator("summary").first().click();
  await expect(row(page).locator('[data-column="session"]')).toContainText(ru.journal.sessions.london);
  await expect(quick(page)).toBeHidden();
});
for (const [lang, width] of [["ru", 390], ["en", 360], ["en", 1440]] as const) test(`compact ${lang} ${width}: values, empty R, mobile, original editor`, async ({ page }) => {
  await seed(page, lang);
  const longName = "Wait for the confirmed entry after liquidity is reached and a clear reaction follows in the selected trading session";
  if (lang === "en" && width === 360) await page.addInitScript(name => {
    const data = JSON.parse(localStorage.getItem("ayra_journal_v1")!); data.strategies[0].rules[0].text = name;
    localStorage.setItem("ayra_journal_v1", JSON.stringify(data));
  }, longName);
  await page.setViewportSize({ width, height: 1000 }); await page.goto("/journal?tab=trades");
  const dict = lang === "ru" ? ru : en;
  if (width === 1440) { await table(page).getByRole("radio", { name: dict.journal.overview.views.days, exact: true }).click(); await page.getByTestId("trade-day").locator("summary").first().click(); await shot(page, "en-1440-days"); }
  await table(page).getByText("EURUSD", { exact: true }).locator("visible=true").first().click();
  await expect(quick(page)).toContainText("500");
  await expect(quick(page).locator("dt").filter({ hasText: dict.journal.professional.labels.realizedR }).locator("..")).toContainText("—");
  await quick(page).getByText(dict.journal.polish.review, { exact: true }).click();
  await quick(page).getByRole("button", { name: dict.journal.tradesTab.editTradeBtn, exact: true }).click();
  const editor = page.getByTestId("add-trade-drawer");
  await openSection(page, dict.journal.addTradeModal.sectionContext);
  const checklist = editor.getByRole("radiogroup", { name: lang === "en" && width === 360 ? longName : "Wait for the confirmed entry" });
  await expect(checklist).toBeVisible();
  if (width < 768) await checklist.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (lang === "en" && width === 360) await shot(page, "en-360-editor");
  if (lang === "ru" && width === 390) await shot(page, "ru-390-editor");
});

for (const lang of ["ru", "en"] as const) for (const width of [360, 390, 768, 1024, 1440]) test(`refined geometry ${lang} ${width}: compact controls, rows, panels and no overflow`, async ({ page }) => {
  await seed(page, lang); await page.setViewportSize({ width, height: 900 }); await page.goto("/journal?tab=trades");
  const dict = lang === "ru" ? ru : en;
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (width >= 768) {
    const height = (await row(page).boundingBox())!.height;
    expect(height).toBeGreaterThanOrEqual(34); expect(height).toBeLessThanOrEqual(38);
    await row(page).getByRole("button", { name: `${dict.journal.polish.rules}: EURUSD`, exact: true }).click();
    const popover = page.getByRole("dialog", { name: `${dict.journal.polish.quickEdit}: ${dict.journal.polish.rules}`, exact: true });
    const panel = (await popover.boundingBox())!;
    expect(panel.x).toBeGreaterThanOrEqual(0); expect(panel.y).toBeGreaterThanOrEqual(0);
    expect(panel.x + panel.width).toBeLessThanOrEqual(width); expect(panel.y + panel.height).toBeLessThanOrEqual(900);
    expect((await popover.getByRole("radio").first().boundingBox())!.height).toBeLessThanOrEqual(32);
    // Keep the existing placement engine's inline height constraint authoritative.
    // A compact CSS skin must not override it on short desktop viewports.
    if (width === 1440) {
      await page.keyboard.press("Escape");
      await page.setViewportSize({ width, height: 480 });
      const trigger = row(page).getByRole("button", { name: `${dict.journal.polish.rules}: EURUSD`, exact: true });
      // A real click scrolls its trigger into the new viewport before opening.
      await trigger.click();
      await expect(popover).toBeVisible();
      await expect.poll(async () => {
        const bounds = await popover.boundingBox();
        return Boolean(bounds && bounds.y >= 0 && bounds.y + bounds.height <= 480);
      }).toBe(true);
      await page.setViewportSize({ width, height: 900 });
    }
    await page.keyboard.press("Escape"); await expect(popover).toBeHidden();
    await expect(row(page).getByRole("button", { name: `${dict.journal.polish.rules}: EURUSD`, exact: true })).toBeFocused();
  }
  await table(page).getByText("EURUSD", { exact: true }).locator("visible=true").first().click();
  await quick(page).getByRole("button", { name: dict.journal.tradesTab.editTradeBtn, exact: true }).click();
  const editor = page.getByTestId("add-trade-drawer");
  await openSection(page, dict.journal.addTradeModal.sectionContext);
  const control = editor.getByRole("radiogroup", { name: "Wait for the confirmed entry" });
  await control.scrollIntoViewIfNeeded();
  for (const button of await control.getByRole("radio").all()) {
    const size = (await button.boundingBox())!;
    expect(size.height).toBeGreaterThanOrEqual(width < 768 ? 40 : 28);
    expect(size.height).toBeLessThanOrEqual(width < 768 ? 42 : 32);
    expect(await button.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  }
  await page.setViewportSize({ width, height: 580 });
  const save = editor.getByRole("button", { name: dict.journal.addTradeModal.saveBtn, exact: true });
  await expect(save).toBeVisible();
  const footer = (await save.boundingBox())!;
  expect(footer.y + footer.height).toBeLessThanOrEqual(580);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
