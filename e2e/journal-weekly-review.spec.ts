import { test, expect } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";

test.use({ timezoneId: "UTC", reducedMotion: "reduce" });
for (const [lang, dict] of [["ru", ru], ["en", en]] as const) for (const width of [360, 1440]) {
  test(`weekly review ${lang} ${width}: no sideways scroll, one action is saved for next week`, async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-11-29T12:00:00Z"));
    await seedJournalV2(page, lang); await page.setViewportSize({ width, height: 1000 });
    await page.goto("/journal?tab=review");
    const t = dict.journal.weeklyReview;
    await expect(page.getByTestId("weekly-range")).toHaveText("2026-11-23 — 2026-11-29");
    await expect(page.getByTestId("weekly-closed")).toHaveText("4");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    const save = page.getByTestId("weekly-save-action");
    await expect(save).toBeDisabled();
    await page.getByLabel(t.nextWeekAction).fill("Wait for the close");
    await save.click();
    await expect(page.getByTestId("weekly-saved-action")).toHaveText(t.savedNextWeekAction);
    await page.reload();
    await expect(page.getByLabel(t.nextWeekAction)).toHaveValue("Wait for the close");
  });
}
