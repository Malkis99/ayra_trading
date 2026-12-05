import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { completeOnboarding } from "../e2e/helpers/onboarding";
import { signIn, TEST_PASSWORD } from "../e2e/helpers/auth";

const FAKE_SUPABASE = "http://127.0.0.1:54329";

// D7 — a second tab that still shows the deleted account (it has not processed the sign-out yet: here its main thread is
// busy, as a hung or throttled background tab's can be) must not lose or bring back anything: the erase of this device's copy waits until
// every tab has left the account, and is refused — removing nothing — while one has not. Real Web Locks, IndexedDB and
// fake Supabase; nothing of the deletion state is set by hand.
const exists = async (request: APIRequestContext, email: string) =>
  ((await (await request.get(`${FAKE_SUPABASE}/__test/account-deletion?email=${encodeURIComponent(email)}`)).json()) as { exists: boolean }).exists;
const accountKeys = (page: Page, userId: string) =>
  page.evaluate((u) => Object.keys(localStorage).filter((k) => k.startsWith(`ayra:${u}:`) && !k.endsWith(":ayra_sync_lease")).sort(), userId);
const academy = (page: Page, space: string) => page.evaluate((s) => new Promise<string | null>((resolve) => {
  const req = indexedDB.open("ayra_space_fence");
  req.onupgradeneeded = () => req.transaction?.abort();
  req.onerror = () => resolve(null);
  req.onsuccess = () => {
    const db = req.result;
    if (!db.objectStoreNames.contains("records")) { db.close(); resolve(null); return; }
    const get = db.transaction("records").objectStore("records").get([s, "academy-progress"]);
    get.onsuccess = () => { db.close(); resolve(typeof get.result === "string" ? get.result : null); };
    get.onerror = () => { db.close(); resolve(null); };
  };
}), space);

test.describe("D7: a stale tab of the deleted account (fake Supabase)", () => {
  test.use({ reducedMotion: "reduce" });
  test.setTimeout(180_000);

  test("a hung second tab still showing A: the erase waits and removes nothing; once that tab wakes and signs out, the notice erases everything and nothing comes back", async ({ page, request, context }) => {
    const email = `StaleTab_${Date.now()}_${Math.round(Math.random() * 1e4)}@example.com`;
    await signIn(page, email);
    await completeOnboarding(page, `St${Date.now() % 100000}`);
    const userId = (await (await request.get(`${FAKE_SUPABASE}/__test/profile?email=${encodeURIComponent(email)}`)).json()).id as string;
    const space = `account:${userId}`;
    await page.goto("/academy/risk/risk-in-money-and-percent");
    await page.getByTestId("academy-mark").click();
    await expect(page.getByTestId("academy-study-mark")).toHaveAttribute("data-studied", "true");
    await page.evaluate((u) => localStorage.setItem(`ayra:${u}:ayra_journal_v1`, JSON.stringify({ trades: [{ id: "stale-t1" }] })), userId);
    const keysBefore = await accountKeys(page, userId);

    // a second tab of A (its own renderer process)
    const stale = await context.newPage();
    await stale.goto("/journal");
    await expect(stale.locator("main").first()).toBeVisible();
    await page.goto("/settings/account");
    await page.getByTestId("delete-account-open").click();
    await page.getByTestId("delete-account-phrase").fill("УДАЛИТЬ");
    await page.getByTestId("delete-account-password").fill(TEST_PASSWORD);
    // the second tab hangs (a long task on its main thread): it keeps A open and cannot react to the sign-out meanwhile
    const hung = stale.evaluate(() => {
      const end = Date.now() + 15_000;
      while (Date.now() < end) { /* busy */ }
    });
    await page.getByTestId("delete-account-submit").click();
    await page.waitForURL((u) => u.pathname === "/login", { timeout: 30_000 });
    expect(await exists(request, email)).toBe(false); // the server part is done
    // the erase waited for the frozen tab and gave up at its limit: never «done», nothing of the copy removed
    await expect(page.getByText("Копию на этом устройстве стереть полностью не удалось")).toBeVisible({ timeout: 20_000 });
    expect(await accountKeys(page, userId)).toEqual(keysBefore);
    expect(await academy(page, space)).toContain("topic_risk_mgmt");
    await expect(page.getByTestId("deleted-account-notice")).toBeVisible({ timeout: 20_000 });

    // the tab recovers: it processes the sign-out and leaves A
    await hung;
    await stale.waitForURL((u) => u.pathname === "/login" || u.pathname === "/", { timeout: 30_000 });

    // the notice erases everything now
    await page.getByTestId("deleted-account-erase").click();
    await expect(page.getByTestId("deleted-account-notice")).toHaveCount(0, { timeout: 20_000 });
    expect(await accountKeys(page, userId)).toEqual([]);
    expect(await academy(page, space)).toBeNull();

    // the woken tab's late work (a save when it goes away, a reload) brings nothing back
    await stale.evaluate(() => window.dispatchEvent(new Event("beforeunload")));
    await stale.reload();
    await stale.close();
    await page.reload();
    expect(await accountKeys(page, userId)).toEqual([]);
    expect(await academy(page, space)).toBeNull();
    await expect(page.getByTestId("deleted-account-notice")).toHaveCount(0);
  });

  test("an ordinary sign-out with a second tab open: nothing is erased, both tabs leave A, signing back in finds the copy", async ({ page, request, context }) => {
    const email = `StaleOut_${Date.now()}_${Math.round(Math.random() * 1e4)}@example.com`;
    await signIn(page, email);
    await completeOnboarding(page, `So${Date.now() % 100000}`);
    const userId = (await (await request.get(`${FAKE_SUPABASE}/__test/profile?email=${encodeURIComponent(email)}`)).json()).id as string;
    await page.evaluate((u) => localStorage.setItem(`ayra:${u}:ayra_journal_v1`, JSON.stringify({ trades: [{ id: "keep-t1" }] })), userId);
    const other = await context.newPage();
    await other.goto("/journal");
    await page.goto("/settings/account");
    await page.getByRole("button", { name: "Выйти", exact: true }).click();
    await page.waitForURL((u) => u.pathname === "/login" || u.pathname === "/", { timeout: 30_000 });
    await other.waitForURL((u) => u.pathname === "/login" || u.pathname === "/", { timeout: 30_000 });
    await expect(page.getByTestId("deleted-account-notice")).toHaveCount(0);
    expect(await page.evaluate((u) => localStorage.getItem(`ayra:${u}:ayra_journal_v1`), userId)).toContain("keep-t1");
    await other.close();
    await signIn(page, email);
    await expect.poll(() => page.evaluate(() => location.pathname), { timeout: 30_000 }).not.toBe("/login");
    expect(await page.evaluate((u) => localStorage.getItem(`ayra:${u}:ayra_journal_v1`), userId)).toContain("keep-t1");
  });
});
