import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { completeOnboarding } from "../e2e/helpers/onboarding";
import { signIn } from "../e2e/helpers/auth";
import { stubTradingView } from "../e2e/helpers/tradingview";

const FAKE_SUPABASE = "http://127.0.0.1:54329";

// PERF-06: the Market's sections load their code apart from the page (components/market/lazy-tabs.ts). In one tab,
// account A → sign-out → account B → A again: every section still opens (no endless empty area), by the address and by
// the menu's links, and each account sees only its own Watchlist.

async function account(page: Page, request: APIRequestContext, email: string) {
  await signIn(page, email);
  await completeOnboarding(page, `Lz${Date.now() % 100000}`);
  return (await (await request.get(`${FAKE_SUPABASE}/__test/profile?email=${encodeURIComponent(email)}`)).json()).id as string;
}
async function signOut(page: Page) {
  await page.goto("/settings/account");
  await page.getByRole("button", { name: "Выйти", exact: true }).click();
  await page.waitForURL((u) => u.pathname === "/login", { timeout: 15_000 });
}
const ready = (page: Page, id: string) => page.locator(`[data-testid="${id}"]:not([aria-busy="true"])`).first();
const rows = (page: Page) => page.getByTestId("market-watchlist-rows").getByRole("listitem");

async function sectionsOpen(page: Page) {
  for (const [id, content] of [["chart", "market-chart"], ["economy", "market-economy"], ["watchlist", "market-watchlist"]] as const) {
    await page.locator(`#market-tab-${id}`).click();
    await expect(ready(page, content)).toBeVisible();
  }
  await expect(page.getByTestId("market-tab-loading")).toHaveCount(0);
}

test.describe("Market sections across accounts (fake Supabase)", () => {
  test.use({ reducedMotion: "reduce" });
  test.setTimeout(150_000);

  test("A → B → A in one tab: sections open, each account keeps its own Watchlist", async ({ page, request }) => {
    await stubTradingView(page.context());
    const stamp = `${Date.now()}_${Math.round(Math.random() * 1e4)}`;
    const emailA = `LazyA_${stamp}@example.com`;
    await account(page, request, emailA);
    await page.goto("/market?tab=chart");
    const watch = page.getByTestId("market-chart-watch");
    await expect(watch).toHaveAttribute("aria-pressed", "false");
    await watch.click();
    await expect(watch).toHaveAttribute("aria-pressed", "true");
    await page.locator("#market-tab-watchlist").click();
    await expect(rows(page)).toHaveCount(1);
    // through the menu's links (no reload): away to the Journal and back to the Market
    await page.locator('a[href="/journal"]:visible').first().click();
    await page.waitForURL((u) => u.pathname === "/journal");
    await page.locator('a[href="/market"]:visible').first().click();
    await page.waitForURL((u) => u.pathname === "/market");
    await sectionsOpen(page);
    await expect(rows(page)).toHaveCount(1);

    await signOut(page);
    await account(page, request, `LazyB_${stamp}@example.com`);
    await page.goto("/market?tab=watchlist");
    await expect(ready(page, "market-watchlist")).toBeVisible();
    await expect(rows(page)).toHaveCount(0);
    await sectionsOpen(page);
    await expect(rows(page)).toHaveCount(0);

    await signOut(page);
    await signIn(page, emailA);
    await page.waitForURL((u) => u.pathname !== "/login", { timeout: 15_000 });
    await page.goto("/market?tab=watchlist");
    await expect(ready(page, "market-watchlist")).toBeVisible();
    await expect(rows(page)).toHaveCount(1);
    await sectionsOpen(page);
  });
});
