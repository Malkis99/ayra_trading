import { expect, test } from "@playwright/test";
import { signIn } from "../e2e/helpers/auth";
import { completeOnboarding } from "../e2e/helpers/onboarding";

const fake = `http://127.0.0.1:${process.env.FAKE_SUPABASE_PORT || "54329"}`;

test("Owner catalog: role gate, create and confirm a publication at mobile and desktop widths", async ({ page, request }) => {
  test.setTimeout(90000);
  const email = `catalog_${Date.now()}@example.com`;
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
  await request.get(`${fake}/__test/app-role?email=${encodeURIComponent(email)}`);
});
