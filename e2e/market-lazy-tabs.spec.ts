import { test, expect, type Page } from "@playwright/test";
import { stubTradingView } from "./helpers/tradingview";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";

// PERF-06: the Market's sections other than the Overview are no longer part of the page's first load
// (components/market/lazy-tabs.ts). Each must open as before — by a click, by the address, after a reload — online and
// offline once the page is idle; offline before that, a click breaks nothing and the section opens when the network is
// back. The Watchlist stays on the device through all of it.

test.use({ timezoneId: "Asia/Tbilisi", reducedMotion: "reduce" });

const SECTIONS = [["chart", "market-chart"], ["calendar", "market-calendar"], ["news", "market-news-tab"], ["economy", "market-economy"], ["watchlist", "market-watchlist"]] as const;
const ready = (page: Page, id: string) => page.locator(`[data-testid="${id}"]:not([aria-busy="true"])`).first();
const tab = (page: Page, id: string) => page.locator(`#market-tab-${id}`);

async function guest(page: Page, lang: "ru" | "en") {
  await stubTradingView(page.context());
  await page.addInitScript((lang) => {
    if (sessionStorage.getItem("lazy-tabs")) return;
    sessionStorage.setItem("lazy-tabs", "1");
    localStorage.clear();
    localStorage.setItem("ayra_guest_dismissed", "1");
    localStorage.setItem("ayra_lang", lang);
    localStorage.setItem("ayra_demo_v1", JSON.stringify({ name: "MarketTrader", onboarding: { status: "done", step: 5, subStep: 0, answers: {} }, profile: { timezone: "Asia/Tbilisi" } }));
  }, lang);
}

/** Page errors and our own code chunks that did not arrive, over the whole test. */
function watchLoading(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.on("requestfailed", (r) => { if (r.url().includes("/_next/static/")) problems.push(`failed: ${r.url()}`); });
  page.on("response", (r) => { if (r.url().includes("/_next/static/") && r.status() >= 400) problems.push(`${r.status()}: ${r.url()}`); });
  return problems;
}

for (const [lang, d, width] of [["ru", ru, 390], ["en", en, 1440]] as const) {
  test(`${lang} ${width}: every section opens by a click, twice, and the Overview again`, async ({ page }) => {
    const problems = watchLoading(page);
    await page.setViewportSize({ width, height: 900 });
    await guest(page, lang);
    await page.goto("/market");
    await expect(page.getByRole("heading", { level: 1, name: d.market.title })).toBeVisible();
    await expect(page.getByTestId("market-panel-overview")).toBeVisible();
    for (let round = 0; round < 2; round++) for (const [id, content] of SECTIONS) {
      await tab(page, id).click();
      await expect(tab(page, id)).toHaveAttribute("aria-selected", "true");
      await expect(ready(page, content)).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`tab=${id}`));
    }
    await tab(page, "overview").click();
    await expect(page.getByTestId("market-overview")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(problems).toEqual([]);
  });
}

for (const [id, content] of SECTIONS) test(`the address opens ${id} directly, and after a reload`, async ({ page }) => {
  const problems = watchLoading(page);
  await guest(page, "ru");
  await page.goto(`/market?tab=${id}`);
  await expect(ready(page, content)).toBeVisible();
  await page.reload();
  await expect(ready(page, content)).toBeVisible();
  await expect(page.getByTestId("market-tab-loading")).toHaveCount(0);
  expect(problems).toEqual([]);
});

test("the Watchlist is kept: an instrument added on the Chart is in the Watchlist, also after a reload", async ({ page }) => {
  await guest(page, "ru");
  await page.goto("/market?tab=chart");
  const watch = page.getByTestId("market-chart-watch");
  await expect(watch).toHaveAttribute("aria-pressed", "false");
  await watch.click();
  await expect(watch).toHaveAttribute("aria-pressed", "true");
  await tab(page, "watchlist").click();
  await expect(page.getByTestId("market-watchlist-rows").getByRole("listitem")).toHaveCount(1);
  await page.reload();
  await expect(page.getByTestId("market-watchlist-rows").getByRole("listitem")).toHaveCount(1);
});

test("page loaded, then offline: every section opens from its code fetched while idle", async ({ page, context }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await guest(page, "ru");
  await page.goto("/market");
  await expect(page.locator("html")).toHaveAttribute("data-market-tabs-warm", "1", { timeout: 15000 });
  await context.setOffline(true);
  for (const [id, content] of SECTIONS) {
    await tab(page, id).click();
    await expect(ready(page, content)).toBeVisible();
  }
  await context.setOffline(false);
  expect(errors).toEqual([]);
});

test("offline before a section's code arrived: the click breaks nothing, the section opens once the network is back", async ({ page, context }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // the page never gets idle (and the fallback timer never fires): the code is not fetched in advance
  await page.addInitScript(() => {
    window.requestIdleCallback = (() => 0) as typeof window.requestIdleCallback;
  });
  await guest(page, "ru");
  await page.goto("/market");
  await expect(page.getByTestId("market-panel-overview")).toBeVisible();
  await context.setOffline(true);
  await tab(page, "watchlist").click();
  await expect(page.getByTestId("market-tab-loading")).toBeVisible();
  await page.waitForTimeout(1000); // the fetch fails offline; nothing may crash meanwhile
  await expect(page.getByTestId("market-tab-loading")).toBeVisible();
  await tab(page, "overview").click();
  await expect(page.getByTestId("market-overview")).toBeVisible();
  await tab(page, "watchlist").click();
  await context.setOffline(false);
  await expect(ready(page, "market-watchlist")).toBeVisible({ timeout: 15000 });
  expect(errors).toEqual([]);
});

// The network comes back while a fetch begun offline is still failing: the «online» event arrives before the failure.
// The loaders listen from before the fetch, so that return of the network is not missed (the section, and a global
// modal — components/lazy-modals.ts — would otherwise wait for the next one).
test("the network comes back while the failing fetch is still on its way: the section and a modal open all the same", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.requestIdleCallback = (() => 0) as typeof window.requestIdleCallback;
  });
  await guest(page, "ru");
  await page.goto("/market");
  await expect(page.getByTestId("market-panel-overview")).toBeVisible();
  // chunks asked for while holding are kept waiting, then fail after the «online» event; later ones load normally
  let holding = false;
  const held: { abort: () => Promise<void> }[] = [];
  await page.route("**/_next/static/chunks/**", (route) => {
    if (holding) held.push({ abort: () => route.abort("internetdisconnected") });
    else void route.continue();
  });
  for (const open of [
    async () => { await tab(page, "watchlist").click(); },
    async () => { await page.keyboard.press("Control+k"); },
  ]) {
    holding = true;
    await open();
    await expect.poll(() => held.length).toBeGreaterThan(0);
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    holding = false;
    for (const r of held.splice(0)) await r.abort();
  }
  await expect(page.getByPlaceholder(ru.search.placeholder)).toBeFocused({ timeout: 15000 });
  await page.keyboard.press("Escape");
  await expect(ready(page, "market-watchlist")).toBeVisible({ timeout: 15000 });
  expect(errors).toEqual([]);
});
