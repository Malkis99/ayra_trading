import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { completeOnboarding } from "../e2e/helpers/onboarding";
import { signIn, TEST_PASSWORD } from "../e2e/helpers/auth";

const FAKE_SUPABASE = "http://127.0.0.1:54329";

// Q4.7-Б1 (docs/q4-7-b1-account-deletion-storage.md): «Delete account» in the settings. The fake server stands in for
// 0023's steps, the Storage API with the service key and the auth admin API. Synthetic accounts and files only.

type Deletion = { exists: boolean; deletion: { state: string; listed: number; attempts: number; lastError: string | null } | null; deletedUsers: string[] };
const deletion = async (request: APIRequestContext, email: string) =>
  (await (await request.get(`${FAKE_SUPABASE}/__test/account-deletion?email=${encodeURIComponent(email)}`)).json()) as Deletion;
/** every file in the bucket; with a user id: the files in that account's folder (by path: works after the account is gone) */
const files = async (request: APIRequestContext, userId?: string) =>
  ((await (await request.get(`${FAKE_SUPABASE}/__test/storage`)).json()) as { files: Array<{ path: string }> }).files.map((f) => f.path)
    .filter((p) => !userId || p.startsWith(`${userId}/`));
const putFiles = async (request: APIRequestContext, email: string, n: number) => {
  for (let i = 0; i < n; i++) {
    await request.post(`${FAKE_SUPABASE}/__test/storage-put?email=${encodeURIComponent(email)}&name=shot${i}.webp`, { data: Buffer.from(`img${i}`), headers: { "content-type": "image/webp" } });
  }
};
const live = async (request: APIRequestContext, email: string) =>
  ((await (await request.get(`${FAKE_SUPABASE}/__test/live-sessions?email=${encodeURIComponent(email)}`)).json()) as { live: number }).live;

const accountKeys = (page: Page, userId: string) => page.evaluate((u) => Object.keys(localStorage).filter((k) => k.startsWith(`ayra:${u}:`)), userId);
async function account(page: Page, request: APIRequestContext, prefix: string) {
  const email = `${prefix}_${Date.now()}_${Math.round(Math.random() * 1e4)}@example.com`;
  await signIn(page, email);
  await completeOnboarding(page, `Dl${Date.now() % 100000}`);
  const userId = (await (await request.get(`${FAKE_SUPABASE}/__test/profile?email=${encodeURIComponent(email)}`)).json()).id as string;
  return { email, userId };
}
async function openDelete(page: Page) {
  await page.goto("/settings/account");
  await page.getByTestId("delete-account-open").click();
  await expect(page.getByTestId("delete-account-dialog")).toBeVisible();
}

test.describe("Q4.7-Б1 deleting one's own account (fake Supabase)", () => {
  test.use({ reducedMotion: "reduce" });
  test.setTimeout(150_000);
  test.afterEach(async ({ request }) => {
    await request.get(`${FAKE_SUPABASE}/__test/storage-fail-delete?n=0`);
  });

  test("the whole path: what is deleted is shown, the typed word and the password are required; files, account and this device's copy go; another account is untouched", async ({ page, request, browser }) => {
    // another account with its own files and a file whose folder starts like the first one's
    const otherCtx = await browser.newContext();
    const otherPage = await otherCtx.newPage();
    const b = await account(otherPage, request, "DelKeep");
    await putFiles(request, b.email, 2);
    const a = await account(page, request, "DelA");
    await putFiles(request, a.email, 3);
    await request.post(`${FAKE_SUPABASE}/__test/storage-plant?owner=${encodeURIComponent(b.email)}&path=${a.userId}0/lookalike.webp`);
    // a second device of A
    const secondCtx = await browser.newContext();
    const second = await secondCtx.newPage();
    await signIn(second, a.email);
    await second.waitForURL((u) => !u.pathname.startsWith("/login") && !u.pathname.startsWith("/auth"), { timeout: 30_000 });
    await expect.poll(() => live(request, a.email)).toBe(2);

    await openDelete(page);
    const dialog = page.getByTestId("delete-account-dialog");
    await expect(dialog).toContainText("Скриншоты сделок в облаке");
    await expect(dialog).toContainText("Восстановить ничего будет нельзя");
    // one click is not enough: the word first
    await expect(page.getByTestId("delete-account-submit")).toBeDisabled();
    await page.getByTestId("delete-account-phrase").fill("удалить");
    await expect(page.getByTestId("delete-account-submit")).toBeDisabled();
    await page.getByTestId("delete-account-phrase").fill("УДАЛИТЬ");
    // a wrong password: nothing starts
    await page.getByTestId("delete-account-password").fill("not-the-password");
    await page.getByTestId("delete-account-submit").click();
    await expect(page.getByTestId("delete-account-error")).toHaveAttribute("data-code", "wrong_password");
    expect((await deletion(request, a.email)).deletion).toBeNull();
    expect(await files(request, a.userId)).toHaveLength(3);

    await page.getByTestId("delete-account-password").fill(TEST_PASSWORD);
    await page.getByTestId("delete-account-submit").click();
    await page.waitForURL((u) => u.pathname === "/login", { timeout: 30_000 });
    const after = await deletion(request, a.email);
    expect(after.exists).toBe(false);
    expect(after.deletedUsers).toContain(a.userId);
    expect(await files(request, a.userId)).toEqual([]);
    // this device's copy of A is erased; the other account keeps its files (the look-alike folder too)
    expect(await page.evaluate((u) => Object.keys(localStorage).filter((k) => k.startsWith(`ayra:${u}:`)), a.userId)).toEqual([]);
    const all = await files(request);
    expect(all.filter((p) => p.startsWith(`${b.userId}/`))).toHaveLength(2);
    expect(all).toContain(`${a.userId}0/lookalike.webp`);
    // the second device is signed out (its session ended); the account cannot be signed in again
    expect(await live(request, a.email)).toBe(0);
    await otherCtx.close();
    await secondCtx.close();
  });

  test("some files cannot be removed: «retry» with what is left, the account kept and closed to writes; the retry finishes", async ({ page, request }) => {
    const a = await account(page, request, "DelRetry");
    await putFiles(request, a.email, 5);
    await request.get(`${FAKE_SUPABASE}/__test/storage-fail-delete?n=50`); // the Storage API fails for every file now
    await openDelete(page);
    await page.getByTestId("delete-account-phrase").fill("УДАЛИТЬ");
    await page.getByTestId("delete-account-password").fill(TEST_PASSWORD);
    await page.getByTestId("delete-account-submit").click();
    await expect(page.getByTestId("delete-account-error")).toHaveAttribute("data-code", "storage_error");
    await expect(page.getByTestId("delete-account-left")).toContainText("5");
    const mid = await deletion(request, a.email);
    expect(mid).toMatchObject({ exists: true, deletion: { state: "files_listed", listed: 5, lastError: "storage_error" } });
    // closed to writes while it is unfinished: an upload from this account is refused
    const upload = await page.evaluate(async (u) => {
      const raw = Object.keys(localStorage).find((k) => k.includes("auth-token"));
      const token = raw ? JSON.parse(localStorage.getItem(raw) || "{}").access_token : null;
      const r = await fetch(`http://127.0.0.1:54329/storage/v1/object/journal-attachments/${u}/late.webp`, {
        method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "image/webp" }, body: "x" });
      return r.status;
    }, a.userId);
    expect(upload).toBe(400);
    expect(await files(request, a.userId)).toHaveLength(5);
    // the page again: the unfinished deletion is shown and can be continued
    await page.goto("/settings/account");
    await expect(page.getByTestId("delete-account-unfinished")).toBeVisible();
    await expect(page.getByTestId("delete-account-open")).toContainText("Продолжить удаление");
    await request.get(`${FAKE_SUPABASE}/__test/storage-fail-delete?n=0`);
    await page.getByTestId("delete-account-open").click();
    await expect(page.getByTestId("delete-account-resuming")).toBeVisible();
    await page.getByTestId("delete-account-phrase").fill("УДАЛИТЬ");
    await page.getByTestId("delete-account-password").fill(TEST_PASSWORD);
    await page.getByTestId("delete-account-submit").click();
    await page.waitForURL((u) => u.pathname === "/login", { timeout: 30_000 });
    expect((await deletion(request, a.email)).exists).toBe(false);
    expect(await files(request, a.userId)).toEqual([]);
  });

  test("an old sign-in without a proof: asked to confirm it is them, nothing starts; the password is enough", async ({ page, request }) => {
    const email = `DelOld_${Date.now()}_${Math.round(Math.random() * 1e4)}@example.com`;
    await request.get(`${FAKE_SUPABASE}/__test/auth-age?email=${encodeURIComponent(email)}&seconds=1800`); // its sign-ins count as 30 minutes old
    await signIn(page, email);
    await completeOnboarding(page, `Do${Date.now() % 100000}`);
    const userId = (await (await request.get(`${FAKE_SUPABASE}/__test/profile?email=${encodeURIComponent(email)}`)).json()).id as string;
    await putFiles(request, email, 1);
    await openDelete(page);
    await page.getByTestId("delete-account-phrase").fill("УДАЛИТЬ");
    await page.getByTestId("delete-account-submit").click();
    await expect(page.getByTestId("delete-account-error")).toHaveAttribute("data-code", "reauth_required");
    expect((await deletion(request, email)).deletion).toBeNull();
    expect(await files(request, userId)).toHaveLength(1);
    await page.getByTestId("delete-account-password").fill(TEST_PASSWORD);
    await page.getByTestId("delete-account-submit").click();
    await page.waitForURL((u) => u.pathname === "/login", { timeout: 30_000 });
    expect((await deletion(request, email)).exists).toBe(false);
    expect(await files(request, userId)).toEqual([]);
    await request.get(`${FAKE_SUPABASE}/__test/auth-age?email=${encodeURIComponent(email)}&seconds=0`);
  });

  test("a sign-in a moment ago is no proof (P5): asked to confirm; a one-time code from the e-mail is — a wrong one is not", async ({ page, request }) => {
    const a = await account(page, request, "DelFresh");
    await putFiles(request, a.email, 1);
    await openDelete(page);
    await page.getByTestId("delete-account-phrase").fill("УДАЛИТЬ");
    await page.getByTestId("delete-account-submit").click();
    await expect(page.getByTestId("delete-account-error")).toHaveAttribute("data-code", "reauth_required");
    expect((await deletion(request, a.email)).deletion).toBeNull();
    // the code instead of the password: the letter comes only after the typed word, then the code is checked by the auth server
    await page.getByTestId("delete-account-switch-proof").click();
    await expect(page.getByTestId("delete-account-submit")).toBeDisabled();
    await page.getByTestId("delete-account-send-code").click();
    await expect(page.getByTestId("delete-account-code-sent")).toContainText(a.email);
    const code = (await (await request.get(`${FAKE_SUPABASE}/__test/last-code?email=${encodeURIComponent(a.email)}`)).json()).code as string;
    const wrong = code === "111111" ? "222222" : "111111";
    await page.getByTestId("delete-account-code").fill(wrong);
    await page.getByTestId("delete-account-submit").click();
    await expect(page.getByTestId("delete-account-error")).toHaveAttribute("data-code", "code_invalid");
    expect((await deletion(request, a.email)).deletion).toBeNull();
    await page.getByTestId("delete-account-code").fill(code);
    await page.getByTestId("delete-account-submit").click();
    await page.waitForURL((u) => u.pathname === "/login", { timeout: 30_000 });
    expect((await deletion(request, a.email)).exists).toBe(false);
    expect(await files(request, a.userId)).toEqual([]);
  });

  test("a file in the account's folder that it did not upload: stopped for a check, nothing deleted", async ({ page, request, browser }) => {
    const otherCtx = await browser.newContext();
    const b = await account(await otherCtx.newPage(), request, "DelPlanter");
    const a = await account(page, request, "DelForeign");
    await putFiles(request, a.email, 2);
    await request.post(`${FAKE_SUPABASE}/__test/storage-plant?owner=${encodeURIComponent(b.email)}&path=${a.userId}/planted.webp`);
    await openDelete(page);
    await page.getByTestId("delete-account-phrase").fill("УДАЛИТЬ");
    await page.getByTestId("delete-account-password").fill(TEST_PASSWORD);
    await page.getByTestId("delete-account-submit").click();
    await expect(page.getByTestId("delete-account-error")).toHaveAttribute("data-code", "foreign_object");
    expect((await deletion(request, a.email)).exists).toBe(true);
    expect(await files(request, a.userId)).toHaveLength(3);
    await otherCtx.close();
  });

  test("an account in the server economy (migration_pending, then cloud_active): deleted the same way", async ({ page, request }) => {
    for (const state of ["migration_pending", "cloud_active"]) {
      const a = await account(page, request, `DelEco${state.slice(0, 4)}`);
      await request.get(`${FAKE_SUPABASE}/__test/economy?email=${encodeURIComponent(a.email)}&state=${state}&sync=0&mode=study`);
      await putFiles(request, a.email, 2);
      await openDelete(page);
      await page.getByTestId("delete-account-phrase").fill("УДАЛИТЬ");
      await page.getByTestId("delete-account-password").fill(TEST_PASSWORD);
      await page.getByTestId("delete-account-submit").click();
      await page.waitForURL((u) => u.pathname === "/login", { timeout: 30_000 });
      expect((await deletion(request, a.email)).exists).toBe(false);
      expect(await files(request, a.userId)).toEqual([]);
    }
  });
  test("another device of the deleted account: told on its next visit, offered to erase its copy; erased", async ({ page, request, browser }) => {
    const a = await account(page, request, "DelOther");
    const otherCtx = await browser.newContext();
    const other = await otherCtx.newPage();
    await signIn(other, a.email);
    await other.waitForURL((u) => !u.pathname.startsWith("/login") && !u.pathname.startsWith("/auth"), { timeout: 30_000 });
    await other.goto("/quests");
    await expect.poll(async () => (await accountKeys(other, a.userId)).length).toBeGreaterThan(0);
    await openDelete(page);
    await page.getByTestId("delete-account-phrase").fill("УДАЛИТЬ");
    await page.getByTestId("delete-account-password").fill(TEST_PASSWORD);
    await page.getByTestId("delete-account-submit").click();
    await page.waitForURL((u) => u.pathname === "/login", { timeout: 30_000 });
    // the other device opens AYRA again: the auth server says the account does not exist → signed out, the copy offered
    await other.reload();
    await expect(other.getByTestId("deleted-account-notice")).toBeVisible({ timeout: 20_000 });
    expect((await accountKeys(other, a.userId)).length).toBeGreaterThan(0);
    await other.getByTestId("deleted-account-erase").click();
    await expect(other.getByTestId("deleted-account-notice")).toHaveCount(0);
    expect(await accountKeys(other, a.userId)).toEqual([]);
    await otherCtx.close();
  });

  test("another device loses the network after the offer is shown: erasing still removes the whole copy", async ({ page, request, browser }) => {
    const a = await account(page, request, "DelOffline");
    const otherCtx = await browser.newContext();
    const other = await otherCtx.newPage();
    await signIn(other, a.email);
    await other.waitForURL((u) => !u.pathname.startsWith("/login") && !u.pathname.startsWith("/auth"), { timeout: 30_000 });
    await other.goto("/quests");
    await expect.poll(async () => (await accountKeys(other, a.userId)).length).toBeGreaterThan(0);
    // a screenshot of the account kept on that device: only the full erase empties it, the fallback clears keys only
    const attachmentDb = `ayra:${a.userId}:ayra_attachments_v1`;
    const screenshots = () => other.evaluate((name) => new Promise<number>((resolve, reject) => {
      const r = indexedDB.open(name);
      r.onupgradeneeded = () => { r.result.createObjectStore("attachments", { keyPath: "id" }).put({ id: "shot-1", tradeId: "t1" }); };
      r.onerror = () => reject(r.error);
      r.onsuccess = () => {
        const db = r.result, n = db.transaction("attachments").objectStore("attachments").count();
        n.onsuccess = () => { db.close(); resolve(n.result); }; n.onerror = () => { db.close(); reject(n.error); };
      };
    }), attachmentDb);
    expect(await screenshots()).toBe(1);
    await openDelete(page);
    await page.getByTestId("delete-account-phrase").fill("УДАЛИТЬ");
    await page.getByTestId("delete-account-password").fill(TEST_PASSWORD);
    await page.getByTestId("delete-account-submit").click();
    await page.waitForURL((u) => u.pathname === "/login", { timeout: 30_000 });
    await other.reload();
    await expect(other.getByTestId("deleted-account-notice")).toBeVisible({ timeout: 20_000 });
    await other.waitForLoadState("networkidle");
    const failedChunks: string[] = [];
    other.on("requestfailed", (r) => { if (r.url().includes("/_next/static/")) failedChunks.push(r.url()); });
    await otherCtx.setOffline(true);
    await other.getByTestId("deleted-account-erase").click();
    await expect(other.getByTestId("deleted-account-notice")).toHaveCount(0);
    expect(await accountKeys(other, a.userId)).toEqual([]);
    expect(await screenshots()).toBe(0);
    expect(failedChunks).toEqual([]);
    await otherCtx.close();
  });

  test("a second tab of the deleting device never writes the deleted account again", async ({ page, request, context }) => {
    const a = await account(page, request, "DelTabs");
    const tab2 = await context.newPage();
    await tab2.goto("/quests");
    await expect(tab2.getByTestId("missions")).toBeVisible();
    await openDelete(page);
    await page.getByTestId("delete-account-phrase").fill("УДАЛИТЬ");
    await page.getByTestId("delete-account-password").fill(TEST_PASSWORD);
    await page.getByTestId("delete-account-submit").click();
    await page.waitForURL((u) => u.pathname === "/login", { timeout: 30_000 });
    // the other tab saves its copy when it signs out or goes away: still nothing of the account comes back
    await tab2.evaluate(() => window.dispatchEvent(new Event("beforeunload")));
    await tab2.close();
    await page.waitForTimeout(1000);
    expect(await accountKeys(page, a.userId)).toEqual([]);
    expect(await page.evaluate((u) => JSON.parse(localStorage.getItem("ayra_deleted_accounts") || "[]").includes(u), a.userId)).toBe(true);
  });

  test("a sign-in by another method (OAuth): the password is asked even right after it", async ({ page, request }) => {
    const email = `DelOauth_${Date.now()}_${Math.round(Math.random() * 1e4)}@example.com`;
    await request.get(`${FAKE_SUPABASE}/__test/auth-method?email=${encodeURIComponent(email)}&method=oauth`);
    await signIn(page, email);
    await completeOnboarding(page, `Dz${Date.now() % 100000}`);
    await openDelete(page);
    await page.getByTestId("delete-account-phrase").fill("УДАЛИТЬ");
    await page.getByTestId("delete-account-submit").click();
    await expect(page.getByTestId("delete-account-error")).toHaveAttribute("data-code", "reauth_required");
    expect((await deletion(request, email)).deletion).toBeNull();
    await page.getByTestId("delete-account-password").fill(TEST_PASSWORD);
    await page.getByTestId("delete-account-submit").click();
    await page.waitForURL((u) => u.pathname === "/login", { timeout: 30_000 });
    expect((await deletion(request, email)).exists).toBe(false);
    await request.get(`${FAKE_SUPABASE}/__test/auth-method?email=${encodeURIComponent(email)}&method=password`);
  });
});
