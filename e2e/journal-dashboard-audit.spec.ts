import { test, expect, type Page } from "@playwright/test";
import fs from "node:fs";
import { seedJournalV2 } from "./helpers/journal-v2";
import { auditProp as A,auditSecond as B,auditEuro as C,auditTrades,auditOtherTrades,auditPhaseAccount,AUDIT_NOW } from "../lib/journal/__fixtures__/dashboard-audit";
import type { Account } from "../lib/journal/types";
test.use({timezoneId:"UTC",reducedMotion:"reduce"});
const value=(p:Page,id:string)=>p.getByTestId(`dashboard-value-${id}`);
const toolbar=(p:Page)=>p.getByTestId("dashboard-toolbar");
async function seed(p:Page,lang="en",accounts:Account[]=[A]){
  await p.clock.setFixedTime(new Date(AUDIT_NOW));await seedJournalV2(p,lang);
  await p.addInitScript(({accounts,trades})=>{if(sessionStorage.getItem("audit-seed"))return;sessionStorage.setItem("audit-seed","1");const d=JSON.parse(localStorage.getItem("ayra_journal_v1")!);d.accounts=accounts;d.trades=trades;d.preferences={};localStorage.setItem("ayra_journal_v1",JSON.stringify(d));localStorage.setItem("ayra_journal_unit","money");const g=JSON.parse(localStorage.getItem("ayra_demo_v1")!);g.profile.timezone="UTC";localStorage.setItem("ayra_demo_v1",JSON.stringify(g));},{accounts,trades:[...auditTrades(),...auditOtherTrades()].filter(t=>accounts.some(a=>a.id===t.accountId))});
}
async function unit(p:Page,u:string){await toolbar(p).getByRole("radio",{name:u,exact:true}).click();}
async function filter(p:Page,name:RegExp,option:string){await toolbar(p).getByRole("button",{name}).first().click();await p.getByRole("option",{name:option,exact:true}).click();}
async function invariant(p:Page,wr:string,pf:string,score:string){await expect(value(p,"winrate")).toHaveText(wr);await expect(value(p,"profitFactor")).toHaveText(pf);await expect(value(p,"process")).toHaveText(score);}
for(const lang of ["ru","en"]) for(const width of [390,1440])test(`50K numeric reconciliation and three units ${lang} ${width}`,async({page})=>{
 await seed(page,lang);await page.setViewportSize({width,height:1000});await page.goto("/journal?tab=dashboard");
 const before=await page.evaluate(()=>JSON.parse(localStorage.getItem("ayra_journal_v1")!).trades);
 for(const u of ["$","R","%"]){
  await unit(page,u);await invariant(page,"50.0%","4.33","60/100");
  await expect(value(page,"result")).toHaveText(u==="$" ? (lang==="ru" ? /1\s?000,00/:"+$1,000.00") : u==="R" ? "+2.00 R":"+2.00%");
  await expect(page.getByTestId("dashboard-month-result")).toHaveText(u==="$" ? (lang==="ru" ? /500,00/:"+$500.00") : u==="R" ? "-0.50 R*":"+1.00%");
  await expect(page.getByTestId("dashboard-plot").getByRole("img")).toHaveAttribute("aria-label",u==="$" ? /1.?000[,.]00/:u==="R" ? /\+2.00 R/:/\+2.00%/);
  await expect(page.getByTestId("dashboard-distribution")).toContainText("3 · 50.0%");await expect(page.getByTestId("dashboard-distribution")).toContainText("2 · 33.3%");await expect(page.getByTestId("dashboard-distribution")).toContainText("1 · 16.7%");
  await expect(page.getByTestId("dashboard-discipline")).toContainText("4 / 6");await expect(page.getByTestId("dashboard-discipline")).toContainText("2 / 3");
  const day=page.getByTestId("dashboard-calendar").getByRole("button",{name:/^2026-11-02:/});await expect(day).toContainText(u==="$" ? /100[,.]00/:u==="R" ? "+0.50R":"+0.20%");
  await expect(page.getByTestId("dashboard-calendar").getByRole("button",{name:/^2026-11-03:/})).not.toContainText(/0[,.]00/);
  const rows=page.getByTestId("dashboard-recent").getByRole("button").filter({has:page.locator("strong")});await expect(rows.first()).toContainText("XAUUSD");await expect(rows.first()).toContainText(u==="$" ? /100[,.]00/:u==="R" ? "—":"-0.20%");
  await expect(value(page,"avgWinLoss")).toContainText(u==="$" ? /433[,.]33/:u==="R" ? "+1.50 R":"+0.87%");
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  if(process.env.DASHBOARD_SHOTS){fs.mkdirSync(process.env.DASHBOARD_SHOTS,{recursive:true});await page.evaluate(async()=>{await document.fonts.ready;document.scrollingElement?.scrollTo(0,0);document.querySelector("main")?.scrollTo(0,0);});await page.screenshot({path:`${process.env.DASHBOARD_SHOTS}/${lang}-${width}-${u==="$"?"money":u==="%"?"percent":"R"}.png`});}
 }
 await page.reload();await expect(value(page,"result")).toHaveText("+2.00%");
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem("ayra_journal_v1")!).trades)).toEqual(before);
});
test("every global filter shares its sample and base; currencies remain separate in recent rows",async({page})=>{
 await seed(page,"en",[A,B,C]);await page.goto("/journal?tab=dashboard");await expect(value(page,"result")).toHaveText("—");await invariant(page,"50.0%","—","63/100");await expect(page.getByTestId("dashboard-recent")).toContainText("€200.00");
 await filter(page,/^Account/,A.name!);await unit(page,"%");await expect(value(page,"result")).toHaveText("+2.00%");await invariant(page,"50.0%","4.33","60/100");
 await filter(page,/^Period/,"All Time");await expect(value(page,"result")).toHaveText("+2.00%");
 await toolbar(page).getByRole("textbox").fill("EUR");await expect(value(page,"result")).toHaveText("+0.80%");await invariant(page,"50.0%","3.00","47/100");await expect(page.getByTestId("dashboard-month-result")).toHaveText("-0.20%");await expect(page.getByTestId("dashboard-recent")).not.toContainText("XAUUSD");
 await toolbar(page).getByRole("textbox").fill("");await filter(page,/^Period/,"7 Days");await expect(value(page,"result")).toHaveText("-0.20%");await invariant(page,"0.0%","0.00","—");await expect(page.getByTestId("dashboard-month-result")).toHaveText("-0.20%");
 await filter(page,/^Account/,B.name!);await expect(value(page,"result")).toHaveText("-2.00%");await invariant(page,"0.0%","0.00","50/100");
 await toolbar(page).getByRole("textbox").fill("NOTHERE");await expect(value(page,"result")).toHaveText("—");await invariant(page,"—","—","—");await expect(page.getByTestId("dashboard-finance-path")).toHaveCount(0);
});
test("archived phase base is reused; incompatible phases are not summed as a return",async({page})=>{
 await seed(page,"en",[auditPhaseAccount()]);await page.goto("/journal?tab=dashboard");await unit(page,"%");await expect(value(page,"result")).toHaveText("—");await expect(page.getByTestId("dashboard-finance-context")).toContainText("Several prop phases");
 await toolbar(page).getByRole("textbox").fill("EUR");await expect(value(page,"result")).toHaveText("+0.80%");await expect(page.getByTestId("dashboard-month-result")).toHaveText("-0.20%");
 await toolbar(page).getByRole("textbox").fill("XAU");await expect(value(page,"result")).toHaveText("+0.60%");await expect(page.getByTestId("dashboard-month-result")).toHaveText("+0.60%");
});
test("missing base links to existing account field; locale parsing preserves zero and all metadata",async({page})=>{
 const a={...A,type:"personal" as const,startBalance:undefined,propRules:null,futureMetadata:{keep:true}};await seed(page,"en",[a]);await page.goto("/journal?tab=dashboard");await unit(page,"%");await expect(value(page,"result")).toHaveText("—");await page.locator('[data-metric="result"]').getByRole("button").click();await page.getByRole("dialog").getByRole("link").click();
 await expect(page.locator("#account-start-balance")).toBeFocused();await page.locator("#account-start-balance").fill("50 000,50");await page.getByRole("dialog").getByRole("button",{name:"Save",exact:true}).click();
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("ayra_journal_v1")!).accounts[0]);expect(saved.startBalance).toBe(50000.5);expect(saved.futureMetadata).toEqual({keep:true});
 await page.goto(`/journal?tab=accounts&editAccount=${A.id}&accountField=startBalance`);await page.locator("#account-start-balance").fill("0");await page.getByRole("dialog").getByRole("button",{name:"Save",exact:true}).click();await page.goto("/journal?tab=dashboard");await expect(value(page,"result")).toHaveText("—");await expect(page.getByTestId("dashboard-finance-context")).toContainText("Invalid starting capital");
});
test("account edit preserves prop phase archive and raw prop fallback requires no duplicate balance",async({page})=>{
 const a={...auditPhaseAccount(),futureMetadata:{keep:true}};await seed(page,"en",[a]);await page.goto(`/journal?tab=accounts&editAccount=${A.id}&accountField=startBalance`);await expect(page.locator("#account-start-balance")).toBeFocused();await page.getByRole("dialog").getByRole("button",{name:"Save",exact:true}).click();
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem("ayra_journal_v1")!).accounts[0]);expect(saved.propRules).toEqual(a.propRules);expect(saved.futureMetadata).toEqual({keep:true});
 await page.evaluate(account=>{const d=JSON.parse(localStorage.getItem("ayra_journal_v1")!);d.accounts=[account];localStorage.setItem("ayra_journal_v1",JSON.stringify(d));},{...A,startBalance:undefined});await page.goto("/journal?tab=dashboard");await unit(page,"%");await expect(value(page,"result")).toHaveText("+2.00%");
});
test("filter matrix reconciles calendar, curve, averages and distribution in every unit",async({page})=>{
 await seed(page,"en",[A,B]);await page.goto("/journal?tab=dashboard");await filter(page,/^Account/,A.name!);
 for(const [search,expectedMoney,expectedR,expectedPercent,monthMoney,monthR,monthPercent,pf,score,win,loss,avgMoney,avgR,avgPercent] of [
  ["EUR","+$400.00","+2.00 R","+0.80%","-$100.00","-0.50 R","-0.20%","3.00","47/100",2,1,"+$300.00","+1.50 R","+0.60%"],
  ["XAU","+$600.00","—","+1.20%","+$600.00","—","+1.20%","7.00","100/100",1,1,"+$700.00","—","+1.40%"],
 ] as const){
  await toolbar(page).getByRole("textbox").fill(search);
  for(const [u,expected,month,average] of [["$",expectedMoney,monthMoney,avgMoney],["R",expectedR,monthR,avgR],["%",expectedPercent,monthPercent,avgPercent]] as const){
   await unit(page,u);await expect(value(page,"result")).toHaveText(expected);await invariant(page,"50.0%",pf,score);await expect(page.getByTestId("dashboard-month-result")).toHaveText(month);await expect(value(page,"avgWinLoss")).toContainText(average);
   const count=search==="EUR"?4:2;await expect(page.getByTestId("dashboard-distribution")).toContainText(`${win} · 50.0%`);await expect(page.getByTestId("dashboard-distribution")).toContainText(`${loss} · ${(loss/count*100).toFixed(1)}%`);
   if(expected==="—")await expect(page.getByTestId("dashboard-finance-path")).toHaveCount(0);else expect(await page.getByTestId("dashboard-plot").getByRole("img").getAttribute("aria-label")).toContain(expected);
  }
 }
 await toolbar(page).getByRole("textbox").fill("");await unit(page,"%");await filter(page,/^Account/,B.name!);await expect(value(page,"result")).toHaveText("-2.00%");
 await toolbar(page).locator('button[data-value="audit-second"]').locator("..").getByRole("button").last().click();await expect(value(page,"result")).toHaveText("—");await expect(page.getByTestId("dashboard-finance-context")).toContainText("Select one account");await unit(page,"$");await expect(value(page,"result")).toHaveText("+$500.00");await unit(page,"R");await expect(value(page,"result")).toHaveText("+1.00 R");
});
test("non-ISO account currency retains its unit without FX or a format crash",async({page})=>{
 const errors:string[]=[];page.on("pageerror",e=>errors.push(e.message));await seed(page,"en",[{...A,type:"personal",currency:"USDT",propRules:null}]);await page.goto("/journal?tab=dashboard");await expect(value(page,"result")).toHaveText("+1,000.00 USDT");await expect(value(page,"avgWinLoss")).toContainText("USDT");await unit(page,"%");await expect(value(page,"result")).toHaveText("+2.00%");expect(errors).toEqual([]);
});
