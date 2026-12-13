import { expect, test } from "@playwright/test";
import { en } from "../lib/i18n/dictionaries/en";
import { ru } from "../lib/i18n/dictionaries/ru";
import { seedJournalV2 } from "./helpers/journal-v2";

for (const [lang, width] of [["ru", 360], ["en", 360], ["ru", 1440], ["en", 1440]] as const) {
  test(`UI-11 ${lang} ${width}: settings, sign-in help, legal notices and 404`, async ({ page, baseURL }) => {
    const d = lang === "ru" ? ru : en;
    await seedJournalV2(page, lang);
    await page.addInitScript(() => { (window as unknown as { __AYRA_E2E_AUTH_MOCK__: boolean }).__AYRA_E2E_AUTH_MOCK__ = true; });
    await page.context().addCookies([{ name: "NEXT_LOCALE", value: lang, url: baseURL! }]);
    await page.setViewportSize({ width, height: width === 360 ? 740 : 900 });
    const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

    await page.goto("/settings/interface");
    await expect(page.getByTestId("settings-section-interface").getByRole("heading", { name: d.settings.sections.interface.title, exact: true })).toBeVisible();
    await fits();

    await page.goto("/login");
    const help = page.locator("summary").filter({ hasText: d.auth.signInHelp });
    const hint = page.getByTestId("old-account-hint");
    await expect(hint).toBeHidden();
    await help.press("Enter");
    await expect(hint).toBeVisible();
    expect(await help.evaluate(el => el.matches(":focus-visible"))).toBe(true);
    await fits();

    for (const [route, title] of [["privacy", d.legal.privacyTitle], ["terms", d.legal.termsTitle]]) {
      await page.goto(`/legal/${route}`);
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
      const date = page.locator('time[datetime="2025-01-01"]');
      await expect(date).toContainText(lang === "ru" ? "1 января 2025" : "January 1, 2025");
      await expect(page.getByText(d.legal.draftDisclaimerText, { exact: true })).toBeVisible();
      await fits();
    }

    const response = await page.goto("/ui-11-no-such-route");
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: `404 · ${d.notFoundPage.title}` })).toBeVisible();
    await fits();
    await page.locator("main").getByRole("link", { name: d.notFoundPage.home, exact: true }).press("Enter");
    await expect(page).toHaveURL(/\/$/);
    await page.goBack();
    await expect(page.getByRole("heading", { name: `404 · ${d.notFoundPage.title}` })).toBeVisible();
  });
}
