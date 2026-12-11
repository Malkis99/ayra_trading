import { test, expect, type Locator, type Request } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";

async function visibleWithinRow(tab: Locator) {
  await expect.poll(() => tab.evaluate(el => {
    const box = el.getBoundingClientRect(), row = el.closest('[role="tablist"]')!.getBoundingClientRect();
    return box.left >= row.left - 1 && box.right <= row.right + 1;
  })).toBe(true);
}

for (const lang of ["ru", "en"]) for (const [route, prefix, id] of [
  ["/journal?tab=accounts", "journal", "accounts"],
  ["/market?tab=watchlist", "market", "watchlist"],
  ["/profile?tab=coins", "profile", "coins"],
  ["/academy?tab=progress", "academy", "progress"],
]) test(`${prefix} ${lang}: selected tab survives container resizing and keyboard navigation`, async ({ page }) => {
  await page.route("**/*", route => {
    const host = new URL(route.request().url()).hostname;
    return host === "localhost" || host === "127.0.0.1" ? route.continue() : route.abort();
  });
  await page.route("**/api/market-*/**", route => route.fulfill({ status: 503, json: { status: "unavailable", points: [], events: [] } }));
  const pendingMarket = new Set<Request>();
  page.on("request", request => { if (/\/api\/market-|\/rest\/v1\/market_events/.test(request.url())) pendingMarket.add(request); });
  page.on("requestfinished", request => pendingMarket.delete(request));
  page.on("requestfailed", request => pendingMarket.delete(request));
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("crash", () => errors.push("page crash"));
  await seedJournalV2(page, lang);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(route);
  const selected = page.locator(`#${prefix}-tab-${id}`);
  await expect(selected).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(`#${prefix}-panel-${id}`)).toHaveAttribute("aria-labelledby", `${prefix}-tab-${id}`);
  const row = selected.locator("..");
  const url = page.url();
  for (const width of [390, 320, 360, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: width <= 390 ? 520 : 900 });
    await visibleWithinRow(selected);
    await expect(row.getByRole("tab", { selected: true })).toHaveCount(1);
    expect(page.url()).toBe(url);
    await expect(page.locator(`#${prefix}-panel-${id}`)).toHaveAttribute("aria-labelledby", `${prefix}-tab-${id}`);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await visibleWithinRow(selected);
  await selected.focus();
  await selected.press("Home");
  const first = row.getByRole("tab").first();
  await expect(first).toBeFocused();
  await expect(first).toHaveAttribute("aria-selected", "true");
  await visibleWithinRow(first);
  const firstId = (await first.getAttribute("id"))!.replace(prefix + "-tab-", "");
  await expect(page).toHaveURL(url => (url.searchParams.get("tab") ?? "overview") === firstId);
  await first.press("End");
  const last = row.getByRole("tab").last();
  await expect(last).toBeFocused();
  await expect(last).toHaveAttribute("aria-selected", "true");
  await visibleWithinRow(last);
  const lastId = (await last.getAttribute("id"))!.replace(prefix + "-tab-", "");
  await expect(page).toHaveURL(url => url.searchParams.get("tab") === lastId);
  await last.press("ArrowLeft");
  const previous = row.getByRole("tab").nth(await row.getByRole("tab").count() - 2);
  await expect(previous).toBeFocused();
  await visibleWithinRow(previous);
  const previousId = (await previous.getAttribute("id"))!.replace(prefix + "-tab-", "");
  // Next can paint the selected state before router.push commits the history entry.
  await expect(page).toHaveURL(url => url.searchParams.get("tab") === previousId);
  if (prefix !== "market") {
    await page.goBack();
    await expect(last).toHaveAttribute("aria-selected", "true");
    await visibleWithinRow(last);
    await page.goForward();
    await expect(previous).toHaveAttribute("aria-selected", "true");
    await visibleWithinRow(previous);
  }
  if (prefix === "market") {
    await expect(page.getByTestId("market-economy")).toBeVisible();
    // Let the mounted lazy section finish its intercepted reads before unloading it.
    await expect.poll(() => pendingMarket.size).toBe(0);
  }
  await page.reload();
  await expect(previous).toHaveAttribute("aria-selected", "true");
  await visibleWithinRow(previous);
  expect(errors).toEqual([]);
});
