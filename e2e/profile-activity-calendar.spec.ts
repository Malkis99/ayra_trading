import { test, expect } from "@playwright/test";
import { seedStatistics } from "./helpers/profile-statistics";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";

for (const lang of ["ru","en"] as const) for (const [width,height] of [[360,844],[390,844],[768,900],[1024,900],[1440,900],[390,520],[1440,520]]) {
  test(`Activity calendar ${lang} ${width}x${height}: all periods, real observations, geometry and keyboard`, async ({page}) => {
    const d=lang==="ru"?ru:en,t=d.profile.statisticsV2;
    await page.setViewportSize({width,height});await page.emulateMedia({reducedMotion:"reduce"});await seedStatistics(page,lang);
    await page.addInitScript(()=>{const game=JSON.parse(localStorage.getItem("ayra_demo_v1")!);const row=game.dailyStats["2026-12-04"];game.dailyStats["2026-12-03"]={...row,totalQuestsCompleted:0,xpGained:0};game.dailyStats["2026-12-02"]={...row,totalQuestsCompleted:1,xpGained:null};game.dailyStats["2026-12-01"]={...row,totalQuestsCompleted:6,xpGained:120};localStorage.setItem("ayra_demo_v1",JSON.stringify(game));});
    const errors:string[]=[];page.on("pageerror",error=>errors.push(error.message));page.on("crash",()=>errors.push("crash"));
    await page.goto("/profile?tab=stats");await expect(page.getByTestId("statistics-activity-value")).toHaveText("9");
    const saved=await page.evaluate(()=>({game:localStorage.getItem("ayra_demo_v1"),journal:localStorage.getItem("ayra_journal_v1")}));
    const activity=page.getByTestId("statistics-activity"),grid=page.getByTestId("statistics-activity-grid");
    for(const [label,count,quests,xp] of [[d.profile.statsTab.periodSelector.d7,7,9,160],[d.profile.statsTab.periodSelector.d30,30,9,160],[d.profile.statsTab.periodSelector.d90,28,12,220],[d.profile.statsTab.periodSelector.all,28,12,220]] as const){
      await page.getByRole("button",{name:label,exact:true}).click();await expect(page.getByTestId("statistics-activity-value")).toHaveText(String(quests));await expect(grid.getByRole("button")).toHaveCount(count);
      const boxes=await grid.getByRole("button").evaluateAll(els=>els.map(el=>{const box=el.getBoundingClientRect();return {width:box.width,height:box.height};}));
      expect(Math.min(...boxes.map(b=>b.width))).toBeGreaterThanOrEqual(44);expect(Math.min(...boxes.map(b=>b.height))).toBeGreaterThanOrEqual(44);expect((await grid.boundingBox())!.height).toBeGreaterThan(70);
      expect(await activity.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
      const zero=grid.locator('[data-date="2026-12-03"]');await zero.focus();await page.keyboard.press("Enter");await expect(zero).toHaveAttribute("aria-pressed","true");await expect(page.getByTestId("activity-selected-day")).toContainText("0");expect(await zero.evaluate(el=>el.matches(":focus-visible"))).toBe(true);
      await expect(grid.locator('[data-date="2026-12-05"]')).toHaveAttribute("data-value","unknown");
      expect(new Set(await grid.getByRole("button").evaluateAll(els=>els.map(el=>el.getAttribute("data-level")))).size).toBeGreaterThanOrEqual(3);
      await activity.getByRole("button",{name:t.questXP,exact:true}).click();await expect(page.getByTestId("statistics-activity-value")).toHaveText(String(xp));await expect(grid.locator('[data-date="2026-12-02"]')).toHaveAttribute("data-value","unknown");
      await activity.getByRole("button",{name:t.quests,exact:true}).click();
    }
    const newest=await grid.getByRole("button").evaluateAll(els=>els.map(el=>el.getAttribute("data-date")));
    await activity.getByRole("button",{name:t.previous,exact:true}).click();await expect(grid.getByRole("button")).toHaveCount(7);
    const older=await grid.getByRole("button").evaluateAll(els=>els.map(el=>el.getAttribute("data-date")));expect(new Set([...newest,...older]).size).toBe(35);
    await activity.getByRole("button",{name:t.next,exact:true}).click();await expect(grid.locator('[data-date="2026-12-05"]')).toHaveCount(1);
    await page.getByRole("tab",{name:d.profile.tabsV3.coins,exact:true}).click();await expect(page.getByRole("tabpanel")).toHaveAttribute("id","profile-panel-coins");
    await page.getByRole("tab",{name:d.profile.tabsV3.stats,exact:true}).click();await expect(page.getByTestId("profile-journal")).toHaveAttribute("data-period","all");await expect(page.getByTestId("statistics-activity-value")).toHaveText("12");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);
    expect(await page.evaluate(()=>({game:localStorage.getItem("ayra_demo_v1"),journal:localStorage.getItem("ayra_journal_v1")}))).toEqual(saved);
  });
}

for(const mode of ["empty","zero","full"] as const)test(`Activity calendar ${mode}: source states across every period and offline`,async({page,context})=>{
  await seedStatistics(page,"en");await page.addInitScript(mode=>{const game=JSON.parse(localStorage.getItem("ayra_demo_v1")!);const base=game.dailyStats["2026-12-04"];game.dailyStats={};if(mode!=="empty")for(let i=0;i<90;i++){const date=new Date(Date.UTC(2026,11,5-i)).toISOString().slice(0,10);game.dailyStats[date]={...base,totalQuestsCompleted:mode==="zero"?0:1,xpGained:mode==="zero"?0:40};}localStorage.setItem("ayra_demo_v1",JSON.stringify(game));},mode);
  await page.goto("/profile?tab=stats");await expect(page.getByTestId("statistics-activity")).toBeVisible();
  for(const [label,count]of [[en.profile.statsTab.periodSelector.d7,7],[en.profile.statsTab.periodSelector.d30,30],[en.profile.statsTab.periodSelector.d90,90],[en.profile.statsTab.periodSelector.all,90]]as const){
    await page.getByRole("button",{name:label,exact:true}).click();await expect(page.getByTestId("statistics-activity-value")).toHaveText(mode==="empty"?"—":mode==="zero"?"0":String(count));
    const grid=page.getByTestId("statistics-activity-grid");if(mode==="empty"&&count===90&&label===en.profile.statsTab.periodSelector.all){await expect(grid).toHaveCount(0);await expect(page.getByText(en.profile.activityCalendar.empty)).toBeVisible();}else await expect(grid.locator(`[data-value="${mode==="empty"?"unknown":mode==="zero"?0:1}"]`)).toHaveCount(count>30?28:count);
  }
  await context.setOffline(true);await expect(page.getByTestId("statistics-activity-value")).toHaveText(mode==="empty"?"—":mode==="zero"?"0":"90");await context.setOffline(false);
});

test("Activity calendar live Guest → A → B → Guest uses each owner's saved days",async({page})=>{
  const A="11111111-1111-4111-8111-111111111111",B="22222222-2222-4222-8222-222222222222";
  await seedStatistics(page,"ru");await page.addInitScript(()=>{(window as unknown as {__AYRA_E2E_AUTH_MOCK__:boolean}).__AYRA_E2E_AUTH_MOCK__=true;});
  await page.goto("/profile?tab=stats");await expect(page.getByTestId("statistics-activity-value")).toHaveText("2");
  await page.evaluate(({A,B})=>{const game=JSON.parse(localStorage.getItem("ayra_demo_v1")!),record=game.dailyStats["2026-12-04"];for(const [id,count]of [[A,7],[B,13]]as const)localStorage.setItem(`ayra:${id}:ayra_demo_v1`,JSON.stringify({...game,dailyStats:{"2026-12-04":{...record,totalQuestsCompleted:count,xpGained:count*20}}}));},{A,B});
  for(const [id,count]of [[A,"7"],[B,"13"],[null,"2"],[A,"7"]]as const){
    await page.evaluate(id=>{if(id){const profile={id,nickname:"CalendarTrader",locale:"ru",timezone:"UTC",age_group:null,minor_mode:false,consent_at:null,consent_version:null,created_at:"",updated_at:""};localStorage.setItem("ayra_mock_auth_v1",JSON.stringify({user:{id,email:`${id}@example.com`,created_at:"2026-01-01T00:00:00Z"},profile}));}else localStorage.removeItem("ayra_mock_auth_v1");window.dispatchEvent(new StorageEvent("storage",{key:"ayra_auth_event",newValue:JSON.stringify({type:id?"AUTH_CLAIMED":"AUTH_SIGNED_OUT",tabId:"calendar-test-other-tab",timestamp:Date.now()})}));},id);
    await expect(page.getByTestId("statistics-activity-value")).toHaveText(count);
    await expect(page.getByTestId("statistics-activity-grid").locator('[data-date="2026-12-04"]')).toHaveAttribute("data-value",count);
  }
});

for(const lang of ["ru","en"]as const)test(`Activity calendar ${lang}: extreme recorded values fit a narrow container`,async({page})=>{
  const d=lang==="ru"?ru:en;await page.setViewportSize({width:360,height:520});await seedStatistics(page,lang);
  await page.addInitScript(()=>{const game=JSON.parse(localStorage.getItem("ayra_demo_v1")!);game.dailyStats["2026-12-04"].xpGained=1234567890123;game.dailyStats["2026-12-04"].totalQuestsCompleted=999999999;localStorage.setItem("ayra_demo_v1",JSON.stringify(game));});
  await page.goto("/profile?tab=stats");const card=page.getByTestId("statistics-activity");await card.getByRole("button",{name:d.profile.statisticsV2.questXP,exact:true}).click();
  const day=card.locator('[data-date="2026-12-04"]');await expect(day).toHaveAttribute("data-value","1234567890123");await day.click();await expect(page.getByTestId("activity-selected-day")).toContainText(new Intl.NumberFormat(lang).format(1234567890123));
  expect(await card.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);expect(await day.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
for(const [timezone,last,expected]of [["America/New_York","2026-11-01","1"],["Asia/Tbilisi","2026-11-02","3"]]as const)test(`Activity calendar DST boundary uses profile ${timezone}`,async({page})=>{
  await seedStatistics(page,"en");await page.clock.setFixedTime(new Date("2026-11-02T02:00:00Z"));await page.addInitScript(({timezone,last})=>{const game=JSON.parse(localStorage.getItem("ayra_demo_v1")!),row=game.dailyStats["2026-12-04"];game.profile.timezone=timezone;game.lastQuestDate=last;game.dailyStats={"2026-11-01":{...row,totalQuestsCompleted:1,xpGained:20},"2026-11-02":{...row,totalQuestsCompleted:2,xpGained:40}};localStorage.setItem("ayra_demo_v1",JSON.stringify(game));},{timezone,last});
  await page.goto("/profile?tab=stats");await page.getByRole("button",{name:en.profile.statsTab.periodSelector.d7,exact:true}).click();const days=page.getByTestId("statistics-activity-grid").getByRole("button");await expect(days).toHaveCount(7);await expect(days.last()).toHaveAttribute("data-date",last);await expect(page.getByTestId("statistics-activity-value")).toHaveText(expected);
});
