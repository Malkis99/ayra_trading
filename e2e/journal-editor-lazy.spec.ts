import { test, expect, type Page } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";

// PERF-04: the Journal's own trade editor (editing a trade from its card) is no longer part of the Journal's first load.
// It takes the same lazily loaded code as the Shell's trade form (components/lazy-modals.ts): it must open and save
// exactly as before, online and offline, and never write a trade twice.

test.use({ timezoneId: "UTC", reducedMotion: "reduce" });

const editor = (page: Page) => page.getByTestId("add-trade-drawer");
const pnl = (page: Page) => editor(page).locator("input[placeholder='150 / -50']");
const trades = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!).trades as { id: string; instrument: string; pnlMoney: number }[]);

async function openEdit(page: Page, d: typeof ru) {
  await page.getByTestId("trades-table").getByText("EURUSD", { exact: true }).locator("visible=true").first().click();
  await page.getByTestId("trade-quick-view").getByRole("button", { name: d.journal.tradesTab.editTradeBtn, exact: true }).click();
}

/** Page errors and lazy chunks that did not arrive, over the whole test. */
function watchLoading(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.on("requestfailed", (r) => { if (r.url().includes("/_next/static/")) problems.push(`failed: ${r.url()}`); });
  page.on("response", (r) => { if (r.url().includes("/_next/static/") && r.status() >= 400) problems.push(`${r.status()}: ${r.url()}`); });
  return problems;
}

for (const [lang, d, width] of [["ru", ru, 390], ["en", en, 1440]] as const) {
  test(`edit from the trade card (${lang}, ${width}px): the editor opens with the trade, saves once, reopens with the saved value`, async ({ page }) => {
    const problems = watchLoading(page);
    await page.setViewportSize({ width, height: 900 });
    await seedJournalV2(page, lang);
    await page.goto("/journal?tab=trades");
    await openEdit(page, d);
    await expect(editor(page)).toBeVisible();
    await expect(editor(page).getByTestId("instrument-input")).toHaveValue("EURUSD");
    await expect(pnl(page)).toHaveValue("200");
    await pnl(page).fill("250");
    await editor(page).getByRole("button", { name: d.journal.addTradeModal.saveBtn, exact: true }).click();
    await expect(editor(page)).toBeHidden();
    const after = await trades(page);
    expect(after).toHaveLength(4);
    expect(new Set(after.map((t) => t.id)).size).toBe(4);
    expect(after.find((t) => t.id === "eur-win")).toMatchObject({ instrument: "EURUSD", pnlMoney: 250 });

    await openEdit(page, d);
    await expect(pnl(page)).toHaveValue("250");
    await page.keyboard.press("Escape");
    await expect(editor(page)).toBeHidden();
    expect(await trades(page)).toHaveLength(4);
    expect(problems).toEqual([]);
  });
}

test("an edit in progress survives the browser tab being hidden and shown again", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedJournalV2(page, "ru");
  await page.goto("/journal?tab=trades");
  await openEdit(page, ru);
  await pnl(page).fill("321");
  for (const state of ["hidden", "visible"] as const) {
    await page.evaluate((s) => {
      Object.defineProperty(document, "visibilityState", { value: s, configurable: true });
      Object.defineProperty(document, "hidden", { value: s === "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event(s === "hidden" ? "blur" : "focus"));
    }, state);
  }
  await expect(editor(page)).toBeVisible();
  await expect(pnl(page)).toHaveValue("321");
  // nothing was written by hiding and showing the tab
  expect((await trades(page)).find((t) => t.id === "eur-win")).toMatchObject({ pnlMoney: 200 });
});

test("page loaded, then offline: the editor opens from the trade card and the edit is saved once", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await seedJournalV2(page, "ru");
  await page.goto("/journal?tab=trades");
  // the editor's code is fetched once the page is idle
  await expect(page.locator("html")).toHaveAttribute("data-modals-warm", "1", { timeout: 15000 });
  await context.setOffline(true);
  await openEdit(page, ru);
  await expect(pnl(page)).toHaveValue("200");
  await pnl(page).fill("260");
  await editor(page).getByRole("button", { name: ru.journal.addTradeModal.saveBtn, exact: true }).click();
  await expect(editor(page)).toBeHidden();
  const after = await trades(page);
  expect(after).toHaveLength(4);
  expect(after.find((t) => t.id === "eur-win")).toMatchObject({ pnlMoney: 260 });
});

test("offline before the editor's code arrived: «Edit» breaks nothing, and the editor opens once the network is back", async ({ page, context }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // the page never gets idle (and the fallback timer never fires): the code is not fetched in advance
  await page.addInitScript(() => {
    window.requestIdleCallback = (() => 0) as typeof window.requestIdleCallback;
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedJournalV2(page, "ru");
  await page.goto("/journal?tab=trades");
  await expect(page.getByTestId("trades-table")).toBeVisible();
  await context.setOffline(true);
  await openEdit(page, ru);
  await page.waitForTimeout(1000); // the fetch fails offline; nothing may appear or crash meanwhile
  await expect(editor(page)).toHaveCount(0);
  await expect(page.getByTestId("trades-table")).toBeVisible();
  await context.setOffline(false);
  await expect(editor(page)).toBeVisible({ timeout: 15000 });
  await expect(pnl(page)).toHaveValue("200");
  expect(await trades(page)).toHaveLength(4);
  expect(errors).toEqual([]);
});
