import { test, expect } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";
for (const lang of ["ru", "en"] as const) for (const width of [320,390,768,1024,1440]) {
  test(`UI-05 ${lang} ${width}: controls and Community keyboard`, async ({ page }) => {
    const d=lang==="ru"?ru:en;
    await seedJournalV2(page,lang);await page.setViewportSize({width,height:width===390?520:900});
    await page.goto('/journal?tab=reports');
    const report=page.getByTestId('reports-advanced'),period=page.getByLabel(d.journal.reports2.period,{exact:true});
    const account=page.getByTestId('reports-account-picker').locator('[data-report-control]');
    const exp=page.getByTestId('reports-export').getByRole('button',{name:d.journal.reports2.exportShort,exact:true});
    for(const control of [period,account,exp]) {
      await expect(control).toBeVisible();await expect(control).toHaveCSS('border-radius','12px');
      const rect=(await control.boundingBox())!;expect(rect.height).toBeGreaterThanOrEqual(width<768?44:36);
      await control.focus();await expect(control).toHaveCSS('outline-width','2px');
    }
    await report.getByTestId('reports-section-comparison').click();
    const choices=report.locator('fieldset label:visible');
    await expect(choices.first()).toBeVisible();
    if(width<768)for(const choice of await choices.all())expect((await choice.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.goto('/journal?tab=accounts');
    await expect(page.getByRole('button',{name:d.journal.accountsTab.editBtn,exact:true}).first()).toBeVisible();
    if(width<768)for(const button of await page.getByTestId('account-card').getByRole('button').all())expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.goto('/journal?tab=plan');await page.locator('#plan-review summary').click();
    const rating=page.locator('#plan-review').getByRole('button',{name:'4★',exact:true});
    await rating.focus();await expect(rating).toBeFocused();
    expect((await rating.boundingBox())!.height).toBeGreaterThanOrEqual(width<768?44:36);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.goto('/community');
    const tabs=page.getByRole('tablist',{name:d.community.title}),items=tabs.getByRole('tab');
    await items.first().focus();await page.keyboard.press('End');
    await expect(items.last()).toHaveAttribute('aria-selected','true');await expect(items.last()).toBeFocused();
    await expect(page.getByRole('tabpanel')).toHaveAccessibleName(d.community.tabs.myProfile);
    await page.keyboard.press('Home');await expect(items.first()).toHaveAttribute('aria-selected','true');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  });
}
