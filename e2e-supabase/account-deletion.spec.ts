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
  const nick = `Dl${Date.now() % 100000}`;
  await completeOnboarding(page, nick);
  const userId = (await (await request.get(`${FAKE_SUPABASE}/__test/profile?email=${encodeURIComponent(email)}`)).json()).id as string;
  return { email, userId, nick };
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
  await deletedHere(page);
  await beforeOffer?.(other);
  await other.reload();
  await expect(other.getByTestId("deleted-account-notice")).toBeVisible({ timeout: 20_000 });
  return { a, otherCtx, other };
}
const erased = { keys: 0, screenshots: 0, drafts: 0, focus: 0 };
/**
 * The deletion is over on this device: the dialog itself sent the tab to /login after its erase (the shell's own redirect of
 * a signed-out tab would add ?next= and used to come first, while the erase still ran) and said the copy is gone.
 */
async function deletedHere(page: Page) {
  await page.waitForURL((u) => u.pathname === "/login", { timeout: 30_000 });
  expect(new URL(page.url()).search).toBe("");
  await expect(page.getByTestId("toast")).toHaveText("Аккаунт удалён"); // t.done: not «…a copy is left» (t.doneCopyLeft)
}
const guestKept = { drafts: 1, focus: 1 };

/** AUTH 2.0: the server says auth letters cannot be sent here (no SMTP yet) — what Production has today. */
const lettersOff = (page: Page) =>
  page.route("**/api/auth/capabilities", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ email: false, captchaSiteKey: null }) }));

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
    await deletedHere(page);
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

  test("F2-B on a phone (390 px) and on a desktop: the deletion block, the dialog, a wrong password, then the whole path; no stub, no technical hint", async ({ page, request }) => {
    const shots = process.env.SHOT_DIR;
    const a = await account(page, request, "DelPhone");
    await putFiles(request, a.email, 2);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/settings/account");
    await expect(page.getByTestId("delete-account-zone")).toContainText("Удаление аккаунта");
    await expect(page.getByText(/скоро|T7d/i)).toHaveCount(0);
    if (shots) await page.screenshot({ path: `${shots}/f2b-settings-1440.png`, fullPage: true });
    await page.getByTestId("delete-account-open").click();
    if (shots) await page.screenshot({ path: `${shots}/f2b-dialog-1440.png` });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/settings/account");
    await expect(page.getByTestId("delete-account-zone")).toBeVisible();
    const noHScroll = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    expect(noHScroll).toBe(true);
    if (shots) await page.screenshot({ path: `${shots}/f2b-settings-390.png`, fullPage: true });
    await page.getByTestId("delete-account-open").click();
    const dialog = page.getByTestId("delete-account-dialog");
    await expect(dialog).toBeVisible();
    // the sheet fits the phone: the submit button is reachable and inside the screen width
    await page.getByTestId("delete-account-submit").scrollIntoViewIfNeeded();
    const box = await page.getByTestId("delete-account-submit").boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= 390).toBe(true);
    if (shots) await page.screenshot({ path: `${shots}/f2b-dialog-390.png` });
    await page.getByTestId("delete-account-phrase").fill("УДАЛИТЬ");
    await page.getByTestId("delete-account-password").fill("not-the-password");
    await page.getByTestId("delete-account-submit").click();
    await expect(page.getByTestId("delete-account-error")).toHaveAttribute("data-code", "wrong_password");
    if (shots) await page.screenshot({ path: `${shots}/f2b-dialog-error-390.png` });
    expect((await deletion(request, a.email)).deletion).toBeNull();
    await page.getByTestId("delete-account-password").fill(TEST_PASSWORD);
    await page.getByTestId("delete-account-submit").click();
    await deletedHere(page);
    if (shots) await page.screenshot({ path: `${shots}/f2b-deleted-390.png` });
    expect(await files(request, a.userId)).toHaveLength(0);
    expect((await deletion(request, a.email)).exists).toBe(false);
  });

  test("AUTH 2.0, letters off (no SMTP) and a password: only the password is offered (no code that cannot arrive); a wrong one is refused, the right one deletes", async ({ page, request }) => {
    const a = await account(page, request, "dl_nosmtp_pw"); // registered while letters work (registration needs them)
    await lettersOff(page); // from now on the server says: no letters
    await openDelete(page);
    await expect(page.getByTestId("delete-account-password")).toBeVisible();
    await expect(page.getByTestId("delete-account-switch-proof")).toHaveCount(0);
    await expect(page.getByTestId("delete-account-send-code")).toHaveCount(0);
    await page.getByTestId("delete-account-phrase").fill("УДАЛИТЬ");
    await page.getByTestId("delete-account-password").fill("not the password");
    await page.getByTestId("delete-account-submit").click();
    await expect(page.getByTestId("delete-account-error")).toHaveAttribute("data-code", "wrong_password");
    expect((await deletion(request, a.email)).deletion).toBeNull();
    await page.getByTestId("delete-account-password").fill(TEST_PASSWORD);
    await page.getByTestId("delete-account-submit").click();
    await deletedHere(page);
    expect((await deletion(request, a.email)).exists).toBe(false);
  });

  test("AUTH 2.0, letters off and no password: «Create a password» first, then straight back to the deletion; the new password deletes", async ({ page, request }) => {
    const a = await account(page, request, "dl_nosmtp_nopw");
    await lettersOff(page);
    await request.get(`${FAKE_SUPABASE}/__test/clear-password?email=${encodeURIComponent(a.email)}`);
    await page.reload(); // the session now says: no password
    await openDelete(page);
    await expect(page.getByTestId("delete-account-needs-password")).toBeVisible();
    await expect(page.getByTestId("delete-account-send-code")).toHaveCount(0);
    await expect(page.getByTestId("delete-account-submit")).toBeDisabled();
    await page.getByTestId("delete-account-set-password").click();
    const dialog = page.getByTestId("set-password-dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByTestId("password-new").fill("a brand new password 1");
    await dialog.getByTestId("password-save").click();
    // back in the deletion, now with the password
    await expect(page.getByTestId("delete-account-dialog")).toBeVisible();
    await page.getByTestId("delete-account-phrase").fill("УДАЛИТЬ");
    await page.getByTestId("delete-account-password").fill("a brand new password 1");
    await page.getByTestId("delete-account-submit").click();
    await deletedHere(page);
    expect((await deletion(request, a.email)).exists).toBe(false);
  });

  test("AUTH 2.0, letters on and no password: the one-time code from the e-mail (no password detour); a wrong code is refused", async ({ page, request }) => {
    const a = await account(page, request, "dl_smtp_nopw");
    await request.get(`${FAKE_SUPABASE}/__test/clear-password?email=${encodeURIComponent(a.email)}`);
    await page.reload();
    await openDelete(page);
    await expect(page.getByTestId("delete-account-needs-password")).toHaveCount(0);
    await page.getByTestId("delete-account-phrase").fill("УДАЛИТЬ");
    await page.getByTestId("delete-account-send-code").click();
    await expect(page.getByTestId("delete-account-code-sent")).toBeVisible();
    await page.getByTestId("delete-account-code").fill("000000");
    await page.getByTestId("delete-account-submit").click();
    await expect(page.getByTestId("delete-account-error")).toBeVisible();
    expect((await deletion(request, a.email)).exists).toBe(true);
    const code = (await (await request.get(`${FAKE_SUPABASE}/__test/last-code?email=${encodeURIComponent(a.email)}`)).json()).code as string;
    await page.getByTestId("delete-account-code").fill(code);
    await page.getByTestId("delete-account-submit").click();
    await deletedHere(page);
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
    // the other tab hears the erase (AC-4a, D6: the fence's notice between tabs) and closes its offer by itself, without a
    // reload; nothing was left for it to erase
    await expect(tab2.getByTestId("deleted-account-notice")).toHaveCount(0, { timeout: 20_000 });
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
    // the confirmation (AC-4a: its own key, only ever added; the shared list is no longer written)
    expect(await page.evaluate((u) => localStorage.getItem(`ayra_account_deleted:${u}`), a.userId)).toBe("1");
    expect(await page.evaluate(() => localStorage.getItem("ayra_deleted_accounts"))).toBeNull();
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

// AC-4a — the deletion contract of this device (lib/storage/account-deletion.ts, docs/academy-ac4a-progress.md): pending
// before the request; the server's answer read by the route's contract; the confirmation only ever added, in localStorage
// and in the Academy fence (IndexedDB); the erase through the fence; an unknown result offered for the person's own erase of
// this device's copy (A2). Real IndexedDB and Web Locks. Nothing of the deletion state is set by hand: the network, a full
// storage or a broken database is what a test changes, never a mark.
test.describe("AC-4a: the deletion contract of this device (fake Supabase)", () => {
  test.use({ reducedMotion: "reduce" });
  test.setTimeout(180_000);

  /**
   * Inside the page, until it is reloaded or closed: the storage refuses every write that would record the server's
   * confirmation (any build's: the shared list, the confirmation key, a «deleted» value of the pending key). The pending
   * record itself is still written.
   */
  const refuseConfirmation = (tab: Page) => tab.evaluate(() => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      const confirmation = key === "ayra_deleted_accounts" || key.startsWith("ayra_account_deleted:") || (key.startsWith("ayra_account_deletion:") && value !== "pending");
      if (confirmation) throw new DOMException("full", "QuotaExceededError");
      return setItem.call(this, key, value);
    };
  });
  /** Inside the page, until it is reloaded or closed: the Academy fence database refuses every write (a broken database). */
  const breakFence = (tab: Page) => tab.evaluate(() => {
    const original = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (this: IDBDatabase, names: string | string[], mode?: IDBTransactionMode, options?: IDBTransactionOptions) {
      if (this.name === "ayra_space_fence" && mode === "readwrite") throw new DOMException("broken", "UnknownError");
      return original.call(this, names, mode, options);
    };
  });
  const academy = (tab: Page, space: string) => tab.evaluate((s) => new Promise<string | null>((resolve) => {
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
  /** A with a studied Academy topic (through the app) and a Journal trade; returns its ids and the trade's key. */
  async function seeded(tab: Page, request: APIRequestContext, prefix: string) {
    const a = await account(tab, request, prefix);
    const space = `account:${a.userId}`;
    await tab.goto("/academy/risk/risk-in-money-and-percent");
    await tab.getByTestId("academy-mark").click();
    await expect(tab.getByTestId("academy-study-mark")).toHaveAttribute("data-studied", "true");
    expect(await academy(tab, space)).toContain("topic_risk_mgmt");
    await tab.evaluate((u) => localStorage.setItem(`ayra:${u}:ayra_journal_v1`, JSON.stringify({ trades: [{ id: "c-t1" }] })), a.userId);
    return { ...a, space };
  }
  const submit = async (tab: Page) => {
    await tab.getByTestId("delete-account-phrase").fill("УДАЛИТЬ");
    await tab.getByTestId("delete-account-password").fill(TEST_PASSWORD);
    await tab.getByTestId("delete-account-submit").click();
  };
  /** Another tab of this browser holds the space's Academy lock shared (a running write) until released. */
  async function holdLock(tab: Page, space: string) {
    const holder = await tab.context().newPage();
    await holder.goto("/favicon.ico"); // same origin, no app code running in it
    await holder.evaluate((name) => new Promise<void>((granted) => {
      void navigator.locks.request(name, { mode: "shared" }, () => {
        granted();
        return new Promise<void>((release) => { (window as unknown as { __release: () => void }).__release = release; });
      });
    }), `ayra:space-fence:${space}`);
    return async () => {
      await holder.evaluate(() => (window as unknown as { __release: () => void }).__release());
      await holder.close();
    };
  }
  /** The person closes the dialog and signs out on the same page (no reload in between). */
  const closeAndSignOut = async (tab: Page) => {
    await tab.keyboard.press("Escape");
    await expect(tab.getByTestId("delete-account-dialog")).toHaveCount(0);
    await tab.getByRole("button", { name: "Выйти", exact: true }).click();
    await tab.waitForURL((u) => u.pathname === "/login" || u.pathname === "/", { timeout: 30_000 });
  };
  const keysOf = async (tab: Page, userId: string) => (await accountKeys(tab, userId)).filter((k) => !k.endsWith(":ayra_sync_lease")).sort();
  const pendingOf = (tab: Page, userId: string) => tab.evaluate((u) => localStorage.getItem(`ayra_account_deletion:${u}`), userId);
  const notice = (tab: Page) => tab.getByTestId("deleted-account-notice");
  const unknownNotice = (tab: Page) => tab.getByTestId("unknown-deletion-notice");
  /**
   * Whether the notice is really what the person sees (not painted over by a page's backdrop): hit-testing follows the
   * paint order, so every layer that ignores the pointer is made to take it for this one check.
   */
  const onTop = (tab: Page, testId: string) => tab.evaluate((id) => {
    const el = document.querySelector(`[data-testid="${id}"]`);
    if (!el) return false;
    const changed: [HTMLElement, string][] = [];
    document.querySelectorAll<HTMLElement>("*").forEach((n) => {
      if (getComputedStyle(n).pointerEvents === "none") {
        changed.push([n, n.style.pointerEvents]);
        n.style.pointerEvents = "auto";
      }
    });
    const r = el.getBoundingClientRect();
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    for (const [n, v] of changed) n.style.pointerEvents = v;
    return !!hit && el.contains(hit);
  }, testId);

  test("the lock is busy past its limit: nothing of the copy is removed; once released, the notice erases everything", async ({ page, request }) => {
    const a = await seeded(page, request, "DelLock");
    const keysBefore = await keysOf(page, a.userId);
    const release = await holdLock(page, a.space);
    await openDelete(page);
    await submit(page);
    await page.waitForURL((u) => u.pathname === "/login", { timeout: 30_000 });
    expect((await deletion(request, a.email)).exists).toBe(false);
    await expect(page.getByText("Копию на этом устройстве стереть полностью не удалось")).toBeVisible({ timeout: 20_000 });
    expect(await keysOf(page, a.userId)).toEqual(keysBefore);
    expect(await academy(page, a.space)).toContain("topic_risk_mgmt");
    await expect(notice(page)).toBeVisible({ timeout: 20_000 });
    expect(await onTop(page, "deleted-account-notice")).toBe(true); // on the sign-in screen, above its backdrop
    await release();
    await page.getByTestId("deleted-account-erase").click();
    await expect(notice(page)).toHaveCount(0, { timeout: 20_000 });
    expect(await accountKeys(page, a.userId)).toEqual([]);
    expect(await academy(page, a.space)).toBeNull();
  });

  test("the confirmation key cannot be written and the lock is busy (round-7 sequence): the database keeps the confirmation; after a reload and a reopened tab the erase is offered; erased through the interface", async ({ page, request }) => {
    let tab = page;
    const a = await seeded(tab, request, "DelKeyFull");
    const keysBefore = await keysOf(tab, a.userId);
    const release = await holdLock(tab, a.space);
    await openDelete(tab);
    await tab.evaluate(() => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key.startsWith("ayra_account_deleted:")) throw new DOMException("full", "QuotaExceededError");
        return setItem.call(this, key, value);
      };
    });
    await submit(tab);
    await tab.waitForURL((u) => u.pathname === "/login", { timeout: 30_000 });
    expect((await deletion(request, a.email)).exists).toBe(false);
    // remembered (by the database), so the copy is said to be left and offered — not «could not be remembered»
    await expect(tab.getByText("Копию на этом устройстве стереть полностью не удалось")).toBeVisible({ timeout: 20_000 });
    expect(await keysOf(tab, a.userId)).toEqual(keysBefore);
    expect(await academy(tab, a.space)).toContain("topic_risk_mgmt");
    await release();
    await tab.reload();
    await expect(notice(tab)).toBeVisible({ timeout: 20_000 });
    const context = tab.context();
    await tab.close();
    tab = await context.newPage();
    await tab.goto("/login");
    await expect(notice(tab)).toBeVisible({ timeout: 20_000 });
    expect(await keysOf(tab, a.userId)).toEqual(keysBefore);
    await tab.getByTestId("deleted-account-erase").click();
    await expect(notice(tab)).toHaveCount(0, { timeout: 20_000 });
    expect(await accountKeys(tab, a.userId)).toEqual([]);
    expect(await academy(tab, a.space)).toBeNull();
    await tab.reload();
    await expect(notice(tab)).toHaveCount(0);
    await expect(unknownNotice(tab)).toHaveCount(0);
  });

  test("neither store takes the confirmation (storage full for it, the fence database broken): no success, nothing removed; after a reload the copy is offered as «result unknown» (A2) and erased only after the person confirms", async ({ page, request }) => {
    const a = await seeded(page, request, "DelNoStore");
    const keysBefore = await keysOf(page, a.userId);
    await openDelete(page);
    await refuseConfirmation(page);
    await breakFence(page);
    await submit(page);
    await page.waitForURL((u) => u.pathname === "/login", { timeout: 30_000 });
    expect((await deletion(request, a.email)).exists).toBe(false);
    await expect(page.getByText("запомнить удаление не дало хранилище браузера")).toBeVisible({ timeout: 20_000 });
    expect(await keysOf(page, a.userId)).toEqual(keysBefore);
    expect(await academy(page, a.space)).toContain("topic_risk_mgmt");
    expect(await pendingOf(page, a.userId)).toBe("pending");
    await page.reload();
    await expect(unknownNotice(page)).toBeVisible({ timeout: 20_000 });
    expect(await onTop(page, "unknown-deletion-notice")).toBe(true);
    await expect(notice(page)).toHaveCount(0);
    await expect(page.getByTestId("unknown-deletion-profile")).toContainText(a.nick);
    await expect(page.getByTestId("unknown-deletion-profile")).toContainText("сделок в Журнале: 1");
    // the first click only asks; «Отмена» keeps everything
    await page.getByTestId("unknown-deletion-erase").click();
    await expect(page.getByTestId("unknown-deletion-confirm")).toContainText("прогресс Академии");
    await page.getByTestId("unknown-deletion-cancel").click();
    expect(await keysOf(page, a.userId)).toEqual(keysBefore);
    await page.getByTestId("unknown-deletion-erase").click();
    await page.getByTestId("unknown-deletion-confirm-erase").click();
    await expect(unknownNotice(page)).toHaveCount(0, { timeout: 20_000 });
    expect(await accountKeys(page, a.userId)).toEqual([]);
    expect(await academy(page, a.space)).toBeNull();
    expect(await pendingOf(page, a.userId)).toBeNull();
    await page.reload();
    await expect(unknownNotice(page)).toHaveCount(0);
  });

  test("the answer is lost after the server deleted the account, then the person signs out: the copy stays, offered as «result unknown»; the person's erase removes it", async ({ page, request }) => {
    const a = await seeded(page, request, "DelLost");
    const keysBefore = await keysOf(page, a.userId);
    await openDelete(page);
    await page.route("**/api/account/delete", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      await route.fetch(); // the server deletes the account
      await route.abort("failed"); // the answer never reaches the page
    });
    await submit(page);
    await expect(page.getByTestId("delete-account-error")).toHaveAttribute("data-code", "result_unknown");
    expect((await deletion(request, a.email)).exists).toBe(false);
    expect(await keysOf(page, a.userId)).toEqual(keysBefore);
    expect(await pendingOf(page, a.userId)).toBe("pending");
    await page.unroute("**/api/account/delete");
    await closeAndSignOut(page);
    await expect(unknownNotice(page)).toBeVisible({ timeout: 20_000 });
    expect(await keysOf(page, a.userId)).toEqual(keysBefore);
    expect(await academy(page, a.space)).toContain("topic_risk_mgmt");
    await page.getByTestId("unknown-deletion-erase").click();
    await page.getByTestId("unknown-deletion-confirm-erase").click();
    await expect(unknownNotice(page)).toHaveCount(0, { timeout: 20_000 });
    expect(await accountKeys(page, a.userId)).toEqual([]);
    expect(await academy(page, a.space)).toBeNull();
  });

  test("a 200 whose body cannot be read is unknown, not a refusal: pending stays; signed out, the copy is offered as «result unknown»", async ({ page, request }) => {
    const a = await seeded(page, request, "DelGarbled");
    await openDelete(page);
    await page.route("**/api/account/delete", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      await route.fetch();
      await route.fulfill({ status: 200, contentType: "text/html", body: "<html>proxy</html>" });
    });
    await submit(page);
    await expect(page.getByTestId("delete-account-error")).toHaveAttribute("data-code", "result_unknown");
    expect((await deletion(request, a.email)).exists).toBe(false);
    expect(await pendingOf(page, a.userId)).toBe("pending");
    await page.unroute("**/api/account/delete");
    await closeAndSignOut(page);
    await expect(unknownNotice(page)).toBeVisible({ timeout: 20_000 });
  });

  test("the request never reaches the server: the person's A2 erase removes only this device's copy — the account on the server stays and its sign-in works", async ({ page, request }) => {
    const a = await seeded(page, request, "DelNoReach");
    await openDelete(page);
    await page.route("**/api/account/delete", (route) => (route.request().method() === "POST" ? route.abort("failed") : route.continue()));
    await submit(page);
    await expect(page.getByTestId("delete-account-error")).toHaveAttribute("data-code", "result_unknown");
    await page.unroute("**/api/account/delete");
    await closeAndSignOut(page);
    await expect(unknownNotice(page)).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("unknown-deletion-erase").click();
    await page.getByTestId("unknown-deletion-confirm-erase").click();
    await expect(unknownNotice(page)).toHaveCount(0, { timeout: 20_000 });
    expect(await accountKeys(page, a.userId)).toEqual([]);
    expect(await academy(page, a.space)).toBeNull();
    const state = await deletion(request, a.email);
    expect(state.exists).toBe(true); // the server was never asked by the erase
    expect(state.deletion).toBeNull();
    await signIn(page, a.email); // the account still signs in
    await expect.poll(() => page.evaluate(() => location.pathname), { timeout: 30_000 }).not.toBe("/login");
    expect((await deletion(request, a.email)).exists).toBe(true);
  });

  test("the request never reaches the server, the page is reloaded while signed in: the session proves the account exists, pending is answered; after sign-out nothing is offered", async ({ page, request }) => {
    const a = await seeded(page, request, "DelReload");
    await openDelete(page);
    await page.route("**/api/account/delete", (route) => (route.request().method() === "POST" ? route.abort("failed") : route.continue()));
    await submit(page);
    await expect(page.getByTestId("delete-account-error")).toHaveAttribute("data-code", "result_unknown");
    await page.unroute("**/api/account/delete");
    await page.reload();
    await expect.poll(() => pendingOf(page, a.userId), { timeout: 20_000 }).toBeNull();
    await page.getByRole("button", { name: "Выйти", exact: true }).click();
    await page.waitForURL((u) => u.pathname === "/login" || u.pathname === "/", { timeout: 30_000 });
    await expect(unknownNotice(page)).toHaveCount(0);
    await expect(notice(page)).toHaveCount(0);
    expect(await keysOf(page, a.userId)).not.toEqual([]);
  });

  test("the server refuses (wrong password): pending dropped, the account and its copy stay, nothing is ever offered", async ({ page, request }) => {
    const a = await seeded(page, request, "DelRefused");
    const keysBefore = await keysOf(page, a.userId);
    await openDelete(page);
    await page.getByTestId("delete-account-phrase").fill("УДАЛИТЬ");
    await page.getByTestId("delete-account-password").fill("wrong-password-1");
    await page.getByTestId("delete-account-submit").click();
    await expect(page.getByTestId("delete-account-error")).toHaveAttribute("data-code", "wrong_password");
    expect(await pendingOf(page, a.userId)).toBeNull();
    expect((await deletion(request, a.email)).exists).toBe(true);
    await closeAndSignOut(page);
    await expect(unknownNotice(page)).toHaveCount(0);
    await expect(notice(page)).toHaveCount(0);
    expect(await keysOf(page, a.userId)).toEqual(keysBefore);
  });

  test("the tab is closed after the server answered, before this device wrote anything: the stored session tells the next visit; the copy is offered and erased", async ({ page, request }) => {
    const a = await seeded(page, request, "DelClosed");
    const context = page.context();
    await openDelete(page);
    let answered!: () => void;
    const serverDone = new Promise<void>((r) => (answered = r));
    await page.route("**/api/account/delete", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      await route.fetch();
      answered(); // the answer is held: the tab is closed before it arrives
    });
    await submit(page);
    await serverDone;
    await page.close();
    expect((await deletion(request, a.email)).exists).toBe(false);
    const tab = await context.newPage();
    await tab.goto("/");
    await expect(notice(tab)).toBeVisible({ timeout: 30_000 });
    expect(await academy(tab, a.space)).toContain("topic_risk_mgmt");
    await tab.getByTestId("deleted-account-erase").click();
    await expect(notice(tab)).toHaveCount(0, { timeout: 20_000 });
    expect(await accountKeys(tab, a.userId)).toEqual([]);
    expect(await academy(tab, a.space)).toBeNull();
  });

  test("IndexedDB unavailable while deleting: confirmed by the key, the erase refused before any change (nothing removed); with IndexedDB back the notice erases everything", async ({ page, request }) => {
    const a = await seeded(page, request, "DelNoIdb");
    const keysBefore = await keysOf(page, a.userId);
    // this tab loses IndexedDB (disabled by the browser) from its next load on; a new tab has it again
    await page.context().addInitScript(() => {
      if (sessionStorage.getItem("__e2e_no_idb") === "1") Object.defineProperty(window, "indexedDB", { configurable: true, get: () => undefined });
    });
    await page.evaluate(() => sessionStorage.setItem("__e2e_no_idb", "1"));
    await openDelete(page);
    expect(await page.evaluate(() => typeof window.indexedDB)).toBe("undefined");
    await submit(page);
    await page.waitForURL((u) => u.pathname === "/login", { timeout: 30_000 });
    expect((await deletion(request, a.email)).exists).toBe(false);
    await expect(page.getByText("Копию на этом устройстве стереть полностью не удалось")).toBeVisible({ timeout: 20_000 });
    expect(await keysOf(page, a.userId)).toEqual(keysBefore);
    await expect(notice(page)).toBeVisible({ timeout: 20_000 });
    await page.getByTestId("deleted-account-erase").click();
    await expect(page.getByTestId("deleted-account-erase-failed")).toContainText("хранилище браузера недоступно");
    expect(await keysOf(page, a.userId)).toEqual(keysBefore);
    const tab = await page.context().newPage();
    await tab.goto("/login");
    expect(await academy(tab, a.space)).toContain("topic_risk_mgmt"); // nothing of the database was touched either
    await expect(notice(tab)).toBeVisible({ timeout: 20_000 });
    await tab.getByTestId("deleted-account-erase").click();
    await expect(notice(tab)).toHaveCount(0, { timeout: 20_000 });
    expect(await accountKeys(tab, a.userId)).toEqual([]);
    expect(await academy(tab, a.space)).toBeNull();
  });

  test("storage full before the request: the deletion does not start, the account and its copy stay, the person is told why", async ({ page, request }) => {
    const a = await account(page, request, "DelFull");
    await page.evaluate((u) => localStorage.setItem(`ayra:${u}:ayra_journal_v1`, JSON.stringify({ trades: [{ id: "full-t1" }] })), a.userId);
    await openDelete(page);
    await page.evaluate(() => {
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key: string, value: string) {
        if (key.startsWith("ayra_account_deletion:")) throw new DOMException("full", "QuotaExceededError");
        return setItem.call(this, key, value);
      };
    });
    await submit(page);
    await expect(page.getByTestId("delete-account-error")).toHaveAttribute("data-code", "device_storage_full");
    await expect(page.getByTestId("delete-account-error")).toContainText("Удаление не начато: хранилище браузера переполнено или недоступно");
    const state = await deletion(request, a.email);
    expect(state.exists).toBe(true); // the server was not asked
    expect(state.deletion).toBeNull();
    expect(await page.evaluate((u) => localStorage.getItem(`ayra:${u}:ayra_journal_v1`), a.userId)).toContain("full-t1");
  });
});
