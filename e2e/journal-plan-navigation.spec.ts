import { test, expect } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";

test.use({ reducedMotion: "reduce" });
for (const lang of ["ru", "en"] as const) {
  const d = lang === "ru" ? ru : en;
  for (const [width, height] of [[320,844],[360,844],[375,844],[390,844],[414,844],[430,844],[768,900],[1024,900],[1440,900],[390,520]]) {
    test(`UI-04 ${lang} ${width}x${height}: aligned controls, calendar, actions and civil navigation`, async ({page}) => {
      await seedJournalV2(page, lang);
      await page.clock.setFixedTime(new Date("2026-12-31T12:00:00Z"));
      await page.setViewportSize({width,height});
      await page.goto("/journal?tab=plan&date=2026-12-31");
      const plan=page.getByTestId("trading-plan"), nav=page.getByRole("group",{name:d.journal.planPresentation.navigation,exact:true}), date=page.getByLabel(d.journal.planWorkspace.date,{exact:true});
      await expect(date).toHaveAttribute("data-value","2026-12-31");
      await expect(plan.getByTestId("plan-zone")).toHaveText("UTC+4");
      const before=await page.evaluate(()=>localStorage.getItem("ayra_journal_v1"));
      const prev=nav.getByRole("button",{name:d.journal.prevBtn,exact:true}),next=nav.getByRole("button",{name:d.journal.nextBtn,exact:true});
      const a=(await prev.boundingBox())!,b=(await date.boundingBox())!,c=(await next.boundingBox())!;
      expect(a.height).toBe(44);expect(b.height).toBe(44);expect(c.height).toBe(44);
      expect(a.y).toBe(b.y);expect(c.y).toBe(b.y);
      expect(a.x+a.width).toBeLessThanOrEqual(b.x);expect(b.x+b.width).toBeLessThanOrEqual(c.x);
      const menu=page.getByTestId("plan-actions").locator("[data-report-control]");
      await menu.focus();await page.keyboard.press("Enter");
      await expect(plan.getByRole("button",{name:d.journal.tradingPlan.copyPrevPlanBtn,exact:true})).toBeVisible();
      await expect(plan.getByText(d.journal.planBackup.title,{exact:true})).toBeVisible();
      await page.keyboard.press("Escape");await expect(menu).toBeFocused();
      await date.focus();await page.keyboard.press("Enter");
      const calendar=page.getByRole("dialog",{name:d.forms.pickDate,exact:true});
      await expect(calendar.getByRole("grid")).toBeVisible();
      await calendar.getByRole("button",{name:d.forms.nextMonth,exact:true}).click();
      await expect(calendar.getByRole("grid")).toHaveAttribute("aria-label",/2027/);
      await calendar.getByRole("button",{name:d.forms.prevMonth,exact:true}).click();
      await expect(calendar.getByRole("grid")).toHaveAttribute("aria-label",/2026/);
      const done=calendar.getByRole("button",{name:d.forms.done,exact:true});await done.focus();await expect(done).toBeFocused();await expect(done).toBeInViewport();
      const calendarDay=calendar.locator('[role="grid"] button[tabindex="0"]');await calendarDay.focus();await expect(calendarDay).toBeFocused();await page.keyboard.press("Escape");
      await expect(calendar).toHaveCount(0);await expect(date).toBeFocused();
      await expect(date).toHaveAttribute("data-value","2026-12-31");
      await next.click();await expect(date).toHaveAttribute("data-value","2027-01-01");
      await expect(page).toHaveURL(/date=2027-01-01/);
      await page.reload();await expect(date).toHaveAttribute("data-value","2027-01-01");
      await plan.getByRole("radio",{name:d.journal.tradingPlan.weekTab,exact:true}).click();
      const week=page.getByTestId("plan-week-range");await expect(week).toContainText("2026");await expect(week).toContainText("2027");await expect(week).not.toContainText(/\d{4}-\d{2}-\d{2}/);
      await next.click();await expect(week).toHaveAttribute("datetime","2027-01-04");
      await prev.click();await expect(week).toHaveAttribute("datetime","2026-12-28");
      await plan.getByRole("radio",{name:d.journal.tradingPlan.dayTab,exact:true}).click();
      await expect(date).toHaveAttribute("data-value","2027-01-01");
      await expect(plan.getByText(d.journal.planWorkspace.riskScope,{exact:true})).toBeVisible();
      expect(await page.evaluate(()=>localStorage.getItem("ayra_journal_v1"))).toBe(before);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    });
  }
}

test.describe("UI-04 profile day boundaries",()=>{
  test.use({timezoneId:"Asia/Tokyo"});
  for(const [zone,at,day]of[["Asia/Tbilisi","2026-12-31T20:30:00Z","2027-01-01"],["America/New_York","2026-03-08T03:30:00Z","2026-03-07"],["America/New_York","2026-03-08T07:30:00Z","2026-03-08"]])test(`${zone} at ${at}: profile day, not device day`,async({page})=>{
    await seedJournalV2(page,"en");await page.clock.setFixedTime(new Date(at));
    await page.addInitScript(zone=>{if(sessionStorage.getItem("ui04-zone"))return;sessionStorage.setItem("ui04-zone","1");const g=JSON.parse(localStorage.getItem("ayra_demo_v1")!);g.profile.timezone=zone;localStorage.setItem("ayra_demo_v1",JSON.stringify(g));},zone);
    await page.goto("/journal?tab=plan&date=2026-01-01");const date=page.getByLabel(en.journal.planWorkspace.date,{exact:true});await expect(date).toHaveAttribute("data-value","2026-01-01");
    await page.getByRole("group",{name:en.journal.planPresentation.navigation}).getByRole("button",{name:en.journal.today,exact:true}).click();await expect(date).toHaveAttribute("data-value",day);
    await date.click(); const calendar=page.getByRole("dialog",{name:en.forms.pickDate,exact:true}); await calendar.getByRole("button",{name:en.forms.today,exact:true}).click(); await expect(date).toHaveAttribute("data-value",day); await page.keyboard.press("Escape");
    await page.reload();await expect(date).toHaveAttribute("data-value",day);
    expect(await page.evaluate(()=>JSON.parse(localStorage.getItem("ayra_demo_v1")!).profile.timezone)).toBe(zone);
  });
});
