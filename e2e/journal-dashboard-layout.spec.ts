import { test, expect } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import fs from "node:fs";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";
test.use({ timezoneId: "UTC", reducedMotion: "reduce" });
for (const lang of ["ru", "en"]) for (const width of [360, 390, 768, 1024, 1280, 1440, 1600]) {
  test(`dashboard layout ${lang} ${width}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-11-29T12:00:00Z"));
    await seedJournalV2(page, lang); await page.setViewportSize({ width, height: 1000 });
    await page.goto("/journal?tab=dashboard");
    await expect(page.locator('[data-metric="result"]')).toBeVisible();
    await expect(page.locator("[data-metric]")).toHaveCount(5);
    expect(await page.locator("[data-metric]").evaluateAll(nodes => nodes.map(node => node.getAttribute("data-metric")))).toEqual(["result", "winrate", "profitFactor", "avgWinLoss", "process"]);
    await expect(page.locator('[data-metric="process"]').getByRole("meter")).toHaveAttribute("aria-valuenow", "65");
    await expect(page.locator('[data-metric="profitFactor"]').getByRole("meter")).toHaveAttribute("aria-valuenow", "3");
    await expect(page.locator('[data-metric="profitFactor"]').getByRole("meter")).toHaveAttribute("aria-valuetext", /7\.50/);
    if (width >= 1280) {
      const cards = await page.locator("[data-metric]").evaluateAll(nodes => nodes.map(node => { const rect = node.getBoundingClientRect(); return { y: rect.y, height: rect.height, width: rect.width }; }));
      expect(Math.max(...cards.map(card => card.y)) - Math.min(...cards.map(card => card.y))).toBeLessThan(2);
      expect(Math.max(...cards.map(card => card.height)) - Math.min(...cards.map(card => card.height))).toBeLessThan(2);
      expect(Math.max(...cards.map(card => card.width)) - Math.min(...cards.map(card => card.width))).toBeLessThan(2);
    }
    await expect(page.getByTestId("today-panel")).toBeVisible();
    const dashboard = await page.getByTestId("dashboard-main").boundingBox(), calendar = await page.getByTestId("dashboard-calendar").boundingBox();
    expect(calendar!.width).toBeGreaterThan(dashboard!.width * .95);
    if (width >= 1280) {
      const recent = await page.getByTestId("dashboard-recent").boundingBox(), discipline = await page.getByTestId("dashboard-discipline").boundingBox(), curve = await page.getByTestId("dashboard-curve").boundingBox();
      expect(recent!.x).toBeLessThan(discipline!.x); expect(discipline!.x).toBeLessThan(curve!.x);
      expect(Math.abs(recent!.y - curve!.y)).toBeLessThan(2);
      const row = await page.getByTestId("dashboard-work-row").boundingBox();
      const gap = await page.getByTestId("dashboard-main").evaluate(el => parseFloat(getComputedStyle(el).rowGap));
      const bottom = (box: typeof recent) => box!.y + box!.height;
      expect(Math.abs(calendar!.y - bottom(row) - gap)).toBeLessThan(2);
      // No dead strip comparable to the previous 74–101 px gap below Discipline.
      for (const box of [recent, discipline, curve]) expect(calendar!.y - bottom(box)).toBeLessThanOrEqual(gap * 3);
      const plot = await page.getByTestId("dashboard-plot").boundingBox();
      expect(plot!.height).toBeLessThanOrEqual(120);
      expect(plot!.x).toBeGreaterThanOrEqual(curve!.x); expect(plot!.x + plot!.width).toBeLessThanOrEqual(curve!.x + curve!.width + 1);
    }
    const rowBox = await page.getByTestId("dashboard-work-row").boundingBox();
    const sectionGap = await page.getByTestId("dashboard-main").evaluate(el => parseFloat(getComputedStyle(el).rowGap));
    expect(Math.abs(calendar!.y - rowBox!.y - rowBox!.height - sectionGap)).toBeLessThan(2);
    const kpiGrid = await page.locator("[data-metric]").first().locator("..").boundingBox();
    expect(Math.abs(rowBox!.y - kpiGrid!.y - kpiGrid!.height - sectionGap)).toBeLessThan(2);
    const distributionBox = await page.getByTestId("dashboard-distribution").boundingBox();
    const curveBox = await page.getByTestId("dashboard-curve").boundingBox();
    expect(distributionBox!.y).toBeGreaterThan(curveBox!.y);
    expect(distributionBox!.y + distributionBox!.height).toBeLessThanOrEqual(curveBox!.y + curveBox!.height);
    for (const id of ["dashboard-recent", "dashboard-discipline", "dashboard-curve", "dashboard-calendar"]) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(dashboard!.x);
      expect(box!.x + box!.width).toBeLessThanOrEqual(dashboard!.x + dashboard!.width + 1);
    }
    const today = await page.getByTestId("today-panel").boundingBox();
    if (width >= 1440) expect(today!.x).toBeGreaterThan(dashboard!.x + dashboard!.width);
    else expect(today!.y).toBeGreaterThan(dashboard!.y + dashboard!.height - 2);
    const recent = page.getByTestId("dashboard-recent");
    const lastRow = await recent.locator("button").last().boundingBox();
    const recentBox = await recent.boundingBox();
    expect(recentBox!.y + recentBox!.height - lastRow!.y - lastRow!.height).toBeLessThan(20);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (process.env.DASHBOARD_GEOMETRY) {
      const boxes = await page.evaluate(() => {
        const ids = ["dashboard-main", "dashboard-plot", "today-panel", "dashboard-recent", "dashboard-discipline", "dashboard-curve", "dashboard-distribution", "dashboard-calendar", "dashboard-work-row"];
        const boxes = Object.fromEntries(ids.map(id => { const el = document.querySelector('[data-testid="'+id+'"]')!; const r = el.getBoundingClientRect(); return [id, { x:r.x, y:r.y, width:r.width, height:r.height, bottom:r.bottom }]; }));
        const kpi = document.querySelector("[data-metric]")!.parentElement!.getBoundingClientRect();
        const cumulative = document.querySelector('[data-testid="dashboard-curve"]')!.firstElementChild!.getBoundingClientRect();
        return { ...boxes, kpis:{x:kpi.x,y:kpi.y,width:kpi.width,height:kpi.height,bottom:kpi.bottom}, cumulative:{x:cumulative.x,y:cumulative.y,width:cumulative.width,height:cumulative.height,bottom:cumulative.bottom} };
      });
      fs.mkdirSync(process.env.DASHBOARD_GEOMETRY, { recursive: true });
      fs.writeFileSync(`${process.env.DASHBOARD_GEOMETRY}/${lang}-${width}.json`, JSON.stringify(boxes,null,2));
    }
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

test("compact daily actions and Process Score help remain keyboard accessible without writing trades", async ({ page }) => {
  await seedJournalV2(page); await page.goto("/journal?tab=dashboard");
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!));
  const help = page.locator('[data-metric="process"]').getByRole("button");
  await help.focus(); await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Process Score", exact: true })).toContainText("исторические оценки не пересчитываются");
  await page.keyboard.press("Escape"); await expect(help).toBeFocused();
  const panel = page.getByTestId("today-panel");
  await panel.getByRole("button", { name: "Сделка", exact: true }).click();
  await expect(page.getByTestId("add-trade-drawer")).toBeVisible(); await page.keyboard.press("Escape");
  await panel.getByRole("button", { name: ru.journal.overview.addNoTrade, exact: true }).click();
  await expect(page.getByTestId("no-trade-modal")).toBeVisible(); await page.keyboard.press("Escape");
  await panel.getByRole("button", { name: ru.journal.overview.addNote, exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible(); await page.keyboard.press("Escape");
  const after = await page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!));
  expect(after.trades).toEqual(before.trades); expect(after.accounts).toEqual(before.accounts);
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

for (const lang of ["ru", "en"]) for (const width of [390, 1440]) test(`Today workspace with saved plan ${lang} ${width}`, async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00Z"));
  await seedJournalV2(page, lang); await page.setViewportSize({ width, height: 1000 });
  await page.addInitScript(() => {
    if (sessionStorage.getItem("today-fixture")) return; sessionStorage.setItem("today-fixture", "1");
    const data = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
    data.trades[0].closedAt = "2026-11-29T09:00:00Z";
    data.plans = [{ date: "2026-11-29", bias: [], levels: [], events: [], limits: { maxDailyLoss: { type: "r", value: 3 } }, checklist: [{ key: "bias_defined", done: true }], createdAt: "2026-11-29T08:00:00Z", updatedAt: "2026-11-29T08:00:00Z" }];
    localStorage.setItem("ayra_journal_v1", JSON.stringify(data));
  });
  await page.goto("/journal");
  const today = page.getByTestId("today-panel");
  await expect(today).toContainText("2.00 R"); await expect(today).toContainText("3 R");
  const actions = await today.locator("button").evaluateAll(nodes => nodes.filter(node => node.parentElement?.className.includes("quickActions")).map(node => node.getBoundingClientRect().y));
  expect(actions).toHaveLength(3); expect(Math.max(...actions) - Math.min(...actions)).toBeLessThan(2);
  await expect(today.getByRole("checkbox", { name: (lang === "ru" ? ru : en).journal.tradingPlan.checklistItems.bias_defined })).toBeChecked(); await expect(today.locator("time")).toHaveAttribute("datetime", "2026-11-29");
  // Daily workspace intentionally survives analytical search and account filtering.
  await page.getByTestId("dashboard-toolbar").getByRole("textbox").fill("MISSING");
  await expect(today).toContainText("2.00 R");
  await page.getByTestId("dashboard-toolbar").getByRole("textbox").fill("");
  await today.scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  if (process.env.DASHBOARD_SHOTS) await page.screenshot({ path: `${process.env.DASHBOARD_SHOTS}/${lang}-${width}-today.png` });
});
