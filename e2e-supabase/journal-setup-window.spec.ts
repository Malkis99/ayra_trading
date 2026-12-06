import { test, expect, type Page, type APIRequestContext, type Browser, type BrowserContext } from "@playwright/test";
import { completeOnboarding } from "../e2e/helpers/onboarding";
import { signIn } from "../e2e/helpers/auth";
import { pickOption } from "../e2e/helpers/forms";
import { expectJournalResult, expectJournalUnitSetting, expectStoredJournalUnit } from "../e2e/helpers/journal-units";

const FAKE_SUPABASE = "http://127.0.0.1:54329";

// Setup plan PR 2: the first-run window of the Journal (docs/journal-setup-plan.md). e2e builds hide it unless a test
// asks for it (ayra_e2e_setup_window), so this file opts in for every page. Fake Supabase only.

async function device(browser: Browser, width = 1440, height = 900): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext();
  await ctx.addInitScript(() => localStorage.setItem("ayra_e2e_setup_window", "1"));
  const page = await ctx.newPage();
  await page.setViewportSize({ width, height });
  return { ctx, page };
}

const q = (email: string) => encodeURIComponent(email);
const userIdOf = async (request: APIRequestContext, email: string) => ((await (await request.get(`${FAKE_SUPABASE}/__test/profile?email=${q(email)}`)).json()).id) as string;
const cloudTrades = async (request: APIRequestContext, email: string) =>
  ((await (await request.get(`${FAKE_SUPABASE}/__test/cloud-rows?email=${q(email)}`)).json()) as { table: string }[]).filter((r) => r.table === "journal_trades").length;

/** An account whose device already has a journal made before the cloud (two trades). */
async function seedJournal(page: Page, userId: string) {
  await page.evaluate((id) => {
    const now = "2026-10-01T00:00:00.000Z";
    const trade = (tid: string) => ({ id: tid, accountId: "acc_main", instrument: "EURUSD", direction: "long", openedAt: now, closedAt: now, pnlMoney: 10, rMultiple: 1, status: "closed", result: "win", emotions: [], mistakes: [], source: "manual", verification: "unverified", createdAt: now, updatedAt: now, deletedAt: null, schemaVersion: 6 });
    localStorage.setItem(
      `ayra:${id}:ayra_journal_v1`,
      JSON.stringify({
        ...JSON.parse(localStorage.getItem(`ayra:${id}:ayra_journal_v1`) || "{}"),
        schemaVersion: 6,
        accounts: [{ id: "acc_main", name: "Main", type: "personal", currency: "USD", startBalance: 1000, platform: "manual", createdAt: now, updatedAt: now, deletedAt: null }],
        trades: [trade("t1"), trade("t2")],
      })
    );
  }, userId);
}

const shotDir = process.env.SHOT_DIR;
const shot = async (page: Page, name: string) => {
  if (shotDir) await page.screenshot({ path: `${shotDir}/${name}.png` });
};

test.describe("Journal first-run setup window", () => {
  test.use({ reducedMotion: "reduce" });
  test.setTimeout(150_000);

  test("new account, cloud off: once; «?» hints; Save applies unit and session; not again after reload", async ({ browser, request }) => {
    const { ctx, page } = await device(browser);
    const email = `Setup1_${Date.now()}@example.com`;
    await signIn(page, email);
    await completeOnboarding(page, `Su1${Date.now() % 100000}`, { after: "left" });
    await page.goto("/journal?tab=trades");
    const win = page.getByTestId("journal-setup");
    await expect(win).toBeVisible({ timeout: 15000 });
    await expect(win).toContainText("Настроим Журнал");
    await expect(page.getByTestId("journal-setup-cloud")).toHaveCount(0); // cloud off: no cloud question
    await expect(page.getByTestId("journal-setup-account")).toHaveCount(0); // no accounts yet: nothing to choose

    const unitHint = win.getByRole("button", { name: "Подсказка: Показатель результата по умолчанию" });
    await unitHint.hover();
    await expect(unitHint).toHaveAttribute("aria-expanded", "true");
    await expect(win.getByText("R — результат в рисках сделки")).toBeVisible();
    await page.keyboard.press("Escape"); // closes the hint, not the window
    await expect(unitHint).toHaveAttribute("aria-expanded", "false");
    await expect(win).toBeVisible();
    await shot(page, "setup-full-1440");

    await page.getByTestId("journal-setup-unit").getByRole("radio", { name: "$" }).click();
    await pickOption(page, "journal-setup-session-select", "Лондон");
    await page.getByTestId("journal-setup-save").click();
    await expect(win).toBeHidden();
    const userId = await userIdOf(request, email);
    await expectStoredJournalUnit(page, userId, "money");
    await seedJournal(page, userId);
    await expectJournalResult(page, /\+20,00\s\$/);

    await page.reload();
    await page.waitForTimeout(2000);
    await expect(page.getByTestId("journal-setup")).toHaveCount(0);
    await expectStoredJournalUnit(page, userId, "money");
    await expectJournalResult(page, /\+20,00\s\$/);
    await expectJournalUnitSetting(page, "$");
    await expect(page.getByTestId("journal-settings-session-select")).toContainText("Лондон");
    await ctx.close();
  });

  // The CI flake of the test above (2026-12-06): on a slow runner Esc arrived after the hint showed as open but before it
  // listened for Esc, and the dialog took it. A slowed-down CPU makes that window wide; every Esc must close only the hint.
  test("Esc right after a hint opens closes only the hint, even on a slow CPU", async ({ browser }) => {
    const { ctx, page } = await device(browser);
    await signIn(page, `Setup1b_${Date.now()}@example.com`);
    await completeOnboarding(page, `Su1b${Date.now() % 100000}`, { after: "left" });
    await page.goto("/journal?tab=trades");
    const win = page.getByTestId("journal-setup");
    await expect(win).toBeVisible({ timeout: 15000 });
    const unitHint = win.getByRole("button", { name: "Подсказка: Показатель результата по умолчанию" });
    const cdp = await ctx.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 20 });
    for (let i = 0; i < 5; i++) {
      await page.mouse.move(5, 5); // the pointer leaves, so the next hover opens the hint again
      await unitHint.hover();
      await expect(unitHint).toHaveAttribute("aria-expanded", "true");
      await page.keyboard.press("Escape");
      await expect(unitHint).toHaveAttribute("aria-expanded", "false");
      await expect(win).toBeVisible();
    }
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    await ctx.close();
  });

  test("Skip changes nothing and the window does not come back", async ({ browser, request }) => {
    const { ctx, page } = await device(browser);
    const email = `Setup2_${Date.now()}@example.com`;
    await signIn(page, email);
    await completeOnboarding(page, `Su2${Date.now() % 100000}`, { after: "left" });
    await page.goto("/journal?tab=trades");
    await expect(page.getByTestId("journal-setup")).toBeVisible({ timeout: 15000 });
    const userId = await userIdOf(request, email);
    const before = await page.evaluate(id => JSON.parse(localStorage.getItem(`ayra:${id}:ayra_journal_v1`) || "{}").preferences ?? null, userId);
    await page.getByTestId("journal-setup-unit").getByRole("radio", { name: "%", exact: true }).click();
    await pickOption(page, "journal-setup-session-select", "Лондон");
    await page.getByTestId("journal-setup-skip").click();
    await expect(page.getByTestId("journal-setup")).toBeHidden();
    expect(await page.evaluate(id => JSON.parse(localStorage.getItem(`ayra:${id}:ayra_journal_v1`) || "{}").preferences ?? null, userId)).toEqual(before);
    await expectStoredJournalUnit(page, userId, undefined);
    await seedJournal(page, userId);
    await expectJournalResult(page, "+2.00 R");
    await page.reload();
    await page.waitForTimeout(2000);
    await expect(page.getByTestId("journal-setup")).toHaveCount(0);
    await expectStoredJournalUnit(page, userId, undefined);
    await expectJournalResult(page, "+2.00 R");
    await expectJournalUnitSetting(page, "R");
    expect(await page.evaluate(id => JSON.parse(localStorage.getItem(`ayra:${id}:ayra_journal_v1`) || "{}").preferences ?? null, userId)).toEqual(before);
    await ctx.close();
  });

  test("cloud off, existing journal: no window; guest: no window", async ({ browser, request }) => {
    const { ctx, page } = await device(browser);
    const email = `Setup3_${Date.now()}@example.com`;
    await signIn(page, email);
    await completeOnboarding(page, `Su3${Date.now() % 100000}`, { after: "left" });
    await seedJournal(page, await userIdOf(request, email));
    await page.goto("/journal?tab=trades");
    await expect(page.getByTestId("trades-table")).toContainText("EURUSD");
    await page.waitForTimeout(2000);
    await expect(page.getByTestId("journal-setup")).toHaveCount(0);
    await ctx.close();

    const g = await device(browser);
    await g.page.goto("/login");
    await g.page.getByRole("button", { name: "Продолжить без входа" }).click();
    await g.page.waitForURL((url) => url.pathname !== "/login");
    await g.page.goto("/journal?tab=trades");
    await g.page.waitForTimeout(2000);
    await expect(g.page.getByTestId("journal-setup")).toHaveCount(0);
    await g.ctx.close();
  });

  test("cloud on, journal not in the cloud: «Automatic» uploads at once with progress; «Manual» uploads nothing", async ({ browser, request }) => {
    // Automatic
    {
      const { ctx, page } = await device(browser);
      const email = `Setup4a_${Date.now()}@example.com`;
      await signIn(page, email);
      await completeOnboarding(page, `Su4a${Date.now() % 100000}`, { after: "left" });
      await seedJournal(page, await userIdOf(request, email));
      await request.get(`${FAKE_SUPABASE}/__test/cloud-flag?email=${q(email)}&on=1`);
      await page.goto("/journal?tab=trades");
      const win = page.getByTestId("journal-setup");
      await expect(win).toBeVisible({ timeout: 15000 });
      await expect(page.getByTestId("journal-setup-cloud").getByRole("radio", { name: "Автоматически" })).toHaveAttribute("aria-checked", "true");
      await expect(page.getByTestId("journal-setup-upload-note")).toContainText("начнёт загружаться в облако");
      await expect(page.getByTestId("journal-setup-backup")).toBeVisible();
      await shot(page, "setup-cloud-1440");
      await page.getByTestId("journal-setup-save").click();
      // the upload window starts by itself (nothing in the cloud yet): no «Upload» click
      await expect(page.getByTestId("initial-sync-done")).toContainText("Готово: журнал в облаке", { timeout: 20000 });
      expect(await cloudTrades(request, email)).toBe(2);
      await ctx.close();
    }
    // Manual
    {
      const { ctx, page } = await device(browser);
      const email = `Setup4m_${Date.now()}@example.com`;
      await signIn(page, email);
      await completeOnboarding(page, `Su4m${Date.now() % 100000}`, { after: "left" });
      await seedJournal(page, await userIdOf(request, email));
      await request.get(`${FAKE_SUPABASE}/__test/cloud-flag?email=${q(email)}&on=1`);
      await page.goto("/journal?tab=trades");
      await expect(page.getByTestId("journal-setup")).toBeVisible({ timeout: 15000 });
      await page.getByTestId("journal-setup-cloud").getByRole("radio", { name: "Вручную" }).click();
      await expect(page.getByTestId("journal-setup-upload-note")).toContainText("когда ты нажмёшь «Загрузить в облако»");
      await page.getByTestId("journal-setup-save").click();
      await expect(page.getByTestId("journal-setup")).toBeHidden();
      await page.waitForTimeout(4000);
      expect(await cloudTrades(request, email)).toBe(0);
      await expect(page.getByTestId("initial-sync-dialog")).toHaveCount(0);
      await expect(page.getByTestId("initial-sync-button")).toBeVisible();
      await page.goto("/settings/cloud");
      await expect(page.getByTestId("cloud-sync-mode").getByRole("radio", { name: "Вручную" })).toHaveAttribute("aria-checked", "true");
      await ctx.close();
    }
  });

  test("second device with the cloud on: settings come from the cloud, only the cloud question; 360px fits", async ({ browser, request }) => {
    const A = await device(browser);
    const email = `Setup5_${Date.now()}@example.com`;
    await signIn(A.page, email);
    await completeOnboarding(A.page, `Su5${Date.now() % 100000}`, { after: "left" });
    const userId = await userIdOf(request, email);
    // Provide the financial fixture before Setup Save, so its normal automatic first upload carries it.
    await seedJournal(A.page, userId);
    await request.get(`${FAKE_SUPABASE}/__test/cloud-flag?email=${q(email)}&on=1`);
    await A.page.goto("/journal?tab=trades");
    await expect(A.page.getByTestId("journal-setup")).toBeVisible({ timeout: 15000 });
    await A.page.getByTestId("journal-setup-unit").getByRole("radio", { name: "%" }).click();
    await A.page.getByTestId("journal-setup-save").click();
    await expect(A.page.getByTestId("initial-sync-done")).toBeVisible({ timeout: 15000 });
    await A.page.getByTestId("initial-sync-close").click();
    await expect.poll(async () => {
      const rows = (await (await request.get(`${FAKE_SUPABASE}/__test/cloud-rows?email=${q(email)}`)).json()) as { table: string; data: { preferences?: { defaultUnit?: string } } }[];
      return rows.find((r) => r.table === "journal_settings")?.data.preferences?.defaultUnit;
    }, { timeout: 15000 }).toBe("percent");
    await expectJournalResult(A.page, "+2.00%");

    const B = await device(browser, 360, 740);
    await signIn(B.page, email);
    await B.page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 10000 });
    await B.page.goto("/journal?tab=trades");
    const win = B.page.getByTestId("journal-setup");
    await expect(win).toBeVisible({ timeout: 15000 });
    await expect(win).toContainText("Настройки Журнала уже пришли с другого устройства");
    await expect(B.page.getByTestId("journal-setup-cloud")).toBeVisible();
    await expect(B.page.getByTestId("journal-setup-unit")).toHaveCount(0);
    expect(await B.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    const save = (await B.page.getByTestId("journal-setup-save").boundingBox())!;
    expect(save.x + save.width).toBeLessThanOrEqual(360);
    await shot(B.page, "setup-cloud-only-360");
    await B.page.getByTestId("journal-setup-save").click();
    await expect(win).toBeHidden();
    await expectStoredJournalUnit(B.page, userId, "percent");
    await expectJournalResult(B.page, "+2.00%");
    await B.page.reload();
    await expect(B.page.getByTestId("journal-setup")).toHaveCount(0);
    await expectStoredJournalUnit(B.page, userId, "percent");
    await expectJournalResult(B.page, "+2.00%");
    await expectJournalUnitSetting(B.page, "%");
    await expectStoredJournalUnit(A.page, userId, "percent");
    // Explicit R is also persisted (not merely the fallback after Skip), then synced B → A.
    await B.page.getByTestId("journal-settings-unit").getByRole("radio", { name: "R", exact: true }).click();
    await expect.poll(async () => {
      const rows = (await (await request.get(`${FAKE_SUPABASE}/__test/cloud-rows?email=${q(email)}`)).json()) as { table: string; data: { preferences?: { defaultUnit?: string } } }[];
      return rows.find(row => row.table === "journal_settings")?.data.preferences?.defaultUnit;
    }, { timeout: 15000 }).toBe("R");
    await expectJournalUnitSetting(A.page, "R");
    await expectStoredJournalUnit(A.page, userId, "R");
    await expectJournalResult(A.page, "+2.00 R");
    await B.page.reload();
    await expectJournalUnitSetting(B.page, "R");
    await expectStoredJournalUnit(B.page, userId, "R");
    await expectJournalResult(B.page, "+2.00 R");
    await A.ctx.close();
    await B.ctx.close();
  });
});
