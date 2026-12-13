import { expect, test } from "@playwright/test";
import { en } from "../lib/i18n/dictionaries/en";
import { ru } from "../lib/i18n/dictionaries/ru";
import { seedJournalV2 } from "./helpers/journal-v2";

for (const lang of ["ru", "en"] as const) {
  for (const width of [320, 768, 1440]) {
    test(`UI-09 ${lang} ${width}: guest home and official news controls`, async ({ page }) => {
      const d = lang === "ru" ? ru : en;
      await seedJournalV2(page, lang);
      await page.setViewportSize({ width, height: width === 320 ? 520 : 900 });
      await page.goto("/");
      const banner = page.getByTestId("guest-banner");
      await expect(banner).toContainText(d.guestBanner.text);
      await expect(banner.getByRole("link")).toHaveAttribute("href", "/login");
      await banner.getByRole("button", { name: d.guestBanner.dismissBtn }).press("Enter");
      await expect(banner).toBeHidden();

      await page.goto("/market?tab=news");
      await expect(page.getByTestId("market-disclaimer")).toContainText(d.market.disclaimer);
      const news = page.getByTestId("official-news");
      await expect(news.getByRole("link", { name: d.market.officialNews.howFiltered })).toHaveAttribute("href", "/help");
      const medium = news.getByTestId("official-news-level-medium");
      await medium.hover();
      await medium.press("Space");
      await expect(medium).toHaveAttribute("aria-pressed", "true");
      expect(await medium.evaluate(el => el.matches(":focus-visible"))).toBe(true);
      expect((await medium.boundingBox())!.height).toBeGreaterThanOrEqual(width < 768 ? 44 : 36);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }
}
