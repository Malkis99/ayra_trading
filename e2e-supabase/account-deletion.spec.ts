import { test, expect, type APIRequestContext, type Browser, type Page } from "@playwright/test";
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
/**
 * Every kind of local copy a device keeps for a space, written straight into the browser's databases: a screenshot, a
 * Plan draft (J2.3) and a Market Focus entry. The databases are created with the app's own schema when absent.
 */
function seedCopy(page: Page, spaceId: string, attachmentDb: string | null) {
  return page.evaluate(async ({ spaceId, attachmentDb }) => {
    const put = (name: string, version: number, upgrade: (db: IDBDatabase) => void, stores: string[], write: (tx: IDBTransaction) => void) =>
      new Promise<void>((resolve, reject) => {
        const r = indexedDB.open(name, version);
        r.onupgradeneeded = () => upgrade(r.result);
        r.onerror = () => reject(r.error);
        r.onsuccess = () => {
          const db = r.result, tx = db.transaction(stores, "readwrite");
          write(tx);
          tx.oncomplete = () => { db.close(); resolve(); };
          tx.onerror = () => reject(tx.error);
        };
      });
    if (attachmentDb) {
      await put(attachmentDb, 1, (db) => { if (!db.objectStoreNames.contains("attachments")) db.createObjectStore("attachments", { keyPath: "id" }); },
        ["attachments"], (tx) => tx.objectStore("attachments").put({ id: "shot-" + spaceId, tradeId: "t1" }));
    }
    await put("ayra-plan-drafts", 1, (db) => { if (!db.objectStoreNames.contains("drafts")) db.createObjectStore("drafts", { keyPath: "id" }); },
      ["drafts"], (tx) => tx.objectStore("drafts").put({ id: "draft-" + spaceId, scope: spaceId, kind: "day", key: "2026-12-01", base: null, value: {} }));
    await put("ayra_market_focus_v1", 2, (db) => {
      if (!db.objectStoreNames.contains("entries")) db.createObjectStore("entries", { keyPath: ["spaceId", "instrumentId"] });
      if (!db.objectStoreNames.contains("preferences")) db.createObjectStore("preferences", { keyPath: "spaceId" });
      if (!db.objectStoreNames.contains("spaces")) db.createObjectStore("spaces", { keyPath: "spaceId" });
    }, ["entries"], (tx) => tx.objectStore("entries").put({ spaceId, instrumentId: "eurusd" }));
  }, { spaceId, attachmentDb });
}
/** What is left of one space's copy on the device (an absent database counts as empty and is not created). */
function copyLeft(page: Page, userId: string | null) {
  return page.evaluate(async (userId) => {
    const spaceId = userId ? "account:" + userId : "guest";
    const count = (name: string, store: string, match: (v: { scope?: string; spaceId?: string }) => boolean) => new Promise<number>((resolve, reject) => {
      let absent = false;
      const r = indexedDB.open(name);
      r.onupgradeneeded = () => { absent = true; r.transaction!.abort(); };
      r.onerror = () => (absent ? resolve(0) : reject(r.error));
      r.onsuccess = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains(store)) { db.close(); resolve(0); return; }
        const all = db.transaction(store).objectStore(store).getAll();
        all.onsuccess = () => { db.close(); resolve((all.result as Array<{ scope?: string; spaceId?: string }>).filter(match).length); };
        all.onerror = () => { db.close(); reject(all.error); };
      };
    });
    return {
      keys: userId ? Object.keys(localStorage).filter((k) => k.startsWith("ayra:" + userId + ":")).length : null,
      screenshots: userId ? await count("ayra:" + userId + ":ayra_attachments_v1", "attachments", () => true) : null,
      drafts: await count("ayra-plan-drafts", "drafts", (v) => v.scope === spaceId),
      focus: await count("ayra_market_focus_v1", "entries", (v) => v.spaceId === spaceId),
    };
  }, userId);
}
/**
 * A is deleted from the first device. The second device kept A's full copy (keys, a screenshot, a Plan draft, Focus) and
 * a guest copy of its own (a Plan draft, Focus); on its next visit it is told and offered to erase A's copy.
 */
async function deletedElsewhere(page: Page, request: APIRequestContext, browser: Browser, prefix: string, beforeOffer?: (other: Page) => Promise<void>) {
  const a = await account(page, request, prefix);
  const otherCtx = await browser.newContext();
  const other = await otherCtx.newPage();
  await signIn(other, a.email);
  await other.waitForURL((u) => !u.pathname.startsWith("/login") && !u.pathname.startsWith("/auth"), { timeout: 30_000 });
  await other.goto("/quests");
  await expect.poll(async () => (await accountKeys(other, a.userId)).length).toBeGreaterThan(0);
  await seedCopy(other, `account:${a.userId}`, `ayra:${a.userId}:ayra_attachments_v1`);
  await seedCopy(other, "guest", null);
  expect(await copyLeft(other, a.userId)).toMatchObject({ screenshots: 1, drafts: 1, focus: 1 });
  await openDelete(page);
  await page.getByTestId("delete-account-phrase").fill("УДАЛИТЬ");
  await page.getByTestId("delete-account-password").fill(TEST_PASSWORD);
  await page.getByTestId("delete-account-submit").click();
  await page.waitForURL((u) => u.pathname === "/login", { timeout: 30_000 });
  await beforeOffer?.(other);
  await other.reload();
  await expect(other.getByTestId("deleted-account-notice")).toBeVisible({ timeout: 20_000 });
  return { a, otherCtx, other };
}
const erased = { keys: 0, screenshots: 0, drafts: 0, focus: 0 };
const guestKept = { drafts: 1, focus: 1 };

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

  test("offline before the offer appears: erased at once without the network, the whole copy; the guest's copy stays", async ({ page, request, browser }) => {
    const { a, otherCtx, other } = await deletedElsewhere(page, request, browser, "DelOffFirst");
    // staging: this device has not heard of the deletion yet when it goes offline; then another tab of it passes the mark on
    await other.evaluate(() => localStorage.removeItem("ayra_deleted_accounts"));
    await other.reload({ waitUntil: "load" });
    await otherCtx.setOffline(true);
    // the mark arrives (repeated until the page listens: it may still be starting)
    await expect.poll(async () => {
      await other.evaluate((id) => {
        localStorage.setItem("ayra_deleted_accounts", JSON.stringify([id]));
        window.dispatchEvent(new StorageEvent("storage", { key: "ayra_deleted_accounts" }));
      }, a.userId);
      return other.getByTestId("deleted-account-notice").count();
    }, { timeout: 20_000 }).toBe(1);
    // pressed the moment it shows
    await other.getByTestId("deleted-account-erase").click();
    await expect(other.getByTestId("deleted-account-notice")).toHaveCount(0);
    expect(await copyLeft(other, a.userId)).toEqual(erased);
    expect(await copyLeft(other, null)).toMatchObject(guestKept);
    await otherCtx.close();
  });

  test("a script fetched after the page itself cannot load (a lost network, a failed chunk): an immediate erase still removes everything", async ({ page, request, browser }) => {
    // every script the page lists in its own HTML loads; any later one that holds the erase code fails, as a chunk does
    // when the network drops right after the offer shows. The erase must not depend on such a late script.
    let html = "";
    let htmlRead!: () => void;
    const htmlReady = new Promise<void>((resolve) => { htmlRead = resolve; });
    const lateErase: string[] = [];
    const { a, otherCtx, other } = await deletedElsewhere(page, request, browser, "DelNoChunk", async (other) => {
      other.on("response", async (r) => {
        if (r.request().resourceType() !== "document" || r.status() !== 200 || r.frame() !== other.mainFrame()) return;
        html = await r.text();
        htmlRead();
      });
      await other.route("**/_next/static/chunks/**", async (route) => {
        await htmlReady;
        const chunk = new URL(route.request().url()).pathname;
        if (html.includes(chunk)) return route.continue();
        const response = await route.fetch();
        const body = await response.text();
        if (body.includes("requires signing out of the account first")) {
          lateErase.push(chunk);
          return route.abort("internetdisconnected");
        }
        return route.fulfill({ response, body });
      });
    });
    expect(html).not.toBe("");
    await otherCtx.setOffline(true);
    await other.getByTestId("deleted-account-erase").click();
    await expect(other.getByTestId("deleted-account-notice")).toHaveCount(0);
    expect(await copyLeft(other, a.userId)).toEqual(erased);
    expect(await copyLeft(other, null)).toMatchObject(guestKept);
    expect(lateErase).toEqual([]);
    await otherCtx.close();
  });

  test("the browser database refuses the erase: the offer stays with the error and so does the copy; the retry erases all; a second tab is harmless", async ({ page, request, browser }) => {
    const { a, otherCtx, other } = await deletedElsewhere(page, request, browser, "DelIdbFail");
    const tab2 = await otherCtx.newPage();
    await tab2.goto("/quests");
    await expect(tab2.getByTestId("deleted-account-notice")).toBeVisible({ timeout: 20_000 });
    // the screenshots' database fails every write in this tab (a full disk, a broken database)
    await other.evaluate(() => {
      const original = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (this: IDBDatabase, names: string | string[], mode?: IDBTransactionMode, options?: IDBTransactionOptions) {
        if (mode === "readwrite" && ([] as string[]).concat(names).includes("attachments")) throw new DOMException("disk full", "QuotaExceededError");
        return original.call(this, names, mode, options);
      };
    });
    await other.getByTestId("deleted-account-erase").click();
    // the attempt is over (the button works again) and the offer is still there, with the copy it offers to erase
    await expect(other.getByTestId("deleted-account-erase")).toBeEnabled();
    await expect(other.getByTestId("deleted-account-notice")).toBeVisible();
    const half = await copyLeft(other, a.userId);
    expect(half.keys).toBeGreaterThan(0);
    expect(half.screenshots).toBe(1);
    await expect(other.getByTestId("deleted-account-erase-failed")).toBeVisible();
    // after a reload (the database works again) the offer is still made: nothing pretended the copy was gone
    await other.reload();
    await expect(other.getByTestId("deleted-account-notice")).toBeVisible({ timeout: 20_000 });
    await other.getByTestId("deleted-account-erase").click();
    await expect(other.getByTestId("deleted-account-notice")).toHaveCount(0);
    expect(await copyLeft(other, a.userId)).toEqual(erased);
    // the other tab still shows its offer; erasing again there removes nothing more and closes it
    await tab2.getByTestId("deleted-account-erase").click();
    await expect(tab2.getByTestId("deleted-account-notice")).toHaveCount(0);
    expect(await copyLeft(tab2, a.userId)).toEqual(erased);
    expect(await copyLeft(tab2, null)).toMatchObject(guestKept);
    // erasing signed nobody in again
    expect(await tab2.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("sb-") && k.endsWith("-auth-token")))).toBe(false);
    await otherCtx.close();
  });

  test("deleting on this device while its browser database refuses the erase: no «fully done», the server is not asked again, the notice finishes it", async ({ page, request }) => {
    const a = await account(page, request, "DelHereFail");
    await seedCopy(page, `account:${a.userId}`, `ayra:${a.userId}:ayra_attachments_v1`);
    const deleteCalls: string[] = [];
    // the deletion itself (a POST); the dialog only reads the state with GET
    page.on("request", (r) => { if (new URL(r.url()).pathname === "/api/account/delete" && r.method() === "POST") deleteCalls.push(r.method()); });
    await openDelete(page);
    // from now on the screenshots' database of this page fails every write (a full disk, a broken database)
    await page.evaluate(() => {
      const original = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (this: IDBDatabase, names: string | string[], mode?: IDBTransactionMode, options?: IDBTransactionOptions) {
        if (mode === "readwrite" && ([] as string[]).concat(names).includes("attachments")) throw new DOMException("disk full", "QuotaExceededError");
        return original.call(this, names, mode, options);
      };
    });
    await page.getByTestId("delete-account-phrase").fill("УДАЛИТЬ");
    await page.getByTestId("delete-account-password").fill(TEST_PASSWORD);
    await page.getByTestId("delete-account-submit").click();
    await page.waitForURL((u) => u.pathname === "/login", { timeout: 30_000 });
    // the server part is done once; the device part is said to be unfinished, and its copy is still here and offered
    await expect(page.getByTestId("toast")).toContainText("Копию на этом устройстве стереть полностью не удалось");
    expect((await deletion(request, a.email)).exists).toBe(false);
    expect(deleteCalls).toEqual(["POST"]);
    expect((await copyLeft(page, a.userId)).screenshots).toBe(1);
    await expect(page.getByTestId("deleted-account-notice")).toBeVisible({ timeout: 20_000 });
    // the database works again after a reload: the notice finishes the erase
    await page.reload();
    await page.getByTestId("deleted-account-erase").click();
    await expect(page.getByTestId("deleted-account-notice")).toHaveCount(0);
    expect(await copyLeft(page, a.userId)).toEqual(erased);
    expect(deleteCalls).toEqual(["POST"]);
  });

  test("only the browser databases still keep the copy (an older erase removed the keys first): it is still offered and erased", async ({ page, request, browser }) => {
    const { a, otherCtx, other } = await deletedElsewhere(page, request, browser, "DelIdbOnly");
    await other.evaluate((u) => Object.keys(localStorage).filter((k) => k.startsWith(`ayra:${u}:`)).forEach((k) => localStorage.removeItem(k)), a.userId);
    expect(await copyLeft(other, a.userId)).toEqual({ keys: 0, screenshots: 1, drafts: 1, focus: 1 });
    await other.reload();
    await expect(other.getByTestId("deleted-account-notice")).toBeVisible({ timeout: 20_000 });
    await other.getByTestId("deleted-account-erase").click();
    await expect(other.getByTestId("deleted-account-notice")).toHaveCount(0);
    expect(await copyLeft(other, a.userId)).toEqual(erased);
    expect(await copyLeft(other, null)).toMatchObject(guestKept);
    // nothing left: not offered again
    await other.reload({ waitUntil: "load" });
    await other.waitForTimeout(1500);
    await expect(other.getByTestId("deleted-account-notice")).toHaveCount(0);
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

// AC-4a (audit MAJOR, rounds 6 and 7): the erase after the server deletion meets another tab of the same browser still
// holding the account's Academy lock (a running write). Real IndexedDB and Web Locks: the erase gives up at its lock limit
// and must remove nothing — neither the Journal and game keys nor the Academy progress — and this device must still offer
// the erase afterwards (also after a reload and a reopened tab), even when the «deleted» list could not be written.
test.describe("AC-4a: erasing this device's copy while another tab holds the Academy lock (fake Supabase)", () => {
  test.use({ reducedMotion: "reduce" });
  test.setTimeout(180_000);

  /** Inside the page: refuses writes of the matched keys (storage full for them) until the page is reloaded or closed. */
  const refuseWrites = (tab: Page, what: "list" | "record") => tab.evaluate((which) => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      const hit = which === "list" ? key === "ayra_deleted_accounts" : key.startsWith("ayra_account_deletion:");
      if (hit) throw new DOMException("full", "QuotaExceededError");
      return setItem.call(this, key, value);
    };
  }, what);

  for (const listFails of [false, true]) test(`the lock is busy past its limit${listFails ? " and the «deleted» list cannot be written (the audit's sequence): after a reload and a reopened tab the erase is still offered" : ""}: nothing of the copy is removed; once released, the notice erases everything`, async ({ page, request }) => {
    let tab = page;
    const a = await account(tab, request, "DelLock");
    const space = `account:${a.userId}`;
    await tab.goto("/academy/risk/risk-in-money-and-percent");
    await tab.getByTestId("academy-mark").click();
    await expect(tab.getByTestId("academy-study-mark")).toHaveAttribute("data-studied", "true");
    const academy = () => tab.evaluate((s) => new Promise<string | null>((resolve) => {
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
    expect(await academy()).toContain("topic_risk_mgmt");
    await tab.evaluate((u) => localStorage.setItem(`ayra:${u}:ayra_journal_v1`, JSON.stringify({ trades: [{ id: "lock-t1" }] })), a.userId);
    // the sign-out itself releases the cloud sync lease; everything else of the copy must stay
    const content = async () => (await accountKeys(tab, a.userId)).filter((k) => !k.endsWith(":ayra_sync_lease")).sort();
    const keysBefore = await content();
    expect(keysBefore).toEqual(expect.arrayContaining([`ayra:${a.userId}:ayra_journal_v1`, `ayra:${a.userId}:ayra_demo_v1`]));

    // another tab of this browser holds the account's Academy lock (shared, as a write does) and does not let go
    const holder = await tab.context().newPage();
    await holder.goto("/favicon.ico"); // same origin, no app code running in it
    await holder.evaluate((name) => new Promise<void>((granted) => {
      void navigator.locks.request(name, { mode: "shared" }, () => {
        granted();
        return new Promise<void>((release) => { (window as unknown as { __release: () => void }).__release = release; });
      });
    }), `ayra:space-fence:${space}`);

    await openDelete(tab);
    if (listFails) await refuseWrites(tab, "list"); // storage full for the «deleted» list
    await tab.getByTestId("delete-account-phrase").fill("УДАЛИТЬ");
    await tab.getByTestId("delete-account-password").fill(TEST_PASSWORD);
    await tab.getByTestId("delete-account-submit").click();
    await tab.waitForURL((u) => u.pathname === "/login", { timeout: 30_000 });
    expect((await deletion(request, a.email)).exists).toBe(false); // the server part is done
    // the sign-out opens /login at once; the device erase reports when it gave up at the lock (5 s), not before
    await expect(tab.getByText("Копию на этом устройстве стереть полностью не удалось")).toBeVisible({ timeout: 20_000 });
    // the device erase gave up at the lock: every part of the copy is still here, nothing half-erased
    expect(await content()).toEqual(keysBefore);
    expect(await tab.evaluate((u) => localStorage.getItem(`ayra:${u}:ayra_journal_v1`), a.userId)).toContain("lock-t1");
    expect(await academy()).toContain("topic_risk_mgmt");
    const notice = () => tab.getByTestId("deleted-account-notice");
    if (listFails) {
      expect(await tab.evaluate(() => localStorage.getItem("ayra_deleted_accounts"))).toBeNull(); // the list never got the mark
      // the other tab lets go; the page is reloaded (its storage works again — nothing is set by hand): the erase is offered
      await holder.evaluate(() => (window as unknown as { __release: () => void }).__release());
      await tab.reload();
      await expect(notice()).toBeVisible({ timeout: 20_000 });
      // the tab is closed and opened again: still offered, nothing lost meanwhile
      const context = tab.context();
      await tab.close();
      tab = await context.newPage();
      await tab.goto("/login");
      await expect(notice()).toBeVisible({ timeout: 20_000 });
      expect(await content()).toEqual(keysBefore);
      expect(await academy()).toContain("topic_risk_mgmt");
    } else {
      await expect(notice()).toBeVisible({ timeout: 20_000 });
      await holder.evaluate(() => (window as unknown as { __release: () => void }).__release());
    }

    // the erase through the interface removes all of A
    await tab.getByTestId("deleted-account-erase").click();
    await expect(notice()).toHaveCount(0, { timeout: 20_000 });
    expect(await accountKeys(tab, a.userId)).toEqual([]);
    expect(await academy()).toBeNull();
    expect(await tab.evaluate((u) => localStorage.getItem(`ayra_account_deletion:${u}`), a.userId)).toBeNull(); // completed
    await tab.reload();
    await expect(notice()).toHaveCount(0);
    await holder.close();
  });

  test("storage full before the request: the deletion does not start, the account and its copy stay, the person is told why", async ({ page, request }) => {
    const a = await account(page, request, "DelFull");
    await page.evaluate((u) => localStorage.setItem(`ayra:${u}:ayra_journal_v1`, JSON.stringify({ trades: [{ id: "full-t1" }] })), a.userId);
    await openDelete(page);
    await refuseWrites(page, "record");
    await page.getByTestId("delete-account-phrase").fill("УДАЛИТЬ");
    await page.getByTestId("delete-account-password").fill(TEST_PASSWORD);
    await page.getByTestId("delete-account-submit").click();
    await expect(page.getByTestId("delete-account-error")).toHaveAttribute("data-code", "device_storage_full");
    await expect(page.getByTestId("delete-account-error")).toContainText("Удаление не начато: хранилище браузера переполнено или недоступно");
    const state = await deletion(request, a.email);
    expect(state.exists).toBe(true); // the server was not asked
    expect(state.deletion).toBeNull();
    expect(await page.evaluate((u) => localStorage.getItem(`ayra:${u}:ayra_journal_v1`), a.userId)).toContain("full-t1");
    expect(await page.evaluate(() => localStorage.getItem("ayra_deleted_accounts"))).toBeNull();
  });
});
