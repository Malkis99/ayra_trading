import { test, expect, type Page } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { pickOption } from "./helpers/forms";
import { timeZoneLabel } from "../lib/timezones";
import fs from "node:fs";
import path from "node:path";
test.use({ reducedMotion: "reduce", timezoneId: "UTC" });
const ID = "eur-win";
async function seed(page: Page, lang = "ru") {
  await page.clock.setFixedTime(new Date("2026-11-28T12:34:56.789Z"));
  await seedJournalV2(page, lang);
  await page.addInitScript(() => {
    if (sessionStorage.getItem("j211-seeded")) return;
    sessionStorage.setItem("j211-seeded", "1");
    const journal = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
    Object.assign(journal.trades[0], { openedAt: "2026-11-20T10:11:12.345Z", closedAt: "2026-11-21T11:22:33.456Z", pnlMoney: 0, rMultiple: undefined, result: "breakeven", source: "import", verification: "imported", externalId: "ticket-42", importKey: "source-ticket-42", importBatchId: "batch-42", swap: -2.15, riskPercent: 1.25, strategyVersion: 7, processScoreSnapshot: { score: 90, formulaVersion: "1.0", components: [], mistakesPenalty: 0, calculatedAt: "2026-11-21T11:22:33.456Z" }, notes: "kept ".repeat(240), entryReason: "original ".repeat(70), entryPrice: 1.123456789012345, fees: 0, takeProfit: 1e-9, futureMetadata: { keep: true } });
    localStorage.setItem("ayra_journal_v1", JSON.stringify(journal));
  });
}
const drawer = (page: Page) => page.getByTestId("add-trade-drawer");
const panel = (page: Page) => page.getByTestId("trade-date-panel");
const record = (page: Page) => page.evaluate(id => JSON.parse(localStorage.getItem("ayra_journal_v1")!).trades.find((t: { id: string }) => t.id === id), ID);
async function edit(page: Page, lang = "ru") {
  await page.goto("/journal?tab=trades");
  await page.getByTestId("trades-table").getByText("EURUSD", { exact: true }).locator("visible=true").first().click();
  await page.getByTestId("trade-quick-view").getByRole("button", { name: lang === "ru" ? "Редактировать" : "Edit", exact: true }).click();
  await expect(drawer(page)).toBeVisible();
}
async function save(page: Page, lang = "ru") {
  await drawer(page).getByRole("button", { name: lang === "ru" ? "Сохранить сделку" : "Save Trade", exact: true }).click();
  await expect(drawer(page)).toBeHidden();
}
async function timePart(page: Page, field: "opened-at" | "closed-at", part: "Часы" | "Минуты", digits: string) {
  await page.getByTestId(field).click();
  const input = panel(page).getByRole("textbox", { name: part, exact: true });
  await input.fill(""); await input.pressSequentially(digits); await expect(input).toHaveValue(digits);
  await input.press("Tab");
  await panel(page).getByRole("button", { name: "Готово", exact: true }).click();
}
for (const [field, part, digits, expected] of [
  ["opened-at", "Часы", "14", "2026-11-20T14:11:00Z"],
  ["opened-at", "Минуты", "9", "2026-11-20T10:09:00Z"],
  ["closed-at", "Часы", "16", "2026-11-21T16:22:00Z"],
  ["closed-at", "Минуты", "7", "2026-11-21T11:07:00Z"],
] as const) test(`J2.1.1: real digit entry ${field} ${part}, save/reopen/reload`, async ({ page }) => {
  await seed(page); await edit(page);
  const before = await record(page); await timePart(page, field, part, digits); await save(page);
  const after = await record(page), key = field === "opened-at" ? "openedAt" : "closedAt", other = key === "openedAt" ? "closedAt" : "openedAt";
  expect(Date.parse(after[key])).toBe(Date.parse(expected)); expect(after[other]).toBe(before[other]);
  for (const key of ["pnlMoney", "rMultiple", "fees", "swap", "entryPrice", "takeProfit", "riskPercent", "source", "verification", "externalId", "importKey", "importBatchId", "strategyVersion", "processScore", "processScoreSnapshot", "notes", "entryReason", "futureMetadata"]) expect(after[key], key).toEqual(before[key]);
  await page.reload(); await edit(page);
  await expect(page.getByTestId(field)).toHaveAttribute("data-value", expected.slice(0, 16));
});
for (const [field, date, expected] of [
  ["opened-at", "2026-11-19", "2026-11-19T10:11:00Z"],
  ["closed-at", "2026-11-22", "2026-11-22T11:22:00Z"],
] as const) test(`J2.1.1: change only date ${field} without losing the time`, async ({ page }) => {
  await seed(page); await edit(page); const before = await record(page);
  await page.getByTestId(field).click(); await panel(page).locator(`[data-date="${date}"]`).click();
  await panel(page).getByRole("button", { name: "Готово" }).click(); await save(page);
  const after = await record(page), key = field === "opened-at" ? "openedAt" : "closedAt", other = key === "openedAt" ? "closedAt" : "openedAt";
  expect(Date.parse(after[key])).toBe(Date.parse(expected)); expect(after[other]).toBe(before[other]);
});
test("J2.1.1: invalid time, close before open, unknown close and cancel never invent facts", async ({ page }) => {
  await seed(page); await edit(page); const before = await record(page);
  await page.getByTestId("closed-at").click();
  await panel(page).getByRole("textbox", { name: "Минуты" }).fill("99");
  await drawer(page).getByRole("button", { name: "Сохранить сделку", exact: true }).click();
  await expect(drawer(page)).toBeVisible(); expect(await record(page)).toEqual(before);
  await page.getByTestId("closed-at").click();
  await panel(page).getByRole("textbox", { name: "Минуты" }).fill("22");
  await panel(page).locator('[data-date="2026-11-19"]').click(); await panel(page).getByRole("button", { name: "Готово" }).click();
  await drawer(page).getByRole("button", { name: "Сохранить сделку", exact: true }).click();
  await expect(drawer(page).getByText("Закрытие раньше открытия", { exact: true })).toBeVisible();
  expect(await record(page)).toEqual(before);
  await page.getByTestId("closed-at").click(); await panel(page).getByRole("button", { name: "Очистить", exact: true }).click();
  await save(page); expect((await record(page)).closedAt).toBeUndefined(); expect((await record(page)).status).toBe("closed");
  await edit(page); await page.getByTestId("opened-at").click(); await panel(page).getByRole("textbox", { name: "Часы" }).fill("15");
  await page.keyboard.press("Escape"); await expect(drawer(page)).toBeVisible(); await page.keyboard.press("Escape");
  await expect(drawer(page)).toBeHidden(); expect((await record(page)).openedAt).toBe(before.openedAt);
});
test("J2.1.1: Now changes only its field and never saves the form", async ({ page }) => {
  await seed(page); await edit(page); const before = await record(page);
  await page.getByTestId("closed-at").click(); await panel(page).getByRole("button", { name: "Сейчас", exact: true }).click();
  await expect(page.getByTestId("closed-at")).toHaveAttribute("data-value", "2026-11-28T12:34");
  await expect(page.getByTestId("opened-at")).toHaveAttribute("data-value", "2026-11-20T10:11");
  expect(await record(page)).toEqual(before); await page.keyboard.press("Escape"); await save(page);
  expect((await record(page)).closedAt).toBe("2026-11-28T12:34:56.789Z");
});
test("J2.1.1: month navigation, keyboard dates and both timestamps save together", async ({ page }) => {
  await seed(page); await edit(page);
  await page.getByTestId("opened-at").click();
  await panel(page).getByRole("button", { name: "Следующий месяц" }).click();
  await expect(panel(page).getByRole("grid")).toHaveAttribute("aria-label", "декабрь 2026 г.");
  await panel(page).getByRole("button", { name: "Предыдущий месяц" }).click();
  await panel(page).locator('[data-date="2026-11-20"]').focus(); await page.keyboard.press("ArrowLeft"); await page.keyboard.press("Enter");
  await panel(page).getByRole("button", { name: "Готово" }).click();
  await page.getByTestId("closed-at").click(); await panel(page).locator('[data-date="2026-11-22"]').click();
  await panel(page).getByRole("button", { name: "Готово" }).click(); await save(page); await page.reload();
  expect(Date.parse((await record(page)).openedAt)).toBe(Date.parse("2026-11-19T10:11:00Z"));
  expect(Date.parse((await record(page)).closedAt)).toBe(Date.parse("2026-11-22T11:22:00Z"));
});
test("J2.1.1: crossing midnight does not silently change either calendar date", async ({ page }) => {
  await seed(page); await edit(page);
  await timePart(page, "opened-at", "Часы", "23"); await timePart(page, "opened-at", "Минуты", "59");
  await timePart(page, "closed-at", "Часы", "0"); await timePart(page, "closed-at", "Минуты", "1"); await save(page);
  expect(Date.parse((await record(page)).openedAt)).toBe(Date.parse("2026-11-20T23:59:00Z"));
  expect(Date.parse((await record(page)).closedAt)).toBe(Date.parse("2026-11-21T00:01:00Z"));
});
for (const zone of ["Asia/Tbilisi", "America/New_York", "Europe/London"]) test.describe(`Device timezone ${zone}`, () => {
  test.use({ timezoneId: zone });
  test("J2.1.1: reopening and saving unchanged never shifts instants or drops seconds", async ({ page }) => {
    await seed(page); await edit(page); const before = await record(page);
    // the device's zone, by its localised name and offset on the fixed clock (PERF-05: never the raw IANA id)
    await expect(drawer(page)).toContainText(`Время устройства: ${timeZoneLabel(zone, "ru", new Date("2026-11-28T12:34:56.789Z"))} · 24 часа`);
    await expect(drawer(page)).not.toContainText(zone); await save(page); await page.reload();
    expect((await record(page)).openedAt).toBe(before.openedAt); expect((await record(page)).closedAt).toBe(before.closedAt);
  });
  if (zone === "America/New_York") {
    test("J2.1.1: real browser preserves the second fold offset and rejects the spring gap", async ({ page }) => {
      await seed(page);
      await page.addInitScript(() => {
        if (sessionStorage.getItem("j211-dst")) return;
        sessionStorage.setItem("j211-dst", "1");
        const journal = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
        journal.trades[0].openedAt = "2026-11-01T06:30:12.345Z"; journal.trades[0].closedAt = "2026-11-02T12:00:00Z";
        localStorage.setItem("ayra_journal_v1", JSON.stringify(journal));
      });
      await edit(page); await save(page); expect((await record(page)).openedAt).toBe("2026-11-01T06:30:12.345Z");
      await edit(page); await timePart(page, "opened-at", "Минуты", "35"); await save(page);
      expect(Date.parse((await record(page)).openedAt)).toBe(Date.parse("2026-11-01T06:35:00Z"));
      // A fresh page load reads a seeded valid 01:30 just before the spring gap.
      await page.addInitScript(() => {
        if (sessionStorage.getItem("j211-spring")) return;
        sessionStorage.setItem("j211-spring", "1");
        const journal = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
        journal.trades[0].openedAt = "2026-03-08T06:30:00Z"; journal.trades[0].closedAt = "2026-03-09T12:00:00Z";
        localStorage.setItem("ayra_journal_v1", JSON.stringify(journal));
      });
      await page.reload(); await edit(page); await timePart(page, "opened-at", "Часы", "2");
      await drawer(page).getByRole("button", { name: "Сохранить сделку", exact: true }).click();
      await expect(drawer(page).getByText(/Это время пропущено/)).toBeVisible();
      expect((await record(page)).openedAt).toBe("2026-03-08T06:30:00Z");
    });
  }
});
test("J2.1.1: failed local write retains input, never closes or claims success, retry succeeds", async ({ page }) => {
  await seed(page); await edit(page); const before = await record(page);
  await timePart(page, "opened-at", "Часы", "13");
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    (window as Window & { restoreStorage?: () => void }).restoreStorage = () => { Storage.prototype.setItem = original; };
    Storage.prototype.setItem = function (key, value) { if (key.endsWith("ayra_journal_v1")) throw new DOMException("test quota", "QuotaExceededError"); return original.call(this, key, value); };
  });
  await drawer(page).getByRole("button", { name: "Сохранить сделку", exact: true }).click();
  await expect(drawer(page).getByRole("alert")).toContainText("Не удалось подтвердить сохранение");
  await expect(page.getByTestId("opened-at")).toHaveAttribute("data-value", "2026-11-20T13:11");
  expect(await record(page)).toEqual(before);
  await page.evaluate(() => (window as Window & { restoreStorage?: () => void }).restoreStorage?.());
  await save(page); expect(Date.parse((await record(page)).openedAt)).toBe(Date.parse("2026-11-20T13:11:00Z"));
});
test("J2.1.1: zero, comma decimals, account currency and no invented R", async ({ page }) => {
  await seed(page); await edit(page);
  await pickOption(page, "account-select", "Second EUR (EUR)");
  await expect(drawer(page)).toContainText("без конвертации");
  await page.locator("input[placeholder='150 / -50']").fill("-25,123456789"); await save(page);
  const after = await record(page); expect(after.pnlMoney).toBe(-25.123456789); expect(after.fees).toBe(0);
  expect(after.accountId).toBe("eur"); expect(after.rMultiple).toBeUndefined();
});
test("J2.1.1: an unknown prop closing time is warned about and never fabricated", async ({ page }) => {
  await seed(page);
  await page.addInitScript(() => {
    if (sessionStorage.getItem("j211-prop")) return;
    sessionStorage.setItem("j211-prop", "1");
    const journal = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
    journal.accounts[0].type = "prop";
    journal.accounts[0].propRules = { phaseLabel: "Test phase", initialBalance: 10000, startedAt: "2026-11-01T00:00:00Z", dayReset: { timezone: "UTC", hour: 0 }, maxDailyLoss: { type: "money", value: 500, base: "initialBalance" } };
    delete journal.trades[0].closedAt;
    localStorage.setItem("ayra_journal_v1", JSON.stringify(journal));
  });
  await edit(page); await expect(drawer(page)).toContainText("не входит в расчёт проп-лимитов");
  await save(page); expect((await record(page)).closedAt).toBeUndefined(); expect((await record(page)).pnlMoney).toBe(0);
});
test("J2.1.1: create open/closed, double Save/Add another, and unknown close stays unknown", async ({ page }) => {
  await seed(page); await page.goto("/journal?tab=trades");
  await page.getByRole("button", { name: "Добавить сделку", exact: true }).first().click();
  await page.getByTestId("instrument-input").fill("AUDUSD"); await save(page);
  let rows = await page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!).trades);
  expect(rows.filter((t: { instrument: string }) => t.instrument === "AUDUSD")).toMatchObject([{ status: "open" }]);
  expect(rows.find((t: { instrument: string }) => t.instrument === "AUDUSD").closedAt).toBeUndefined();
  await page.getByRole("button", { name: "Добавить сделку", exact: true }).first().click();
  await page.getByTestId("instrument-input").fill("NZDUSD"); await page.locator("input[placeholder='150 / -50']").fill("0");
  await drawer(page).getByRole("button", { name: "Сохранить и добавить ещё", exact: true }).dblclick();
  await expect(drawer(page)).toBeVisible(); await expect(page.locator("input[placeholder='150 / -50']")).toHaveValue("");
  rows = await page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!).trades);
  const created = rows.filter((t: { instrument: string }) => t.instrument === "NZDUSD"); expect(created).toHaveLength(1);
  expect(created[0]).toMatchObject({ status: "closed", pnlMoney: 0 }); expect(created[0].closedAt).toBeUndefined();
});
for (const lang of ["ru", "en"]) for (const width of [360, 390, 768, 1024, 1440]) {
  test(`J2.1.1: ${lang} ${width}, aligned dates and in-flow calendars, screenshots`, async ({ page }) => {
    // Match the unchanged-main screenshots exactly; richer import fixtures above test data preservation separately.
    await page.clock.setFixedTime(new Date("2026-11-28T12:34:56.789Z"));
    await seedJournalV2(page, lang); await page.setViewportSize({ width, height: 1000 }); await edit(page, lang);
    const folder = process.env.AYRA_J211_SCREENS;
    const screenshot = async (name: string) => {
      if (!folder || ![360, 390, 1440].includes(width)) return;
      fs.mkdirSync(folder, { recursive: true }); await page.screenshot({ path: path.join(folder, `${lang}-${width}-${name}.png`), animations: "disabled" });
    };
    await screenshot("edit");
    const opening = page.getByTestId("opened-at"), closing = page.getByTestId("closed-at");
    await opening.scrollIntoViewIfNeeded();
    const a = (await opening.boundingBox())!, b = (await closing.boundingBox())!;
    if (width >= 768) { expect(a.y).toBe(b.y); expect(a.width).toBe(b.width); }
    else expect(b.y).toBeGreaterThanOrEqual(a.y + a.height);
    await opening.click(); await expect(panel(page).getByRole("dialog")).toHaveCount(1);
    await panel(page).scrollIntoViewIfNeeded(); await screenshot("opening-calendar");
    expect(await panel(page).evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
    const hours = panel(page).getByRole("textbox", { name: lang === "ru" ? "Часы" : "Hours", exact: true });
    await hours.fill(""); await hours.pressSequentially("14"); await expect(hours).toHaveValue("14"); await screenshot("time-edit");
    await hours.press("Escape"); await expect(opening).toBeFocused(); await expect(drawer(page)).toBeVisible();
    await closing.click(); await expect(panel(page).getByRole("dialog")).toHaveCount(1); await panel(page).scrollIntoViewIfNeeded(); await screenshot("closing-calendar");
    const calendar = (await panel(page).boundingBox())!, d = (await drawer(page).boundingBox())!;
    expect(calendar.x).toBeGreaterThanOrEqual(d.x); expect(calendar.x + calendar.width).toBeLessThanOrEqual(d.x + d.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await page.keyboard.press("Escape"); await page.keyboard.press("Escape");
    await page.getByRole("button", { name: lang === "ru" ? /^(Добавить сделку|Сделка)$/ : /^(Add trade|Trade)$/i }).first().click();
    await screenshot("add-empty"); await page.getByTestId("instrument-input").fill("USDJPY");
    await page.locator("input[placeholder='150 / -50']").fill("120,50"); await screenshot("add-filled");
  });
}
