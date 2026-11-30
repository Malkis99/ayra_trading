import { test, expect } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import fs from "node:fs";

test.use({ timezoneId:"UTC", reducedMotion:"reduce" });
const cases = [
  ...["ru","en"].flatMap(lang=>[360,390,768,1024,1280,1440,1600].map(width=>({lang,width,unit:"R"}))),
  ...["ru","en"].flatMap(lang=>[390,1440].flatMap(width=>["money","percent"].map(unit=>({lang,width,unit}))))
];
for (const {lang,width,unit} of cases) test(`same dashboard frame empty/filled ${lang} ${width} ${unit}`,async({page})=>{
  await page.clock.setFixedTime(new Date("2026-11-29T12:00:00Z")); await seedJournalV2(page,lang); await page.setViewportSize({width,height:1000});
  const shotKey = `${lang}-${width}${unit === "R" ? "" : "-"+unit}`;
  if(unit !== "R") await page.addInitScript(unit=>{
    if(sessionStorage.getItem("unit-frame-fixture")) return; sessionStorage.setItem("unit-frame-fixture","1");
    const data=JSON.parse(localStorage.getItem("ayra_journal_v1")!); data.preferences={...data.preferences,defaultUnit:unit};
    if(unit === "percent") {data.accounts=data.accounts.slice(0,1);data.trades=data.trades.filter((trade:{accountId:string})=>trade.accountId===data.accounts[0].id);}
    localStorage.setItem("ayra_journal_v1",JSON.stringify(data));
  },unit);
  const capture = async(state:string)=>{
    await page.evaluate(()=>{ document.scrollingElement?.scrollTo(0,0); document.querySelector("main")?.scrollTo(0,0); });
    await expect(page.getByTestId("dashboard-2")).toHaveAttribute("aria-busy","false");
    await page.evaluate(async()=>{await document.fonts.ready;await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));});
    await expect(page.getByTestId("dashboard-toolbar").getByRole("radio",{name:unit === "money" ? "$" : unit === "percent" ? "%" : "R",exact:true})).toHaveAttribute("aria-checked","true");
    const boxes=await page.evaluate(()=>{
      const elements = [...document.querySelectorAll<HTMLElement>("[data-metric], [data-testid='dashboard-work-row'], [data-testid='dashboard-recent'], [data-testid='dashboard-discipline'], [data-testid='dashboard-curve'], [data-testid='dashboard-calendar'], [data-testid='today-panel']")];
      return Object.fromEntries(elements.map(el=>{const r=el.getBoundingClientRect();return[el.dataset.metric || el.dataset.testid!,{x:r.x,y:r.y,width:r.width,height:r.height}];}));
    });
    if(process.env.DASHBOARD_SHOTS){fs.mkdirSync(process.env.DASHBOARD_SHOTS,{recursive:true});await page.screenshot({path:`${process.env.DASHBOARD_SHOTS}/${shotKey}-${state}.png`});}
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    return boxes;
  };
  await page.goto("/journal?tab=dashboard"); await expect(page.locator('[data-metric="process"]').getByRole("meter")).toHaveAttribute("aria-valuenow","65");
  await expect(page.getByTestId("dashboard-toolbar").getByRole("button",{name:/^(Status|Статус)/})).toHaveCount(0);
  const filled=await capture("filled");
  await page.evaluate(()=>{const data=JSON.parse(localStorage.getItem("ayra_journal_v1")!); data.trades=[]; localStorage.setItem("ayra_journal_v1",JSON.stringify(data));});
  await page.reload(); await expect(page.locator('[data-metric="winrate"]').getByRole("meter")).toHaveCount(0);
  const empty=await capture("empty");
  if(process.env.DASHBOARD_SHOTS) fs.writeFileSync(`${process.env.DASHBOARD_SHOTS}/${shotKey}-geometry.json`,JSON.stringify({filled,empty},null,2));
  for(const key of ["result","winrate","profitFactor","avgWinLoss","process","dashboard-work-row","dashboard-calendar"]){
    for(const coordinate of ["x","y","width","height"] as const) expect(Math.abs(empty[key][coordinate]-filled[key][coordinate]),`${key}.${coordinate} stays stable`).toBeLessThan(2);
  }
  if(width>=1280){
    for(const key of ["dashboard-recent","dashboard-discipline","dashboard-curve"]){
      expect(Math.abs(empty[key].height-filled[key].height)).toBeLessThan(2);
      expect(Math.abs(empty[key].height-empty["dashboard-work-row"].height)).toBeLessThan(2);
    }
  }
  await expect(page.getByTestId("dashboard-value-result")).toHaveText("—");
  await expect(page.locator('[data-metric="process"]').getByRole("meter")).toHaveCount(0);
  await expect(page.locator('[data-metric="profitFactor"]').getByRole("meter")).toHaveCount(0);
  await expect(page.getByTestId("dashboard-plot").locator("[data-testid=dashboard-finance-path]")).toHaveCount(0);
  await expect(page.getByTestId("dashboard-toolbar").getByRole("textbox")).toBeVisible();
});
