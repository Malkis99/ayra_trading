import { expect, test } from "@playwright/test";
import { signIn } from "../e2e/helpers/auth";
import { completeOnboarding } from "../e2e/helpers/onboarding";

const fake = `http://127.0.0.1:${process.env.FAKE_SUPABASE_PORT || "54329"}`;

test("Owner catalog: role gate, create and confirm a publication at mobile and desktop widths", async ({ page, request }) => {
  test.setTimeout(90000);
  const email = "catalog-owner@example.com";
  await signIn(page, email);
  await completeOnboarding(page, `Catalog${Date.now() % 100000}`, { after: "left" });
  await page.goto("/admin/universe");
  await expect(page.getByText("Доступ только владельцу AYRA.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Сохранить черновик" })).toHaveCount(0);
  const direct = await page.request.get("/api/admin/universe");
  expect([401, 403, 503]).toContain(direct.status());
  await request.get(`${fake}/__test/app-role?email=${encodeURIComponent(email)}&role=owner`);

  // Synthetic admin database transport; the actual RPC and authorization are covered by server and SQL tests.
  const rows: Array<{ entry: { id: string; revision: number }; currentRevision: number | null; currentActive: boolean | null }> = [];
  const actions: string[] = [];
  await page.route("**/api/admin/universe*", async route => {
    if (route.request().method() === "POST") {
      const data = route.request().postDataJSON(); actions.push(data.action);
      if (data.action === "import") for (const entry of data.manifest.entries) rows.push({ entry, currentRevision: null, currentActive: null });
      if (data.action === "publish") { const row = rows.find(item => item.entry.id === data.id && item.entry.revision === data.revision); if (row) { row.currentRevision = row.entry.revision; row.currentActive = true; } }
      await route.fulfill({ json: { changed: 1 } });
    } else await route.fulfill({ json: { rows, hasMore: false } });
  });
  await page.setViewportSize({ width: 360, height: 900 });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Новая запись" })).toBeVisible({ timeout: 15000 });
  await page.getByLabel("Ключ объекта (латиница)").fill("test_look");
  await page.getByLabel("Название на русском").fill("Тестовый образ");
  await page.getByLabel("Название на английском").fill("Test look");
  await page.getByRole("button", { name: "Сохранить черновик" }).click();
  await expect(page.getByText("Тестовый образ", { exact: true })).toBeVisible();
  expect(actions).toEqual(["import"]);
  await page.getByRole("button", { name: "Опубликовать", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible(); expect(actions).toEqual(["import"]);
  await page.getByRole("button", { name: "Подтвердить", exact: true }).click();
  await expect(page.getByText("Опубликовано", { exact: true })).toBeVisible();
  expect(actions).toEqual(["import", "publish"]);
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (process.env.AYRA_UNIVERSE_ADMIN_SCREENSHOTS) await page.screenshot({ path: `${process.env.AYRA_UNIVERSE_ADMIN_SCREENSHOTS}/catalog-${width}.png`, fullPage: true });
  }
  await page.route("**/api/admin/dashboard?*", async route => {
    const url = new URL(route.request().url());
    if (url.searchParams.get("section") === "overview") await route.fulfill({ json: { metrics: { accounts: 5, verifiedAccounts: 4, pro: 2, elite: 1, ending: 0, pastDue: 0, revisions: 3, published: 1, auditEvents: 2 }, system: { catalogDatabase: true, administration: true, creemTest: false, releasedFeatures: 9, totalFeatures: 35 } } });
    else if (url.searchParams.get("section") === "finance") await route.fulfill({ json: {
      orders: { pending: 1, confirmed: 2, ending: 0, inactive: 1 },
      transactions: { total: 3, paid: 2, refunded: 1, disputed: 0, other: 0, paidCents: 3780, refundCents: 1290 },
      changes: { submitting: 0, scheduled: 1, uncertain: 1, completed: 0, rejected: 0 },
      events: 4, asOf: "2027-01-02T00:00:00Z"
    } });
    else await route.fulfill({ json: { rows: [{ id: "sample", email: "sample@example.com", verified: true, plan: "Pro", billing_status: "active", paid_through: null }], hasMore: false } });
  });
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Панель администратора AYRA" })).toBeVisible();
  await expect(page.getByText("Активные Pro", { exact: true })).toBeVisible();
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width === 1440) await expect(page.getByRole("link", { name: "Панель администратора AYRA", exact: true })).toBeVisible();
    if (process.env.AYRA_UNIVERSE_ADMIN_SCREENSHOTS) await page.screenshot({ path: `${process.env.AYRA_UNIVERSE_ADMIN_SCREENSHOTS}/dashboard-${width}.png`, fullPage: true });
  }
  await page.getByRole("button", { name: "Тестовые платежи", exact: true }).click();
  await expect(page.getByText("Сумма оплаченных операций")).toBeVisible();
  await expect(page.getByText("Требует сверки")).toBeVisible();
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (process.env.AYRA_UNIVERSE_ADMIN_SCREENSHOTS) await page.screenshot({ path: `${process.env.AYRA_UNIVERSE_ADMIN_SCREENSHOTS}/finance-${width}.png`, fullPage: true });
  }
  await page.getByRole("button", { name: "Пользователи", exact: true }).click();
  await expect(page.getByText("sample@example.com", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Развёртывание", exact: true }).click();
  await expect(page.getByText("0036 · Подтверждённые права подписок", { exact: true })).toBeVisible();
  await expect(page.getByText("0031–0033 · Запись и bootstrap синхронизации", { exact: true })).toBeVisible();
  for (const width of [360, 1440]) { await page.setViewportSize({ width, height: 900 }); await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); }
  if (process.env.AYRA_UNIVERSE_ADMIN_SCREENSHOTS) await page.screenshot({ path: `${process.env.AYRA_UNIVERSE_ADMIN_SCREENSHOTS}/deployment-1440.png`, fullPage: true });
  await page.getByRole("button", { name: "План проекта", exact: true }).click();
  await expect(page.getByText("Основа подписок и каталог прав доступа", { exact: true })).toBeVisible();
  for (const width of [360, 1440]) { await page.setViewportSize({ width, height: 900 }); await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); }
  if (process.env.AYRA_UNIVERSE_ADMIN_SCREENSHOTS) await page.screenshot({ path: `${process.env.AYRA_UNIVERSE_ADMIN_SCREENSHOTS}/roadmap-1440.png`, fullPage: true });
  await page.getByRole("button", { name: "Компания и агенты (41)", exact: true }).click();
  await expect(page.getByText(/Снимок корпоративного плана от 2026-12-29/)).toBeVisible();
  await request.get(`${fake}/__test/app-role?email=${encodeURIComponent(email)}`);
});

test("another verified owner role cannot access the single-account admin panel", async ({ page, request }) => {
  test.setTimeout(90000);
  const email = `other_admin_${Date.now()}@example.com`;
  await signIn(page, email);
  await completeOnboarding(page, `Other${Date.now() % 100000}`, { after: "left" });
  await request.get(`${fake}/__test/app-role?email=${encodeURIComponent(email)}&role=owner`);
  await page.goto("/admin");
  await expect(page.getByText("Доступ только владельцу AYRA.")).toBeVisible();
  expect((await page.request.get("/api/admin/access")).status()).toBe(403);
  expect((await page.request.get("/api/admin/readiness")).status()).toBe(403);
  expect((await page.request.get("/api/admin/project-plan")).status()).toBe(403);
  await expect(page.getByRole("button", { name: "Пользователи" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Панель администратора AYRA", exact: true })).toHaveCount(0);
});