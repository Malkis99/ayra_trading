import { test,expect,type Page,type APIRequestContext } from "@playwright/test";
import { signIn } from "../e2e/helpers/auth";
import { completeOnboarding } from "../e2e/helpers/onboarding";
import { createRiskSystem,openRiskBuilder,riskRoot,riskLocalRow } from "../e2e/helpers/risk-builder";
import { ru } from "../lib/i18n/dictionaries/ru";
import type { RiskBundle } from "../lib/journal/risk/types";
const fake="http://127.0.0.1:54329";
async function prepare(page:Page,request:APIRequestContext,email:string){
 await signIn(page,email);await completeOnboarding(page,`Risk${Date.now()%100000}`,{after:"left"});
 const profile=await(await request.get(`${fake}/__test/profile?email=${encodeURIComponent(email)}`)).json();
 await request.get(`${fake}/__test/cloud-flag?email=${encodeURIComponent(email)}&on=1`);
 await request.post(`${fake}/__test/cloud-put?email=${encodeURIComponent(email)}&table=journal_accounts`,{data:{id:"risk-main",name:"Risk Main",currency:"USD",type:"personal",platform:"manual",createdAt:"2026-11-29T00:00:00Z",updatedAt:"2026-11-29T00:00:00Z",deletedAt:null}});
 return profile.id as string;
}
test.use({reducedMotion:"reduce"});
test("account daily overrides sync to another device and stay separate from base and legacy plan",async({browser,request})=>{
 const email=`RiskDay_${Date.now()}@example.com`,a=await browser.newContext(),A=await a.newPage(),uid=await prepare(A,request,email),space=`account:${uid}`,t=ru.risk;
 await openRiskBuilder(A);await createRiskSystem(A,"ru","Daily cloud system",false);
 const targets=riskRoot(A).getByRole("group",{name:t.account,exact:true});for(const box of await targets.getByRole("checkbox").all())await box.uncheck();await targets.getByRole("checkbox",{name:/Risk Main/}).check();await riskRoot(A).getByRole("button",{name:t.assign,exact:true}).click();
 await riskRoot(A).getByRole("button",{name:t.sync,exact:true}).click();await expect(riskRoot(A).getByRole("status").filter({hasText:t.synced})).toBeVisible();
 const document=(await riskLocalRow(A,space)).bundle as RiskBundle,accountId=document.assignments[0].accountId;
 await A.goto(`/journal?tab=plan&planAccount=${encodeURIComponent(accountId)}`);const dayA=A.getByTestId("risk-day-plan");await expect(dayA).toContainText("Daily cloud system");await A.getByTestId("risk-day-account").selectOption(accountId);
 const ruleId=document.systems[0].versions[0].rules[0].id;await A.getByTestId(`risk-day-${ruleId}`).fill("0.25");await dayA.getByRole("button",{name:t.daily.save,exact:true}).click();await expect(A.getByTestId("risk-day-status")).toHaveText(t.saved);
 await expect.poll(async()=>((await riskLocalRow(A,space)).pending as unknown[]).length).toBe(0);
 const b=await browser.newContext(),B=await b.newPage();await signIn(B,email);await B.waitForURL(url=>!url.pathname.startsWith("/login"));await B.goto(`/journal?tab=plan&planAccount=${encodeURIComponent(accountId)}`);await expect(B.getByTestId(`risk-day-${ruleId}`)).toHaveValue("0.25");await B.reload();await expect(B.getByTestId(`risk-day-${ruleId}`)).toHaveValue("0.25");
 const loaded=(await riskLocalRow(B,space)).bundle as RiskBundle;expect(loaded.days).toHaveLength(1);expect(loaded.days![0].accountId).toBe(accountId);expect(loaded.systems[0].versions[0].rules[0].value).toBe(.5);expect(loaded.days![0].versionId).toBe(loaded.systems[0].versions[0].id);
 await a.close();await b.close();
});
test("risk cloud: no legacy RPC; confirmed save, second device, offline queue, explicit conflict backup",async({browser,request})=>{
 const email=`Risk_${Date.now()}@example.com`,a=await browser.newContext(),A=await a.newPage(),uid=await prepare(A,request,email),space=`account:${uid}`,t=ru.risk;
 let requests=0;A.on("request",req=>{if(req.url().includes("/rpc/journal_risk_"))requests++;});
 await A.goto("/journal?tab=trades");await expect(A.getByRole("button",{name:"Добавить сделку",exact:true}).first()).toBeVisible();expect(requests).toBe(0);
 await openRiskBuilder(A);await createRiskSystem(A,"ru","Cloud system",false);await riskRoot(A).getByRole("button",{name:t.sync,exact:true}).click();await expect(riskRoot(A).getByRole("status").filter({hasText:t.synced})).toBeVisible();expect((await riskLocalRow(A,space)).pending).toEqual([]);
 const b=await browser.newContext(),B=await b.newPage();await signIn(B,email);await B.waitForURL(url=>!url.pathname.startsWith("/login"));await openRiskBuilder(B);await expect(riskRoot(B).getByRole("button",{name:/^Cloud system · 1/})).toBeVisible();
 // Both devices explicitly stop cloud transport; local saves are not labelled cloud-confirmed.
 await a.setOffline(true);await b.setOffline(true);
 for(const [tab,label]of [[A,"Offline A"],[B,"Offline B"]] as const){await riskRoot(tab).getByRole("button",{name:/^Cloud system · 1/}).click();await riskRoot(tab).getByTestId("risk-system-name").fill(label);await riskRoot(tab).getByRole("button",{name:t.save,exact:true}).click();await expect(riskRoot(tab).getByRole("status").filter({hasText:t.saved})).toBeVisible();expect((await riskLocalRow(tab,space)).pending).not.toEqual([]);}
 await a.setOffline(false);await riskRoot(A).getByRole("button",{name:t.sync,exact:true}).click();await expect(riskRoot(A).getByRole("status").filter({hasText:t.synced})).toBeVisible();
 await b.setOffline(false);await riskRoot(B).getByRole("button",{name:t.sync,exact:true}).click();await expect(riskRoot(B).getByRole("status").filter({hasText:t.conflict})).toBeVisible();
 const conflicted=await riskLocalRow(B,space);expect((conflicted.bundle as RiskBundle).systems[0].name).toBe("Offline B");expect(conflicted.conflict).not.toBeNull();
 await riskRoot(B).getByRole("button",{name:t.takeCloud,exact:true}).click();await B.getByRole("dialog").getByRole("button",{name:t.confirm,exact:true}).click();
 await expect(riskRoot(B).getByRole("button",{name:/^Offline A · 2/})).toBeVisible();expect(((await riskLocalRow(B,space)).backups as RiskBundle[])[0].systems[0].name).toBe("Offline B");
 await a.close();await b.close();
});
test("missing review SQL keeps local rules and never claims cloud success",async({page,request})=>{
 const email=`RiskMissing_${Date.now()}@example.com`,uid=await prepare(page,request,email);
 await page.route("**/rest/v1/rpc/journal_risk_*",route=>route.fulfill({status:404,contentType:"application/json",body:JSON.stringify({code:"PGRST202",message:"RPC not installed"})}));
 await openRiskBuilder(page);await createRiskSystem(page,"ru","Local retained",false);await riskRoot(page).getByRole("button",{name:ru.risk.sync,exact:true}).click();await expect(riskRoot(page).getByRole("status").filter({hasText:ru.risk.cloudUnavailable})).toBeVisible();
 expect((await riskLocalRow(page,`account:${uid}`)).pending).not.toEqual([]);await expect(riskRoot(page).getByText(ru.risk.synced,{exact:true})).toHaveCount(0);
});
