import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { seedStatistics } from "./helpers/profile-statistics";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";
import { PROFILE_ACHIEVEMENTS } from "../lib/profile";
import { downloadProfileJSON } from "./helpers/profile-export";
import { readFileSync } from "node:fs";

for (const lang of ["ru", "en"] as const) for (const width of [360,390,768,1024,1440]) {
  test(`Statistics 2 ${lang} ${width}: canonical periods, real activity, settings and read-only data`, async ({ page }) => {
    const d = lang === "ru" ? ru : en, t = d.profile.statisticsV2, display = d.profile.display;
    await page.setViewportSize({width,height:900}); await page.emulateMedia({reducedMotion:"reduce"}); await seedStatistics(page,lang);
    const errors: string[]=[];page.on("pageerror",e=>errors.push(e.message));page.on("crash",()=>errors.push("page crash"));
    await page.goto("/profile?tab=stats");const journal=page.getByTestId("profile-journal");await expect(journal).toHaveAttribute("data-state","local");
    let saved=await page.evaluate(()=>({game:JSON.parse(localStorage.getItem("ayra_demo_v1")!),journal:localStorage.getItem("ayra_journal_v1")}));
    const metric=(id:string)=>journal.getByTestId(`profile-metric-${id}`).locator("dd");
    // Known R: (200 - 50 + 75 + 100) / 100 = 3.25. The fifth closed trade has no R.
    await expect(metric("closed")).toHaveText("5");await expect(metric("r")).toHaveText("+3.25 R");await expect(journal.getByTestId("profile-metric-r")).toContainText(lang==="ru"?"4 из 5":"4 of 5");
    await expect(metric("process")).toHaveText("65/100");await expect(journal.getByTestId("profile-metric-process")).toContainText(lang==="ru"?"2 из 5":"2 of 5");await expect(metric("opened")).toHaveText("6");
    const kpis=await page.getByTestId("profile-kpi-grid").evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(" ").length);expect(kpis).toBe(2);
    const activity=page.getByTestId("statistics-activity");await expect(page.getByTestId("statistics-activity-value")).toHaveText("2");await activity.getByRole("button",{name:t.questXP,exact:true}).click();await expect(page.getByTestId("statistics-activity-value")).toHaveText("40");
    await expect(page.getByTestId("statistics-activity-grid").locator('[data-value="40"]')).toHaveCount(1);
    await page.getByRole("button",{name:d.profile.statsTab.periodSelector.all,exact:true}).click();await expect(metric("closed")).toHaveText("6");await expect(metric("r")).toHaveText("+13.25 R");await expect(page.getByTestId("statistics-activity-value")).toHaveText("5");
    await page.getByRole("button",{name:d.profile.statsTab.periodSelector.d7,exact:true}).click();await expect(metric("closed")).toHaveText("1");await expect(metric("r")).toHaveText("—");await expect(metric("process")).toHaveText("—");
    const coinsTab = page.getByRole("tab", { name: d.profile.tabsV3.coins, exact: true });
    const statsTab = page.getByRole("tab", { name: d.profile.tabsV3.stats, exact: true });
    await coinsTab.click();
    // App Router commits the selected tab asynchronously; finish that visit before returning.
    await expect(coinsTab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel", { name: d.profile.tabsV3.coins, exact: true })).toBeVisible();
    await statsTab.click();
    await expect(statsTab).toHaveAttribute("aria-selected", "true");
    await expect(journal).toHaveAttribute("data-period", "7d");
    await page.getByRole("button",{name:d.profile.statsTab.periodSelector.d30,exact:true}).click();
    if((lang==="ru"&&width===1440)||(lang==="en"&&width===390)){
      mkdirSync("docs/screenshots/profile-statistics-2",{recursive:true});await page.getByRole("heading",{name:t.title,exact:true}).scrollIntoViewIfNeeded();await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:`docs/screenshots/profile-statistics-2/${lang}-${width}-after.png`});
    }
    await page.getByTestId("statistics-progress").locator("summary").click();await expect(page.getByTestId("statistics-achievements")).toContainText(`/${PROFILE_ACHIEVEMENTS.length}`);await expect(page.getByRole("link",{name:"107 Coins"})).toHaveAttribute("href","/profile?tab=coins");
    await page.getByRole("tab",{name:d.profile.tabsV3.overview,exact:true}).click();await expect(page.getByRole("tab")).toHaveCount(5);await expect(page.getByRole("tab",{name:d.profile.tabsV3.edit})).toHaveCount(0);
    const gear=page.getByTestId("profile-settings");await expect(gear).toHaveAttribute("aria-label",display.settings);await gear.focus();await page.keyboard.press("Enter");await expect(page.getByTestId("edit-profile")).toBeVisible();
    const settings=page.getByTestId("profile-display-settings");await settings.getByRole("checkbox",{name:display.plan,exact:true}).uncheck();await settings.getByRole("checkbox",{name:display.progress,exact:true}).uncheck();
    if(lang==="en"&&width===390){await settings.scrollIntoViewIfNeeded();await page.screenshot({path:"docs/screenshots/profile-statistics-2/en-390-display.png"});}
    await page.getByRole("button",{name:d.profile.edit.close,exact:true}).click();await expect(page.getByTestId("overview-plan")).toHaveCount(0);await expect(page.getByTestId("overview-progress")).toHaveCount(0);await expect(page.getByTestId("overview-trader")).toBeVisible();await expect(page.getByTestId("overview-header")).toBeVisible();
    expect(await page.evaluate(()=>({game:JSON.parse(localStorage.getItem("ayra_demo_v1")!),journal:localStorage.getItem("ayra_journal_v1")}))).toEqual(saved);
    await page.reload();await expect(page.getByTestId("overview-header")).toBeVisible();await expect(page.getByTestId("overview-plan")).toHaveCount(0);
    const reloaded=await page.evaluate(()=>({game:JSON.parse(localStorage.getItem("ayra_demo_v1")!),journal:localStorage.getItem("ayra_journal_v1")}));
    // Main also stamps a new persistence revision on reload. All product data must stay identical.
    const {rev:beforeRev,commitId:beforeCommit,...beforeData}=saved.game;
    const {rev:afterRev,commitId:afterCommit,...afterData}=reloaded.game;
    expect(afterData).toEqual(beforeData);expect(reloaded.journal).toBe(saved.journal);expect(afterRev).toBeGreaterThanOrEqual(beforeRev);expect(typeof afterCommit).toBe(typeof beforeCommit);saved=reloaded;
    await gear.click();await expect(settings).toBeVisible();await settings.getByRole("checkbox",{name:display.trading,exact:true}).uncheck();await page.getByRole("button",{name:d.profile.edit.close,exact:true}).click();await expect(page.getByTestId("overview-trader")).toHaveCount(0);await expect(page.getByTestId("overview-header")).toBeVisible();
    await gear.click();await settings.getByRole("button",{name:display.reset}).click();await page.getByRole("button",{name:d.profile.edit.close,exact:true}).click();await expect(page.getByTestId("overview-plan")).toBeVisible();await expect(page.getByTestId("overview-trader")).toBeVisible();await expect(page.getByTestId("overview-progress")).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    expect(await page.evaluate(()=>({game:JSON.parse(localStorage.getItem("ayra_demo_v1")!),journal:localStorage.getItem("ayra_journal_v1")}))).toEqual(saved);expect(errors).toEqual([]);
  });
}

for (const lang of ["ru", "en"] as const) for (const width of [390,1440]) {
  test(`Profile JSON export ${lang} ${width}: disclosure, full history and saved state`, async ({ page }) => {
    const d=lang==="ru"?ru:en;
    await page.setViewportSize({width,height:900});await seedStatistics(page,lang);await page.goto("/profile?tab=stats");
    await expect(page.getByTestId("profile-journal")).toHaveAttribute("data-state","local");
    const before=await page.evaluate(()=>({game:localStorage.getItem("ayra_demo_v1"),journal:localStorage.getItem("ayra_journal_v1")}));
    await expect(page.getByTestId("statistics-progress")).not.toHaveAttribute("open", "");
    const download=await downloadProfileJSON(page,d.profile.statsTab.exportJsonBtn);
    const payload=JSON.parse(readFileSync((await download.path())!,"utf8"));
    expect(download.suggestedFilename()).toMatch(/^ayra-profile-.*\.json$/);
    expect(payload.app).toBe("ayra");expect(payload.user.xp).toBe(35);expect(payload.user.coins).toBe(107);
    expect(payload.journal.trades.map((trade:{id:string})=>trade.id)).toEqual(expect.arrayContaining(["old","unknown","open"]));
    expect(payload.journal.accounts.map((account:{currency:string})=>account.currency)).toEqual(expect.arrayContaining(["USD","EUR"]));
    expect(payload.journal.trades.find((trade:{id:string})=>trade.id==="old").rMultiple).toBe(10);
    expect(payload.marketFocus).toBeTruthy();
    if ((lang === "ru" && width === 1440) || (lang === "en" && width === 390)) {
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({path:`docs/screenshots/profile-statistics-2/export-${lang}-${width}.png`});
    }
    // The same path also works when the disclosure is already open.
    const second=await downloadProfileJSON(page,d.profile.statsTab.exportJsonBtn);
    const again=JSON.parse(readFileSync((await second.path())!,"utf8"));expect(again).toEqual(payload);
    expect(await page.evaluate(()=>({game:localStorage.getItem("ayra_demo_v1"),journal:localStorage.getItem("ayra_journal_v1")}))).toEqual(before);
  });
}
