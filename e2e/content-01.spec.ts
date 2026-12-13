import { expect, test } from "@playwright/test";
import { en } from "../lib/i18n/dictionaries/en";
import { ru } from "../lib/i18n/dictionaries/ru";
import { seedJournalV2 } from "./helpers/journal-v2";

for (const lang of ["ru", "en"] as const) {
  for (const width of [320, 768, 1440]) {
    test(`Help and plans ${lang} ${width}`, async ({ page }) => {
      const d = lang === "ru" ? ru : en;
      await seedJournalV2(page, lang);
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/help");
      const main = page.locator("main");
      await expect(main.getByRole("heading", { name: d.help.title })).toBeVisible();
      await expect(main.locator("summary")).toHaveCount(5);
      const trigger = main.locator("summary").filter({ hasText: d.help.topics.plan.title });
      const answer = main.getByText(d.help.topics.plan.questions.history.answer, { exact: true });
      await expect(answer).toBeHidden();
      await trigger.press("Enter");
      await expect(answer).toBeVisible();
      expect(await main.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      await trigger.press("Space");
      await expect(answer).toBeHidden();

      await page.goto("/plans");
      await expect(main.getByText(d.plans.subtitle, { exact: true })).toHaveCount(1);
      await expect(main.getByText(d.plans.currentPlan, { exact: true })).toHaveCount(1);
      await expect(main.getByRole("button", { name: d.plans.selectPlan.replace("{name}", d.plans.pro.name) })).toBeEnabled();
    });
  }
}
