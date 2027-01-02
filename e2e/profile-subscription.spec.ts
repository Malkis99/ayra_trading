import { test, expect } from "@playwright/test";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";
import { seedJournalV2 } from "./helpers/journal-v2";

const owner = "11111111-1111-4111-8111-111111111111";
for (const [lang, width] of [["ru",360],["en",1440]] as const) {
  test(`Subscription profile ${lang} ${width}: confirmed access and isolated sandbox history`, async ({ page }, testInfo) => {
    const dictionary = (lang === "ru" ? ru : en).plans;
    const t = dictionary.management, change = dictionary.change;
    await page.setViewportSize({ width, height: 900 });
    await seedJournalV2(page, lang);
    await page.addInitScript(({ owner, lang }) => {
      (window as unknown as { __AYRA_E2E_AUTH_MOCK__: boolean }).__AYRA_E2E_AUTH_MOCK__ = true;
      const profile = { id: owner, nickname: "SubscriptionTester", locale: lang, timezone: "UTC", age_group: "25-34", minor_mode: false, consent_at: "2026-01-01T00:00:00Z", consent_version: "1.0-draft", created_at: "", updated_at: "" };
      localStorage.setItem("ayra_mock_auth_v1", JSON.stringify({ user: { id: owner, email: "test@example.com", created_at: "2026-01-01T00:00:00Z" }, profile }));
    }, { owner, lang });
    const paidThrough = new Date(Date.now() + 86400000 * 30).toISOString();
    await page.route("**/api/billing/status", route => route.fulfill({ json: { userId: owner, plan: "Pro", subscription: { plan: "Pro", status: "active", paid_through: paidThrough }, creemTestEnabled: true } }));
    await page.route("**/api/billing/creem-test", route => {
      const isPro = route.request().postDataJSON().plan === "Pro";
      return route.fulfill({ json: { status: isPro ? "confirmed" : "not_started", paidThrough: isPro ? paidThrough : null, portalAvailable: isPro } });
    });
    await page.route("**/api/billing/creem-test/history", route => route.fulfill({ json: { userId: owner, available: true, hasMore: false, items: [{ id: "tran_fixture", plan: "Pro", amountPaid: 1290, refundedAmount: 0, currency: "USD", status: "paid", periodEnd: paidThrough, observedAt: new Date().toISOString() }] } }));
    let submitted = 0;
    await page.route("**/api/billing/creem-test/change", route => {
      if (route.request().method() === "GET") return route.fulfill({ json: { enabled: true, canConfirm: true, userId: owner, current: "Pro", pending: null } });
      const data = route.request().postDataJSON();
      if (data.action === "preview") return route.fulfill({ json: { userId: owner, quote: { from: "Pro", to: "Elite", kind: "upgrade", estimatedDue: 1845, credit: 645, newMonthlyPrice: 2490, currency: "USD", effectiveAt: paidThrough } } });
      submitted++;
      return route.fulfill({ json: { userId: owner, current: "Pro", pending: { target_plan: "Elite", state: "scheduled", effective_at: paidThrough } } });
    });
    await page.goto("/profile/subscription");
    await expect(page.getByRole("heading", { name: t.title })).toBeVisible();
    await expect(page.getByText(t.featureNames.proCosmetics, { exact: true })).toBeVisible();
    await expect(page.getByText(t.featureNames.eliteCosmetics, { exact: true })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: t.history })).toBeVisible();
    await expect(page.getByText(t.paid, { exact: true }).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll("main")].every(main => main.scrollWidth <= main.clientWidth))).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("subscription.png"), fullPage: true });
    await page.getByRole("combobox", { name: change.choose }).selectOption("Elite");
    await page.getByRole("button", { name: change.preview }).click();
    await expect(page.getByText(change.estimate, { exact: true })).toBeVisible();
    expect(submitted).toBe(0);
    await page.screenshot({ path: testInfo.outputPath("plan-change-preview.png") });
    await page.getByRole("button", { name: change.confirm }).click();
    await expect(page.getByText(change.pending, { exact: false })).toBeVisible();
    expect(submitted).toBe(1);
    await expect(page.getByText(t.featureNames.eliteCosmetics, { exact: true })).toHaveCount(0);
    await page.getByRole("heading", { name: t.history }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath("subscription-history.png") });
  });
}
