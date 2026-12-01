import { test,expect,type Page,type APIRequestContext } from "@playwright/test";
import { signIn } from "../e2e/helpers/auth";
import { completeOnboarding } from "../e2e/helpers/onboarding";
import { auditProp as A,auditSecond as B,auditTrades,AUDIT_NOW } from "../lib/journal/__fixtures__/dashboard-audit";
const fake="http://127.0.0.1:54329";
test.use({timezoneId:"UTC",reducedMotion:"reduce"});
// This covers two real fake-auth sign-ins/onboarding flows, not a longer request timeout.
test.setTimeout(120_000);
async function prepare(p:Page,r:APIRequestContext,email:string,cloud=true){await signIn(p,email);await completeOnboarding(p,`Finance${Date.now()%100000}`,{after:"left"});const {id}=await (await r.get(`${fake}/__test/profile?email=${encodeURIComponent(email)}`)).json();await r.get(`${fake}/__test/cloud-flag?email=${encodeURIComponent(email)}&on=${cloud?1:0}`);await p.evaluate(id=>localStorage.setItem(`ayra:${id}:ayra_sync_state`,JSON.stringify({initialSyncAt:new Date().toISOString()})),id);return id as string;}
async function install(r:APIRequestContext,email:string){for(const [table,data] of [["journal_accounts",{...A,startBalance:undefined,futureMetadata:{keep:true}}],...auditTrades().map(t=>["journal_trades",t])] as const){const res=await r.post(`${fake}/__test/cloud-put?email=${encodeURIComponent(email)}&table=${table}`,{data});expect(res.ok()).toBe(true);}}
const result=(p:Page)=>p.getByTestId("dashboard-value-result");
const units=(p:Page)=>p.getByTestId("dashboard-toolbar");
async function check(p:Page){await p.goto("/journal?tab=dashboard");await units(p).getByRole("radio",{name:"%",exact:true}).click();await expect(result(p)).toHaveText("+2.00%");await expect(p.getByTestId("dashboard-value-profitFactor")).toHaveText("4.33");await expect(p.getByTestId("dashboard-value-process")).toHaveText("60/100");}
test("saved prop base and money survive fake cloud, second device and reload without requiring complete R",async({browser,request})=>{
 const email=`FinanceSync${Date.now()}@example.com`,a=await browser.newContext(),p=await a.newPage();await prepare(p,request,email);await p.clock.setFixedTime(new Date(AUDIT_NOW));await install(request,email);await check(p);
 const b=await browser.newContext(),q=await b.newPage();await signIn(q,email);await q.waitForURL(u=>!u.pathname.startsWith("/login"));await q.clock.setFixedTime(new Date(AUDIT_NOW));await check(q);await p.reload();await expect(result(p)).toHaveText("+2.00%");
 const rows=await (await request.get(`${fake}/__test/cloud-rows?email=${encodeURIComponent(email)}`)).json();const account=rows.find((row:{table:string})=>row.table==="journal_accounts").data;expect(account.propRules.initialBalance).toBe(50000);expect(account.startBalance).toBeUndefined();expect(account.futureMetadata).toEqual({keep:true});expect(rows.filter((row:{table:string})=>row.table==="journal_trades")).toHaveLength(6);
 await a.close();await b.close();
});
test("A → cloud-disabled B → Guest → A isolates balances, trades and last selected units",async({page,request})=>{
 const emailA=`FinanceA${Date.now()}@example.com`,emailB=`FinanceB${Date.now()}@example.com`;await prepare(page,request,emailA);await page.clock.setFixedTime(new Date(AUDIT_NOW));await install(request,emailA);await check(page);
 const logout=async()=>{await page.goto("/settings/account");await page.getByRole("button",{name:"Выйти",exact:true}).click();await page.waitForURL(/\/login/);};
 await logout();const b=await prepare(page,request,emailB,false);
 await page.evaluate(({id,account,trade})=>{localStorage.setItem(`ayra:${id}:ayra_journal_v1`,JSON.stringify({schemaVersion:6,accounts:[account],trades:[trade],strategies:[],plans:[],noTrades:[],notes:[]}));localStorage.setItem(`ayra:${id}:ayra_journal_unit`,"money");},{id:b,account:B,trade:{...auditTrades()[1],accountId:B.id,pnlMoney:-500}});
 await page.goto("/journal?tab=dashboard");await expect(result(page)).toContainText("500,00");await expect(units(page).getByRole("radio",{name:"$",exact:true})).toHaveAttribute("aria-checked","true");await units(page).getByRole("radio",{name:"%",exact:true}).click();await expect(result(page)).toHaveText("-2.00%");
 const cloudB=await (await request.get(`${fake}/__test/cloud-rows?email=${encodeURIComponent(emailB)}`)).json();expect(cloudB.filter((row:{table:string})=>row.table==="journal_accounts"||row.table==="journal_trades")).toEqual([]);
 await logout();await page.getByRole("button",{name:"Продолжить без входа"}).click();await page.waitForURL(u=>!u.pathname.startsWith("/login"));if(new URL(page.url()).pathname.startsWith("/awakening"))await completeOnboarding(page,`Guest${Date.now()%100000}`);await page.goto("/journal?tab=dashboard");await expect(result(page)).toHaveText("—");await expect(page.getByTestId("dashboard-recent")).not.toContainText("XAUUSD");
 await signIn(page,emailA);await page.waitForURL(u=>u.pathname==="/"||u.pathname.startsWith("/profile-select"));if(new URL(page.url()).pathname.startsWith("/profile-select"))await page.getByRole("button",{name:"Не переносить",exact:true}).click();await page.goto("/journal?tab=dashboard");await expect(result(page)).toHaveText("+2.00%");await expect(units(page).getByRole("radio",{name:"%",exact:true})).toHaveAttribute("aria-checked","true");
});
