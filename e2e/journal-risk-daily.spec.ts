import { test,expect,type Page } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { riskLocalRow,captureRisk } from "./helpers/risk-builder";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";
import { emptyRiskBundle,type RiskBundle,type RiskRule } from "../lib/journal/risk/types";
import { assignRisk,saveRiskSystem } from "../lib/journal/risk/model";
import { saveRiskDay } from "../lib/journal/risk/daily";
test.use({timezoneId:"UTC",reducedMotion:"reduce"});
const root=(page:Page)=>page.getByTestId("risk-day-plan"),now="2026-11-30T10:00:00Z",uuid=()=>crypto.randomUUID();
async function seed(page:Page,lang="ru"){
 await page.clock.setFixedTime(new Date(now));await seedJournalV2(page,lang);await page.goto("/journal?tab=plan");
 const rule=(id:string,kind:RiskRule["kind"],value:number,unit:RiskRule["unit"]):RiskRule=>({id,kind,category:kind==="tradeRisk"||kind==="dailyRisk"?"capital":"limits",name:"",description:"",enabled:true,mode:"automatic",reaction:"review",value,unit});
 let bundle=saveRiskSystem(emptyRiskBundle(),null,"USD base","",[rule("risk","tradeRisk",1,"percent"),rule("day","dailyRisk",200,"money"),rule("count","dailyTrades",3,"count"),rule("rr","minRR",2,"ratio")],false,"2026-11-28T08:00:00Z",uuid);
 bundle=saveRiskSystem(bundle,null,"EUR base","",[rule("risk","tradeRisk",2,"percent")],false,"2026-11-28T08:00:00Z",uuid);
 for(const [index,id]of ["usd","eur"].entries())bundle=assignRisk(bundle,id,bundle.systems[index].versions[0].id,"2026-11-28T08:00:00Z","2026-11-28T08:00:00Z",uuid);
 bundle=saveRiskDay(bundle,{accountId:"usd",date:"2026-11-29",timezone:"UTC",currency:"USD",assignmentId:bundle.assignments[0].id,versionId:bundle.assignments[0].versionId!,overrides:{risk:{value:.4,unit:"percent"}}},"2026-11-29T08:00:00Z",uuid);
 await page.evaluate(async bundle=>{const db=await new Promise<IDBDatabase>((resolve,reject)=>{const request=indexedDB.open("ayra-journal-risk-v1",1);request.onupgradeneeded=()=>request.result.createObjectStore("spaces",{keyPath:"space"});request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});await new Promise<void>((resolve,reject)=>{const tx=db.transaction("spaces","readwrite");tx.objectStore("spaces").put({space:"guest",bundle,remoteRevision:0,pending:[],conflict:null,backups:[]});tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);});db.close();const profile=JSON.parse(localStorage.getItem("ayra_demo_v1")!);profile.profile.timezone="UTC";localStorage.setItem("ayra_demo_v1",JSON.stringify(profile));},bundle);
 await page.reload();await expect(root(page)).toContainText("USD base");return bundle;
}
const cap=(page:Page,id="risk")=>page.getByTestId(`risk-day-${id}`);
const dayBundle=async(page:Page)=>(await riskLocalRow(page)).bundle as RiskBundle;
test("one date, two accounts: stricter day caps, no weakening, reload and previous-day copy",async({page})=>{
 await seed(page);const d=ru.risk.daily;
 await cap(page).fill("0.5");await cap(page,"day").fill("100");await cap(page,"count").fill("2");await cap(page,"rr").fill("3");
 await root(page).getByRole("button",{name:d.save,exact:true}).click();await expect(page.getByTestId("risk-day-status")).toHaveText(ru.risk.saved);
 await page.getByTestId("risk-day-account").selectOption("eur");await expect(root(page)).toContainText("EUR base");await expect(cap(page)).toHaveValue("");await cap(page).fill("1.5");await root(page).getByRole("button",{name:d.save,exact:true}).click();await expect(page.getByTestId("risk-day-status")).toHaveText(ru.risk.saved);
 await page.reload();await expect(page.getByTestId("risk-day-account")).toHaveValue("eur");await expect(cap(page)).toHaveValue("1.5");
 await page.getByTestId("risk-day-account").selectOption("usd");await expect(cap(page)).toHaveValue("0.5");await expect(cap(page,"rr")).toHaveValue("3");
 await cap(page).fill("2");await expect(root(page).getByRole("button",{name:d.save,exact:true})).toBeDisabled();await expect(page.getByTestId("risk-day-status")).toContainText(d.weakening);await expect(page.getByTestId("risk-day-rule-tradeRisk").getByTestId("risk-effective")).toContainText("1");
 await page.reload();await expect(cap(page)).toHaveValue("0.5");const before=await dayBundle(page);expect(before.days?.filter(day=>day.date==="2026-11-30").map(day=>day.accountId).sort()).toEqual(["eur","usd"]);
 await root(page).getByRole("button",{name:d.copy,exact:true}).click();await page.getByRole("dialog").getByRole("button",{name:ru.risk.confirm,exact:true}).click();await expect(cap(page)).toHaveValue("0.4");await root(page).getByRole("button",{name:d.save,exact:true}).click();await expect(page.getByTestId("risk-day-status")).toHaveText(ru.risk.saved);
 const after=await dayBundle(page);expect(after.days?.filter(day=>day.accountId==="eur")).toEqual(before.days?.filter(day=>day.accountId==="eur"));expect(after.days?.at(-1)?.copiedFrom).toBe(before.days?.[0].id);expect(after.systems).toEqual(before.systems);
});
test("daily cap flows to Trade preview and immutable receipt with one violation and explicit source",async({page})=>{
 await seed(page);await cap(page).fill("0.5");await root(page).getByRole("button",{name:ru.risk.daily.save,exact:true}).click();await expect(page.getByTestId("risk-day-status")).toHaveText(ru.risk.saved);
 // Saved day becomes effective before this later entry, not for earlier entries.
 await page.clock.setFixedTime(new Date("2026-11-30T10:01:00Z"));await page.goto("/journal?tab=trades");await page.getByRole("button",{name:"Добавить сделку",exact:true}).first().click();await page.getByTestId("instrument-input").fill("EURUSD");
 await page.getByTestId("risk-trade-preview").locator("summary").click();await expect(page.getByTestId("risk-trade-preview").locator('[data-risk-state="violated"]')).toHaveCount(1);await expect(page.getByTestId("risk-trade-preview")).toContainText(ru.risk.daily.fromDay);
 await page.getByTestId("add-trade-drawer").getByRole("button",{name:"Сохранить сделку",exact:true}).click();await expect(page.getByTestId("add-trade-drawer")).toBeHidden();const document=await dayBundle(page),receipt=document.receipts[0];expect(receipt.checks.filter(check=>check.state==="violated")).toHaveLength(1);expect(receipt.checks[0]).toMatchObject({limit:.5,evidence:{systemLimit:1,limitSource:"day"}});expect(receipt.inputs.dayLimits).toMatchObject({accountId:"usd",date:"2026-11-30",versionId:document.systems[0].versions[0].id});
 await page.goto("/journal?tab=plan");await page.getByTestId("risk-review").locator("details").filter({hasText:"EURUSD · 2026-11-30"}).locator("summary").first().click();await expect(page.getByTestId("risk-review")).toContainText(ru.risk.daily.fromDay);
});
for(const lang of ["ru","en"] as const)for(const width of [360,390,1440])test(`daily plan scoping and keyboard ${lang} ${width}`,async({page})=>{
 await page.setViewportSize({width,height:1000});await seed(page,lang);const d=(lang==="ru"?ru:en).risk.daily;
 await cap(page).fill("0.5");await root(page).getByRole("button",{name:d.save,exact:true}).click();await expect(page.getByTestId("risk-day-status")).toHaveText((lang==="ru"?ru:en).risk.saved);
 await page.getByTestId("risk-day-account").focus();await page.keyboard.press("ArrowDown");await page.keyboard.press("Enter");await expect(root(page)).toContainText("EUR base");await expect(cap(page)).toHaveValue("");await page.getByTestId("risk-day-account").selectOption("usd");
 await page.keyboard.press("Escape");await cap(page).focus();await page.getByTestId("risk-day-rule-tradeRisk").scrollIntoViewIfNeeded();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await captureRisk(page,"account-day-limits",lang);
});
test("old daily risk is read-only and no current system is applied retroactively",async({page})=>{
 const before=await seed(page);await page.getByTestId("trading-plan").getByRole("button",{name:ru.journal.prevBtn,exact:true}).click();await expect(cap(page)).toHaveValue("0.4");await expect(cap(page)).toBeDisabled();await expect(root(page)).toContainText(ru.risk.daily.historical);expect((await dayBundle(page)).days).toEqual(before.days);
 await root(page).getByRole("button",{name:ru.risk.daily.configure,exact:true}).click();await expect(page.getByTestId("risk-builder")).toBeVisible();
});
