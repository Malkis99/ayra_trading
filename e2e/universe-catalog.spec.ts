import { expect, test } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";

for (const [lang, width] of [["ru", 360], ["en", 1440]] as const) {
  test(`Universe catalog renders new published-style metadata without a code change ${lang} ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await seedJournalV2(page, lang);
    const added = { id: "skin.future_collection", revision: 3, feature: "eliteCosmetics", names: { ru: "Новый образ сезона", en: "New seasonal look" }, palette: { type: "palette", top: "#102030", bottom: "#203040", shoes: "#304050", accent: "#d6a94a" } };
    // Synthetic additional published record. The production reader is covered by the DB and server tests.
    await page.route("**/api/billing/universe/catalog", async route => {
      const response = await route.fetch();
      const original = await response.json();
      await route.fulfill({ response, json: { styles: [...original.styles, added] } });
    });
    await page.goto("/profile");
    const picker = page.getByTestId("membership-appearance");
    await expect(picker.getByTestId("membership-style-skin.pro_violet")).toBeDisabled();
    const current = picker.getByTestId("membership-style-skin.future_collection");
    await expect(current).toContainText(added.names[lang]);
    await expect(current).toBeDisabled();
    await expect(page.locator("[data-membership-style]")).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
