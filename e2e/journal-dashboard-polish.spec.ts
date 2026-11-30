import { test, expect } from "@playwright/test";
import fs from "node:fs";
import { seedJournalV2 } from "./helpers/journal-v2";
import { financeAccount, financeFixture } from "../lib/journal/__fixtures__/dashboard-finance";
import { formatFinance } from "../lib/journal/dashboard-finance";

test.use({timezoneId:"UTC",reducedMotion:"reduce"});
for(const lang of ["ru","en"]) for(const width of [360,390,768,1280,1440]) test(`compact toolbar and average composition ${lang} ${width}`,async({page})=>{
  await page.clock.setFixedTime(new Date("2026-10-30T12:00:00Z"));await seedJournalV2(page,lang);await page.setViewportSize({width,height:1000});
  await page.addInitScript(({account,trades})=>{
    if(sessionStorage.getItem("polish-seeded"))return;sessionStorage.setItem("polish-seeded","1");
    const d=JSON.parse(localStorage.getItem("ayra_journal_v1")!);d.accounts=[account];d.trades=trades;localStorage.setItem("ayra_journal_v1",JSON.stringify(d));
  },{account:financeAccount,trades:financeFixture(true).slice(0,2)});
  await page.goto("/journal?tab=dashboard");
  const frames:Record<string,unknown>={};
  for(const [state,win,loss] of [["filled",99.5,-32.07],["empty",null,null],["long",125000,-95000],["thousands",1250,-875],["no-win",null,-32.07],["no-loss",99.5,null]] as const){
    const rows=state==="filled" ? financeFixture() : state==="empty" ? [] : [win,loss].flatMap((value,index)=>value===null ? [] : [{...financeFixture(true)[index],pnlMoney:value,rMultiple:index===0 ? .72:-.68,result:value>0 ? "win" as const:"loss" as const}]);
    await page.evaluate(trades=>{const d=JSON.parse(localStorage.getItem("ayra_journal_v1")!);d.trades=trades;localStorage.setItem("ayra_journal_v1",JSON.stringify(d));},rows);await page.reload();
    for(const unit of ["money","R","percent"] as const){
      const toolbar=page.getByTestId("dashboard-toolbar");await toolbar.getByRole("radio",{name:unit==="money" ? "$":unit==="R" ? "R":"%",exact:true}).click();
      await expect(page.getByTestId("dashboard-2")).toHaveAttribute("aria-busy","false");await page.evaluate(async()=>{await document.fonts.ready;document.scrollingElement?.scrollTo(0,0);document.querySelector("main")?.scrollTo(0,0);});
      await expect(toolbar.getByRole("heading")).toHaveCount(0);await expect(toolbar.getByText(/^(Известно|Known):/)).toHaveCount(0);
      const numbers=rows.map(row=>unit==="money" ? row.pnlMoney : unit==="R" ? row.rMultiple : typeof row.pnlMoney==="number" ? row.pnlMoney/financeAccount.startBalance!*100 : undefined).filter((value):value is number=>typeof value==="number");
      const mean=(values:number[])=>values.length ? values.reduce((sum,value)=>sum+value,0)/values.length : null;
      const positive=mean(numbers.filter(value=>value>0)),negative=mean(numbers.filter(value=>value<0));
      const pair=page.getByTestId("dashboard-value-avgWinLoss").locator(":scope > span"),values=pair.locator(":scope > span");
      await expect(values.nth(0)).toHaveAttribute("title",formatFinance(positive,unit,"USD",lang));await expect(values.nth(1)).toHaveAttribute("title",formatFinance(negative,unit,"USD",lang));
      await expect.poll(async()=>pair.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
      const boxes=await values.evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect();return{x:r.x,y:r.y,right:r.right,bottom:r.bottom,height:r.height};}));
      expect(Math.abs(boxes[0].y-boxes[1].y)).toBeLessThan(1);expect(boxes[1].x-boxes[0].right).toBeGreaterThanOrEqual(7);
      for(const value of await values.all()) expect(await value.evaluate(el=>el.getClientRects().length)).toBe(1);
      const scale=await page.locator('[data-metric="avgWinLoss"]').locator('[class*="comparison"]').boundingBox();expect(scale!.y).toBeGreaterThanOrEqual(boxes[0].bottom+4);
      const cards=await page.locator("[data-metric]").evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};}));expect(Math.max(...cards.map(b=>b.height))-Math.min(...cards.map(b=>b.height))).toBeLessThan(1);
      const bar=await toolbar.boundingBox(),kpis=await page.locator("[data-metric]").first().locator("..").boundingBox();expect(Math.abs(kpis!.y-bar!.y-bar!.height-12)).toBeLessThan(2);
      const units=await toolbar.getByRole("radiogroup").boundingBox(),account=await toolbar.getByRole("button",{name:/^(Счёт|Account)/}).boundingBox();
      expect(Math.abs(units!.x-bar!.x)).toBeLessThan(2);
      if(width>=1280){expect(account!.x).toBeGreaterThan(units!.x+units!.width+8);expect(bar!.height).toBeLessThanOrEqual(48);}
      expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
      frames[state+unit]={cards,toolbar:bar,kpis};
      if(process.env.DASHBOARD_POLISH_SHOTS && ["filled","empty","long"].includes(state)) {fs.mkdirSync(process.env.DASHBOARD_POLISH_SHOTS,{recursive:true});await page.screenshot({path:`${process.env.DASHBOARD_POLISH_SHOTS}/${lang}-${width}-${unit}-${state}.png`});}
    }
  }
  const measurements=Object.values(frames) as {cards:{height:number}[];kpis:{y:number}}[];
  for(const frame of measurements){expect(Math.abs(frame.kpis.y-measurements[0].kpis.y)).toBeLessThan(2);expect(frame.cards.map(card=>card.height)).toEqual(measurements[0].cards.map(card=>card.height));}
  if(process.env.DASHBOARD_POLISH_SHOTS) fs.writeFileSync(`${process.env.DASHBOARD_POLISH_SHOTS}/${lang}-${width}-geometry.json`,JSON.stringify(frames,null,2));
});
