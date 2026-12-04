import { test, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { seedJournalV2 } from "./helpers/journal-v2";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";

for (const lang of ["ru","en"] as const) for (const width of [360,390,768,1024,1440]) {
  test(`Overview 2 ${lang} ${width}: canonical values, plans, navigation and no product writes`,async({page})=>{
    const d=lang==="ru"?ru:en,t=d.profile.overviewV3;
    await page.setViewportSize({width,height:900});await page.clock.setFixedTime(new Date("2026-12-04T12:00:00Z"));await seedJournalV2(page,lang);
    await page.addInitScript(()=>{
      if(sessionStorage.getItem("overview-seeded"))return;sessionStorage.setItem("overview-seeded","1");
      const game=JSON.parse(localStorage.getItem("ayra_demo_v1")!);game.name="OverviewTrader_Long_Name";game.coins=17;game.xp=45;game.level=2;game.achievements={firstTrade:true,firstPlan:true};localStorage.setItem("ayra_demo_v1",JSON.stringify(game));
      const raw=JSON.parse(localStorage.getItem("ayra_journal_v1")!), at="2026-12-04T10:00:00Z";
      const base={date:"2026-12-04",bias:[],levels:[],events:[],checklist:[{text:"Check one",done:false},{text:"Check two",done:false}],createdAt:at,updatedAt:at,firstSavedAt:at,review:{rating:0,followedPlan:"yes",emotions:[],completedAt:at}};
      raw.plans=[base,{...base,date:"2026-12-05"},{...base,date:"2026-12-03",deletedAt:at}];
      raw.weekPlans=[{weekStartDate:"2026-11-30",goals:["One","Two"],focus:"Risk",createdAt:at,updatedAt:at}];
      raw.trades.push({...raw.trades[0],id:"unknown-today",instrument:"VERY_LONG_INSTRUMENT_SYMBOL_FOR_LAYOUT_TEST",accountId:"eur",openedAt:at,closedAt:at,rMultiple:undefined,pnlMoney:undefined,result:undefined,processScore:undefined,source:"import",verification:"imported"});
      raw.trades.push({...raw.trades[0],id:"future",instrument:"FUTURE",openedAt:"2027-01-01T00:00:00Z",closedAt:"2027-01-01T01:00:00Z",rMultiple:999});
      raw.trades.push({...raw.trades[0],id:"old",instrument:"OLD",openedAt:"2001-01-01T00:00:00Z",closedAt:"2001-01-01T01:00:00Z",rMultiple:999});
      raw.trades.push({...raw.trades[0],id:"deleted",instrument:"DELETED",deletedAt:at,rMultiple:999});
      localStorage.setItem("ayra_journal_v1",JSON.stringify(raw));
    });
    const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));page.on("crash",()=>errors.push("crash"));
    await page.goto("/profile");const trade=page.getByTestId("overview-trader"),plan=page.getByTestId("overview-plan");
    await expect(trade).toHaveAttribute("data-state","local");await expect(page.getByTestId("overview-coins")).toHaveText("17");
    await expect(page.getByTestId("overview-header").getByRole("progressbar")).toHaveAttribute("aria-valuenow","45");
    await expect(trade.getByTestId("profile-metric-closed").locator("dd")).toHaveText("5");
    await expect(trade.getByTestId("profile-metric-r").locator("dd")).toHaveText("+3.25 R");
    await expect(trade.getByTestId("profile-metric-r")).toContainText(lang==="ru"?"4 из 5":"4 of 5");
    await expect(trade.getByTestId("profile-metric-process")).toContainText(lang==="ru"?"2 из 5":"2 of 5");
    await expect(page.getByTestId("overview-checklist")).toHaveText(lang==="ru"?"0 из 2":"0 of 2");
    await expect(page.getByTestId("overview-preparation")).toHaveText(t.unconfirmed);
    await expect(page.getByTestId("overview-review")).toHaveText(t.completed);
    await expect(page.getByTestId("overview-review-fields")).toContainText(lang==="ru"?"0 из 6":"0 of 6");
    await expect(page.getByTestId("overview-week-plan")).toHaveText(t.saved);
    await expect(page.getByTestId("overview-week")).not.toContainText("%");
    await expect(trade.getByTestId("overview-recent-trade")).toHaveCount(3);
    await expect(trade.getByTestId("overview-recent-trade").first()).toContainText("VERY_LONG_INSTRUMENT");
    await expect(trade.getByTestId("overview-recent-trade").first()).toContainText("—");
    await expect(trade.getByTestId("overview-recent-trades")).not.toContainText(/FUTURE|DELETED|OLD/);
    const grid=await trade.getByTestId("profile-kpi-grid").evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(" ").length);expect(grid).toBe(2);
    const before=await page.evaluate(()=>({game:localStorage.getItem("ayra_demo_v1"),journal:localStorage.getItem("ayra_journal_v1")}));
    const stage=page.getByTestId("profile-stage");await stage.evaluate(el=>{(window as unknown as {stageNode:Element}).stageNode=el;});
    await page.getByTestId("overview-quests").locator("summary").focus();await page.keyboard.press("Enter");await expect(page.getByTestId("overview-quests").getByRole("link")).toHaveAttribute("href","/quests");
    await page.getByTestId("overview-goals").locator("summary").click();await expect(page.getByTestId("overview-goals")).toContainText(t.noGoals);
    await page.getByTestId("social-stats").getByRole("button").first().click();await expect(page.getByTestId("social-list")).toBeVisible();await page.keyboard.press("Escape");
    const stageBefore=await stage.boundingBox();
    await page.getByRole("link",{name:d.profile.coinsTab.balance,exact:true}).click();await expect(page.getByRole("tab",{name:d.profile.tabsV3.coins,exact:true})).toHaveAttribute("aria-selected","true");await expect(page.getByTestId("coins-balance-value")).toHaveText("17");
    if(width>=1024)expect((await stage.boundingBox())!.y).toBeCloseTo(stageBefore!.y,0);
    await page.getByRole("tab",{name:d.profile.tabsV3.overview,exact:true}).click();expect(await stage.evaluate(el=>el===(window as unknown as{stageNode:Element}).stageNode)).toBe(true);
    await plan.getByRole("link",{name:/→/}).click();await expect(page).toHaveURL(/tab=plan.*date=2026-12-04/);await page.goBack();
    await trade.getByRole("link",{name:d.profile.journalEvidence.reports,exact:true}).click();await expect(page).toHaveURL(/tab=reports/);await page.goBack();
    await expect(page.getByTestId("overview-coins")).toHaveText("17");
    const after=await page.evaluate(()=>({game:localStorage.getItem("ayra_demo_v1"),journal:localStorage.getItem("ayra_journal_v1")}));expect(after).toEqual(before);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);
    if((lang==="ru"&&width===1440)||(lang==="en"&&width===390)){
      const out="docs/screenshots/profile-overview-2";mkdirSync(out,{recursive:true});
      await page.getByTestId("profile-content-scroll").evaluate(el=>{el.scrollTop=0;});if(width<1024)await page.getByTestId("overview-header").scrollIntoViewIfNeeded();
      await page.screenshot({path:`${out}/${lang}-${width}-after-top.png`,animations:"disabled"});
      const metrics=await page.getByTestId("overview-v3").evaluate(el=>({height:el.getBoundingClientRect().height,width:el.getBoundingClientRect().width}));writeFileSync(`${out}/${lang}-${width}-geometry.json`,JSON.stringify(metrics,null,2));
      if(width>=1024)await page.getByTestId("profile-content-scroll").evaluate(el=>{el.scrollTop=el.scrollHeight;});else await trade.scrollIntoViewIfNeeded();await page.screenshot({path:`${out}/${lang}-${width}-after-bottom.png`,animations:"disabled"});
    }
  });
}
