import { test, expect, type Page } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { financeAccount, financeFixture } from "../lib/journal/__fixtures__/dashboard-finance";
import fs from "node:fs";

test.use({ timezoneId:"UTC", reducedMotion:"reduce" });
async function seed(page:Page, lang="ru", mode="partial") {
  await page.clock.setFixedTime(new Date("2026-10-30T12:00:00Z"));
  await seedJournalV2(page,lang);
  await page.addInitScript(({account,trades,mode})=>{
    if(sessionStorage.getItem("finance-seeded")) return;
    sessionStorage.setItem("finance-seeded","1");
    const doc=JSON.parse(localStorage.getItem("ayra_journal_v1")!);
    doc.accounts=[account];doc.trades=mode==="empty" ? [] : trades;doc.preferences={...doc.preferences};delete doc.preferences.defaultUnit;localStorage.setItem("ayra_journal_unit","money");
    localStorage.setItem("ayra_journal_v1",JSON.stringify(doc));
  },{account:financeAccount,trades:financeFixture(mode==="full"),mode});
}

test("18 closed trades: cash survives seven missing R; units agree across all filtered panels",async({page})=>{
  await seed(page);await page.goto("/journal?tab=dashboard");
  const original=await page.evaluate(()=>JSON.parse(localStorage.getItem("ayra_journal_v1")!).trades);
  const toolbar=page.getByTestId("dashboard-toolbar"), result=page.getByTestId("dashboard-value-result");
  await expect(result).toContainText("738,48");
  await expect(page.getByTestId("dashboard-month-result")).toContainText("738,48");
  await expect(page.getByTestId("dashboard-value-profitFactor")).toHaveText("3.88");
  await expect(page.getByTestId("dashboard-value-winrate")).toHaveText("55.6%");
  await expect(page.getByTestId("dashboard-value-avgWinLoss")).toContainText("99,50");
  await expect(page.getByTestId("dashboard-value-avgWinLoss")).toContainText("32,07");
  await expect(page.getByTestId("dashboard-calendar").getByRole("radio")).toHaveCount(0);
  await expect(page.getByTestId("dashboard-finance-path")).toBeVisible();
  await toolbar.getByRole("radio",{name:"R",exact:true}).click();
  await expect(result).toHaveText("+9.45 R");
  await expect(page.getByTestId("dashboard-finance-context")).toHaveAttribute("aria-label",/7\/18/);
  await expect(page.getByTestId("dashboard-finance-context")).toContainText("11/18");
  await expect(page.getByTestId("dashboard-month-result")).toHaveText("+9.45 R*");
  await expect(page.getByTestId("dashboard-recent").locator("strong").filter({hasText:"—"})).toHaveCount(4);
  await expect(page.getByTestId("dashboard-calendar").getByRole("button",{name:/^2026-10-12:/})).toContainText("—");
  await toolbar.getByRole("radio",{name:"%",exact:true}).click();
  await expect(result).toHaveText("+7.38%");
  await expect(page.getByTestId("dashboard-month-result")).toHaveText("+7.38%");
  await expect(page.getByTestId("dashboard-recent")).toContainText("-0.26%");
  await expect(page.getByTestId("dashboard-value-profitFactor")).toHaveText("3.88");
  await expect(page.getByTestId("dashboard-value-process")).toHaveText("70/100");
  await expect(page.getByTestId("dashboard-value-winrate")).toHaveText("55.6%");
  await toolbar.getByRole("radio",{name:"%",exact:true}).focus();await page.keyboard.press("Home");
  await expect(toolbar.getByRole("radio",{name:"$",exact:true})).toBeFocused();await expect(result).toContainText("738,48");
  await page.keyboard.press("End");await expect(result).toHaveText("+7.38%");
  await page.reload();await expect(toolbar.getByRole("radio",{name:"%",exact:true})).toHaveAttribute("aria-checked","true");
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem("ayra_journal_v1")!).trades)).toEqual(original);
  // Filters use closing dates: every opening is in September, all 18 closings are in October.
  await toolbar.getByRole("button",{name:/^Период/}).click();await page.getByRole("option",{name:"Текущий месяц",exact:true}).click();
  await expect(result).toHaveText("+7.38%");
});

for(const width of [390,1440]) test(`boundary gauges and long average values fit ${width}`,async({page})=>{
  await seed(page,"en");await page.setViewportSize({width,height:1000});await page.goto("/journal?tab=dashboard");
  for(const [score,winRate] of [[0,0],[50,1],[70,5/9],[100,1]]){
    await page.evaluate(({trades,score,winRate})=>{const d=JSON.parse(localStorage.getItem("ayra_journal_v1")!);d.trades=trades.map((trade,index)=>({...trade,processScore:score,result:index<winRate*18 ? "win":"loss",pnlMoney:index<winRate*18 ? 123456789.12:-98765432.10}));localStorage.setItem("ayra_journal_v1",JSON.stringify(d));},{trades:financeFixture(true),score,winRate});await page.reload();
    await expect(page.locator('[data-kind="process"]')).toHaveAttribute("aria-valuenow",String(score));
    await expect(page.getByTestId("dashboard-value-winrate")).toHaveText(`${(winRate*100).toFixed(1)}%`);
    for(const kind of ["winrate","process"]){
      const bounds=await page.locator(`[data-kind="${kind}"] svg`).evaluate(el=>{const view=(el as SVGSVGElement).viewBox.baseVal;return {width:view.width,height:view.height,texts:[...el.querySelectorAll("text")].map(t=>{const r=t.getBBox();return {x:r.x,y:r.y,right:r.x+r.width,bottom:r.y+r.height};})};});
      for(const text of bounds.texts){expect(text.x).toBeGreaterThanOrEqual(0);expect(text.y).toBeGreaterThanOrEqual(0);expect(text.right).toBeLessThanOrEqual(bounds.width);expect(text.bottom).toBeLessThanOrEqual(bounds.height+.5);}
    }
    const overflow=await page.getByTestId("dashboard-value-avgWinLoss").evaluate(el=>el.scrollWidth>el.clientWidth+1);expect(overflow).toBe(false);
    await expect(page.getByTestId("dashboard-value-result")).not.toContainText(/NaN|Infinity/);
  }
});

test("missing capital is actionable, not zero; a restored base and account selection apply consistently",async({page})=>{
  await seed(page);await page.goto("/journal?tab=dashboard");
  await page.evaluate(()=>{const d=JSON.parse(localStorage.getItem("ayra_journal_v1")!);delete d.accounts[0].startBalance;localStorage.setItem("ayra_journal_v1",JSON.stringify(d));});await page.reload();
  await page.getByTestId("dashboard-toolbar").getByRole("radio",{name:"%",exact:true}).click();
  await expect(page.getByTestId("dashboard-value-result")).toHaveText("—");
  await page.locator('[data-metric="result"]').getByRole("button").click();
  await expect(page.getByRole("dialog").getByRole("link")).toHaveAttribute("href",`/journal?tab=accounts&editAccount=${financeAccount.id}&accountField=startBalance`);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("dashboard-finance-path")).toHaveCount(0);
  await expect(page.getByTestId("dashboard-value-profitFactor")).toHaveText("3.88");
  await page.getByTestId("dashboard-toolbar").getByRole("radio",{name:"$",exact:true}).click();await expect(page.getByTestId("dashboard-value-result")).toContainText("738,48");
  await page.evaluate(()=>{const d=JSON.parse(localStorage.getItem("ayra_journal_v1")!);d.accounts[0].startBalance=10000;localStorage.setItem("ayra_journal_v1",JSON.stringify(d));});await page.reload();
  await page.getByTestId("dashboard-toolbar").getByRole("radio",{name:"%",exact:true}).click();
  await expect(page.getByTestId("dashboard-value-result")).toHaveText("+7.38%");await expect(page.getByTestId("dashboard-month-result")).toHaveText("+7.38%");
  await expect(page.getByTestId("dashboard-finance-context").getByRole("link")).toHaveCount(0);
});

for(const lang of ["ru","en"]) for(const width of [360,390,1280,1440]) test(`finance geometry and units ${lang} ${width}`,async({page})=>{
  await seed(page,lang);await page.setViewportSize({width,height:1000});await page.goto("/journal?tab=dashboard");
  const geometry:Record<string,unknown>={};
  for(const state of ["partial","full","empty"]){
    if(state!=="partial") {await page.evaluate(({trades})=>{const d=JSON.parse(localStorage.getItem("ayra_journal_v1")!);d.trades=trades;localStorage.setItem("ayra_journal_v1",JSON.stringify(d));},{trades:state==="empty" ? [] : financeFixture(true)});await page.reload();}
    for(const unit of ["$","R","%"]){
      await page.getByTestId("dashboard-toolbar").getByRole("radio",{name:unit,exact:true}).click();
      await expect(page.getByTestId("dashboard-2")).toHaveAttribute("aria-busy","false");
      await page.evaluate(async()=>{await document.fonts.ready;document.scrollingElement?.scrollTo(0,0);document.querySelector("main")?.scrollTo(0,0);});
      const boxes=await page.locator("[data-metric]").evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};}));
      expect(Math.max(...boxes.map(b=>b.height))-Math.min(...boxes.map(b=>b.height))).toBeLessThan(2);
      const overflow=await page.locator("[data-metric] dd:not([class*=metricContext])").evaluateAll(nodes=>nodes.filter(el=>el.scrollWidth>el.clientWidth+1).length);expect(overflow).toBe(0);
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      const calendar=await page.getByTestId("dashboard-calendar").boundingBox();geometry[state+unit]={boxes,calendar};
      if(state!=="empty") {
        // Text fits inside the ring; SVG axes and all scores stay inside their viewport.
        const ring=await page.locator('[data-kind="winrate"] svg').evaluate(el=>{const text=el.querySelector("text")!.getBBox();return {x:text.x,y:text.y,right:text.x+text.width,bottom:text.y+text.height};});
        expect(ring.x).toBeGreaterThan(9);expect(ring.right).toBeLessThan(71);expect(ring.y).toBeGreaterThan(9);expect(ring.bottom).toBeLessThan(71);
      }
      if(process.env.DASHBOARD_SHOTS){
        fs.mkdirSync(process.env.DASHBOARD_SHOTS,{recursive:true});
        const prefix=`${process.env.DASHBOARD_SHOTS}/${lang}-${width}-${unit==="$"?"money":unit==="%"?"percent":"R"}-${state}`;
        await page.screenshot({path:`${prefix}.png`});
        if(state==="partial" && [390,1440].includes(width)) {
          await page.getByTestId("dashboard-calendar").scrollIntoViewIfNeeded();await page.screenshot({path:`${prefix}-calendar.png`});
          await page.getByTestId("today-panel").scrollIntoViewIfNeeded();await page.screenshot({path:`${prefix}-today.png`});
        }
      }
    }
  }
  const frames=Object.values(geometry) as {boxes:{x:number;y:number;width:number;height:number}[];calendar:{y:number;height:number}}[];
  for(const frame of frames) {expect(Math.abs(frame.calendar.y-frames[0].calendar.y)).toBeLessThan(2);expect(Math.abs(frame.calendar.height-frames[0].calendar.height)).toBeLessThan(2);}
  if(process.env.DASHBOARD_SHOTS)fs.writeFileSync(`${process.env.DASHBOARD_SHOTS}/${lang}-${width}-geometry.json`,JSON.stringify(geometry,null,2));
});
