import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { completeOnboarding } from "../e2e/helpers/onboarding";
import { signIn } from "../e2e/helpers/auth";

const FAKE_SUPABASE = "http://127.0.0.1:54329";

// PERF-04 (lib/auth/profile-read.ts): a page load of a signed-in account asked for the full profile row three times for
// the very same session (getSession, INITIAL_SESSION and the SDK's SIGNED_IN of the restored session). They now share one
// read. Never shared: another account, a new sign-in, a failed read, an explicit refresh.

/** The full-row profile reads (`select=*`) this page sends, with the account each one asks for. */
function profileReads(page: Page) {
  const ids: string[] = [];
  page.on("request", (r) => {
    const u = new URL(r.url());
    if (r.method() === "GET" && u.pathname.endsWith("/rest/v1/profiles") && u.searchParams.get("select") === "*") ids.push(u.searchParams.get("id") ?? "");
  });
  return { ids, take: () => ids.splice(0, ids.length) };
}

async function account(page: Page, request: APIRequestContext, prefix: string) {
  const email = `${prefix}_${Date.now()}_${Math.round(Math.random() * 1e4)}@example.com`;
  const nickname = `Pr${Date.now() % 100000}`;
  await signIn(page, email);
  await completeOnboarding(page, nickname);
  const userId = (await (await request.get(`${FAKE_SUPABASE}/__test/profile?email=${encodeURIComponent(email)}`)).json()).id as string;
  return { email, userId, nickname };
}
const nicknameShown = (page: Page, nickname: string) => page.getByRole("link", { name: new RegExp(nickname) }).first();
const signOutButton = (page: Page) => page.getByRole("button", { name: "Выйти", exact: true });

test.describe("PERF-04 profile reads (fake Supabase)", () => {
  test.use({ reducedMotion: "reduce" });
  test.setTimeout(150_000);

  test("a page load reads the profile once (was three times); the account's nickname is shown", async ({ page, request }) => {
    const a = await account(page, request, "ReadOnce");
    const reads = profileReads(page);
    for (const route of ["/", "/journal", "/settings/account"]) {
      reads.take();
      await page.goto(route);
      await expect(nicknameShown(page, a.nickname)).toBeVisible();
      await page.waitForTimeout(3000); // every sign-in event of the load has come by now
      expect(reads.take(), route).toEqual([`eq.${a.userId}`]);
    }
  });

  test("A signs out and B signs in on the same tab: B's own profile is read, never A's answer reused", async ({ page, request }) => {
    const a = await account(page, request, "SwitchA");
    await page.goto("/settings/account");
    await expect(nicknameShown(page, a.nickname)).toBeVisible();
    await signOutButton(page).click();
    await page.waitForURL((u) => u.pathname === "/login", { timeout: 15_000 });

    const reads = profileReads(page);
    const b = await account(page, request, "SwitchB");
    await page.goto("/settings/account");
    await expect(nicknameShown(page, b.nickname)).toBeVisible();
    await expect(page.getByRole("link", { name: new RegExp(a.nickname) })).toHaveCount(0);
    // B's sign-in read B's row; nothing was asked for A after the sign-out
    expect(reads.ids).toContain(`eq.${b.userId}`);
    expect(reads.ids).not.toContain(`eq.${a.userId}`);
  });

  test("two tabs: each tab's load reads its profile once; both show the account", async ({ page, request }) => {
    const a = await account(page, request, "Tabs");
    await page.goto("/");
    await expect(nicknameShown(page, a.nickname)).toBeVisible();
    const tab2 = await page.context().newPage();
    const reads2 = profileReads(tab2);
    await tab2.goto("/journal");
    await expect(nicknameShown(tab2, a.nickname)).toBeVisible();
    await tab2.waitForTimeout(3000);
    expect(reads2.take()).toEqual([`eq.${a.userId}`]);
    await expect(nicknameShown(page, a.nickname)).toBeVisible();
    await tab2.close();
  });

  test("a failed profile read is not kept: the app reads again and opens the page with the profile", async ({ page, request }) => {
    const a = await account(page, request, "Retry");
    const reads = profileReads(page);
    let failures = 1;
    await page.route("**/rest/v1/profiles?**", async (route) => {
      const u = new URL(route.request().url());
      if (route.request().method() === "GET" && u.searchParams.get("select") === "*" && failures > 0) {
        failures -= 1;
        await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "unavailable" }) });
        return;
      }
      await route.continue();
    });
    await page.goto("/journal");
    await page.waitForURL((u) => u.pathname === "/journal", { timeout: 30_000 });
    await expect(nicknameShown(page, a.nickname)).toBeVisible({ timeout: 30_000 });
    expect(failures).toBe(0);
    // the failed read and at least one new one
    expect(reads.ids.length).toBeGreaterThanOrEqual(2);
    expect(new Set(reads.ids)).toEqual(new Set([`eq.${a.userId}`]));
  });

  test("offline, then online again: the account stays signed in with its profile; no burst of profile reads", async ({ page, context, request }) => {
    const a = await account(page, request, "Offline");
    await page.goto("/");
    await expect(nicknameShown(page, a.nickname)).toBeVisible();
    await page.waitForTimeout(2000);
    const reads = profileReads(page);
    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    await page.waitForTimeout(1500);
    await context.setOffline(false);
    await page.evaluate(() => { window.dispatchEvent(new Event("online")); window.dispatchEvent(new Event("focus")); });
    await page.waitForTimeout(4000);
    await expect(nicknameShown(page, a.nickname)).toBeVisible();
    expect(reads.ids.length).toBeLessThanOrEqual(1);
  });
});
