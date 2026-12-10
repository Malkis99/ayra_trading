import { test, expect, webkit, type Page } from "@playwright/test";
import { signIn } from "../e2e/helpers/auth";
import { completeOnboarding } from "../e2e/helpers/onboarding";
import fs from "node:fs";
import path from "node:path";

const fake = "http://127.0.0.1:54329";
const screenshots = "docs/screenshots/cross-device-diagnostics";
async function account(page: Page, prefix: string) {
  const email = `${prefix}_${Date.now()}@example.com`;
  await signIn(page, email);
  await completeOnboarding(page, `Dg${Date.now()}`);
  const r = await page.request.get(`${fake}/__test/profile?email=${encodeURIComponent(email)}`);
  return { email, uid: (await r.json()).id as string };
}
async function instrument(page: Page) {
  await page.addInitScript(() => {
    const records: string[] = [];
    Object.defineProperty(window, "__diagnosticWrites", { value: records });
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) { records.push(`set:${key}`); return set.call(this, key, value); };
    const remove = Storage.prototype.removeItem;
    Storage.prototype.removeItem = function (key) { records.push(`remove:${key}`); return remove.call(this, key); };
    const transaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...args: Parameters<IDBDatabase["transaction"]>) {
      if (args[1] === "readwrite" || args[1] === "versionchange") records.push("database-write");
      return transaction.apply(this, args);
    } as IDBDatabase["transaction"];
  });
}
async function safeOpen(page: Page, url = "/diagnostics") {
  // Observe a fresh diagnostic document, not outstanding requests of the previous app page.
  await page.goto("about:blank");
  const writes: string[] = [];
  const unexpected: string[] = [];
  const onRequest = (r: import("@playwright/test").Request) => {
    if ((r.url().includes("/rest/v1/") || r.url().includes("/api/game/")) && (r.method() !== "GET" || r.url().includes("/api/game/"))) writes.push(`${r.method()} ${new URL(r.url()).pathname}`);
  };
  const onError = (e: Error) => unexpected.push(e.message);
  page.on("request", onRequest); page.on("pageerror", onError);
  await page.goto(url);
  await expect(page.getByTestId("account-fingerprint")).toBeVisible();
  await expect(page.getByRole("heading", { name: /Синхронизация журнала|Journal sync/ })).toBeVisible();
  await expect(page.locator("dl > div").filter({ has: page.getByText(/^(Разрешение облака для аккаунта|Account cloud permission)$/) }).locator("dd")).not.toHaveText(/^(Проверяется|Checking)$/);
  expect(writes).toEqual([]); expect(unexpected).toEqual([]);
  const storedWrites = await page.evaluate(() => (window as unknown as { __diagnosticWrites: string[] }).__diagnosticWrites);
  // Auth refresh/session locks may use their own sb-* storage. Domain storage must remain untouched.
  expect(storedWrites.filter((k) => k.includes("ayra") || k === "database-write")).toEqual([]);
  page.off("request", onRequest); page.off("pageerror", onError);
}

test("same UID on independent devices; another UID, read-only and private sources", async ({ browser, page }) => {
  const a = await account(page, "diagnostics_a");
  await page.goto("/settings/cloud");
  fs.mkdirSync(screenshots, { recursive: true });
  await page.screenshot({ path: path.join(screenshots, "entry-cloud-ru-desktop.png"), fullPage: false });
  await page.evaluate((uid) => {
    localStorage.setItem(`ayra:${uid}:ayra_sync_outbox`, "[]");
    localStorage.setItem(`ayra:${uid}:ayra_demo_v1`, JSON.stringify({ coins: 0, xp: 0, level: 1, plan: "Free", profile: { appearance: {} }, equipment: {}, name: "PRIVATE-NAME" }));
  }, a.uid);
  await instrument(page);
  await safeOpen(page, `/diagnostics?uid=00000000-0000-4000-8000-000000000002`);
  const fingerprint = await page.getByTestId("account-fingerprint").innerText();
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.getByRole("button", { name: "Копировать безопасный отчёт" }).click();
  const report = await page.evaluate(() => navigator.clipboard.readText());
  expect(report).toContain(fingerprint);
  for (const secret of [a.uid, a.email, "PRIVATE-NAME"]) expect(report).not.toContain(secret);
  expect(await page.locator("body").innerText()).not.toContain(a.uid);
  expect(await page.locator("body").innerText()).not.toContain(a.email);
  expect(await page.locator("body").innerText()).not.toContain("PRIVATE-NAME");
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const phonePage = await phone.newPage();
  await signIn(phonePage, a.email);
  await phonePage.waitForURL((u) => u.pathname === "/");
  await instrument(phonePage);
  await safeOpen(phonePage);
  expect(await phonePage.getByTestId("account-fingerprint").innerText()).toBe(fingerprint);
  const other = await browser.newContext();
  const otherPage = await other.newPage();
  await signIn(otherPage, `diagnostics_b_${Date.now()}@example.com`);
  await instrument(otherPage);
  await safeOpen(otherPage);
  expect(await otherPage.getByTestId("account-fingerprint").innerText()).not.toBe(fingerprint);
  await page.evaluate((uid) => localStorage.setItem(`ayra:${uid}:ayra_demo_v1`, "{"), a.uid);
  await page.getByRole("button", { name: "Обновить наблюдение" }).click();
  await expect(page.getByTestId("account-fingerprint")).toBeVisible();
  await expect(page.locator("dl > div").filter({ has: page.getByText("Сохранённое состояние игры", { exact: true }) }).locator("dd")).toHaveText("Ошибка чтения или формата");
  await phone.close(); await other.close();
});

test("Guest cannot observe an account; diagnostic opening initializes no domain storage", async ({ page }) => {
  await instrument(page);
  await page.goto("/diagnostics?uid=00000000-0000-4000-8000-000000000001");
  await expect(page.getByRole("heading", { name: "Гость", exact: true })).toBeVisible();
  await expect(page.getByTestId("account-fingerprint")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __diagnosticWrites: string[] }).__diagnosticWrites.filter((k) => k.includes("ayra") || k === "database-write"))).toEqual([]);
});

for (const engine of ["chromium", "webkit"] as const) {
  for (const lang of ["ru", "en"] as const) {
    test(`${engine} ${lang} responsive diagnostic states`, async ({ browser, page }) => {
      await account(page, `diagnostics_ui_${engine}_${lang}`);
      const storageState = await page.context().storageState();
      const wk = engine === "webkit" ? await webkit.launch() : null;
      const context = await (wk ?? browser).newContext({ storageState });
      await context.addCookies([{ name: "NEXT_LOCALE", value: lang, domain: "localhost", path: "/" }]);
      const p = await context.newPage();
      const errors: string[] = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await instrument(p);
      const sizes = engine === "chromium" ? [[360,844],[390,844],[768,844],[1024,844],[1440,900],[390,520]] : [[390,844],[390,520]];
      for (const [width, height] of sizes) {
        await p.setViewportSize({ width, height });
        await safeOpen(p);
        expect(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
        const button = p.getByRole("button", { name: lang === "ru" ? "Обновить наблюдение" : "Refresh observation" });
        await button.focus();
        await expect(button).toBeFocused();
        expect(await button.evaluate((e) => e.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
        await button.press("Enter");
        await expect(p.getByTestId("account-fingerprint")).toBeVisible();
        await p.evaluate(() => document.fonts.ready);
        if ((engine === "chromium" && (width === 1440 || width === 360)) || (engine === "webkit" && height === 520 && lang === "ru")) {
          fs.mkdirSync(screenshots, { recursive: true });
          await p.screenshot({ path: path.join(screenshots, `after-${engine}-${lang}-${width}x${height}.png`), fullPage: true });
        }
      }
      expect(errors).toEqual([]);
      await context.close(); await wk?.close();
    });
  }
}

test("source failure, persisted zero, cloud permission and offline observations remain separate", async ({ page }) => {
  const a = await account(page, "diagnostics_errors");
  await page.request.get(`${fake}/__test/cloud-flag?email=${encodeURIComponent(a.email)}&on=1`);
  // Leave normal providers before seeding so the fixture is not an edit concurrent with an app save.
  await page.goto("/diagnostics");
  await expect(page.getByTestId("account-fingerprint")).toBeVisible();
  await page.evaluate((uid) => localStorage.setItem(`ayra:${uid}:ayra_sync_outbox`, "[]"), a.uid);
  await instrument(page);
  await safeOpen(page);
  const row = (label: string) => page.locator("dl > div").filter({ has: page.getByText(label, { exact: true }) }).locator("dd");
  await expect(row("Разрешение облака для аккаунта")).toHaveText("Разрешено сервером");
  await expect(row("Ожидающие операции")).toHaveText("0");
  await page.route("**/rest/v1/user_features*", (route) => route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ message: "PRIVATE-SERVER-MESSAGE" }) }));
  await page.getByRole("button", { name: "Обновить наблюдение" }).click();
  await expect(row("Разрешение облака для аккаунта")).toHaveText("Ошибка чтения или формата");
  await expect(row("Ожидающие операции")).toHaveText("0");
  await expect(page.locator("main")).not.toContainText("PRIVATE-SERVER-MESSAGE");
  await page.unroute("**/rest/v1/user_features*");
  await page.context().setOffline(true);
  await expect(page.getByTestId("account-fingerprint")).toHaveCount(0);
  await page.context().setOffline(false);
  await expect(page.getByTestId("account-fingerprint")).toBeVisible();
});
