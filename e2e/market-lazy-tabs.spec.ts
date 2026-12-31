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
  await expect(page.getByTestId("market-tab-load-error")).toBeVisible();
  await page.waitForTimeout(1000); // the fetch fails offline; nothing may crash meanwhile
  await expect(page.getByTestId("market-tab-load-error")).toBeVisible();
  await tab(page, "overview").click();
  await expect(page.getByTestId("market-overview")).toBeVisible();
  await tab(page, "watchlist").click();
  await context.setOffline(false);
  await expect(ready(page, "market-watchlist")).toBeVisible({ timeout: 15000 });
  expect(errors).toEqual([]);
});

// The network comes back while a fetch begun offline is still failing: the «online» event arrives before the failure.
// The loaders listen from before the fetch, so that return of the network is not missed (the section, and a global
// modal — components/lazy-load.ts — would otherwise wait for the next one). A section's code is several files, each
// failing on its own: the try made at once after the first failure joins the others still on their way and fails with
// them, so one return of the network gives a few tries (CI, PERF-06 run 46858003913: the Watchlist stayed empty).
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
  const held: { url: string; abort: () => Promise<void> }[] = [];
  const asked: string[] = [];
  await page.route("**/_next/static/chunks/**", (route) => {
    const url = route.request().url();
    asked.push(url);
    if (holding) held.push({ url, abort: () => route.abort("internetdisconnected") });
    else void route.continue();
  });
  let joined = false;
  // each is checked before the next «online» event, which would otherwise give a stuck one another try
  for (const [open, opened] of [
    [async () => { await tab(page, "watchlist").click(); }, () => expect(ready(page, "market-watchlist")).toBeVisible({ timeout: 15000 })],
    [async () => { await page.keyboard.press("Control+k"); }, () => expect(page.getByPlaceholder(ru.search.placeholder)).toBeFocused({ timeout: 15000 })],
  ] as const) {
    holding = true;
    await open();
    await expect.poll(() => held.length).toBeGreaterThan(0);
    // the network is back (what is asked for from now on arrives), the «online» event, then the requests begun offline fail
    holding = false;
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    const [first, ...rest] = held.splice(0);
    await first.abort();
    if (rest.length) {
      // the next try has begun (its own request for the failed file) while the other files are still failing
      await expect.poll(() => asked.filter((u) => u === first.url).length).toBe(2);
      joined = true;
      for (const r of rest) await r.abort();
    }
    await opened();
  }
  expect(joined).toBe(true); // the Watchlist's code is several files: the case of a try joining failing ones was made
  await page.keyboard.press("Escape");
  await expect(ready(page, "market-watchlist")).toBeVisible();
  expect(errors).toEqual([]);
});

// A tab sent to the background: the page sees document.visibilityState "hidden" (its clocks stop) while the code asked
// for arrives; brought back, the section opens — nothing is left waiting, no endless empty area. (Headless Chromium keeps
// every tab visible and ignores a CDP freeze, so the change of visibility is what the page is shown, as a browser would.)
const setVisibility = (page: Page, state: "hidden" | "visible") =>
  page.evaluate((state) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    Object.defineProperty(document, "hidden", { configurable: true, get: () => state === "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
  }, state);

test("sent to the background while a section's code is on its way, and back: the section opens", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.requestIdleCallback = (() => 0) as typeof window.requestIdleCallback;
  });
  await guest(page, "ru");
  await page.goto("/market");
  await expect(page.getByTestId("market-panel-overview")).toBeVisible();
  let holding = true;
  const held: (() => Promise<void>)[] = [];
  await page.route("**/_next/static/chunks/**", (route) => {
    if (holding) held.push(() => route.continue());
    else void route.continue();
  });
  await tab(page, "watchlist").click();
  await expect(page.getByTestId("market-tab-loading")).toBeVisible();
  await expect.poll(() => held.length).toBeGreaterThan(0);
  await setVisibility(page, "hidden");
  holding = false;
  for (const go of held.splice(0)) await go();
  await setVisibility(page, "visible");
  await expect(ready(page, "market-watchlist")).toBeVisible();
  await expect(page.getByTestId("market-tab-loading")).toHaveCount(0);
  await setVisibility(page, "hidden");
  await setVisibility(page, "visible");
  for (const [id, content] of SECTIONS) {
    await tab(page, id).click();
    await expect(ready(page, content)).toBeVisible();
  }
  expect(errors).toEqual([]);
});

// A chunk that fails to arrive while the network is up (a missing file after a deploy): the section shows a clear
// error and a retry button instead of an endless empty area; the retry opens the section once the file is back.
// Each of the three lazy sections is checked: the error sits in the panel of the chosen section and its own code is
// what was refused and then asked for again.
for (const [id, content] of [["chart", "market-chart"], ["economy", "market-economy"], ["watchlist", "market-watchlist"]] as const) test(`the ${id} section: a chunk that fails while the network is up shows an error with a retry, and the retry opens it`, async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.requestIdleCallback = (() => 0) as typeof window.requestIdleCallback;
  });
  await guest(page, "ru");
  await page.goto("/market");
  await expect(page.locator('#market-panel-overview[role="tabpanel"]')).toBeVisible();
  await expect(page.getByRole("heading", { level: 1, name: ru.market.title })).toBeVisible(); // the page is in Russian
  await expect(page.locator("h1")).toHaveText(ru.market.title); // that heading is the h1, not another visible element
  // from now on, every chunk request fails (the network is still up: the request fails, not blocks the event loop)
  let failing = true;
  const refused: string[] = [];
  const served: string[] = [];
  await page.route("**/_next/static/chunks/**", (route) => {
    if (failing) { refused.push(route.request().url()); void route.abort("failed"); }
    else { served.push(route.request().url()); void route.continue(); }
  });
  await tab(page, id).click();
  // the error belongs to the chosen section: in its own panel, the section itself and the placeholder are absent
  const errorBox = page.locator(`#market-panel-${id} [data-testid="market-tab-load-error"]`);
  const loadingBox = page.getByTestId("market-tab-loading");
  await expect(errorBox).toBeVisible({ timeout: 15000 });
  expect(refused.length).toBeGreaterThan(0); // its code was really refused — the section did not simply load
  await expect(errorBox).toContainText(ru.market.tabLoadError);
  await expect(errorBox).not.toContainText(en.market.tabLoadError);
  await expect(errorBox.getByRole("button", { name: ru.market.retryButton })).toBeVisible();
  await expect(page.getByTestId(content)).toHaveCount(0);
  await expect(loadingBox).toHaveCount(0);
  failing = false;
  const refusedBeforeRetry = refused.length;
  await errorBox.getByRole("button", { name: ru.market.retryButton }).click();
  await expect(ready(page, content)).toBeVisible({ timeout: 15000 });
  await expect(errorBox).toHaveCount(0);
  expect(served.length).toBeGreaterThan(0); // the retry asked for the code again, and it arrived
  // what arrived after the retry is a file that had been refused before it: the same section's code was asked for again
  expect(served.some((url) => refused.slice(0, refusedBeforeRetry).includes(url))).toBe(true);
  expect(refused).toHaveLength(refusedBeforeRetry); // nothing was refused after the retry
  expect(errors).toEqual([]);
});
