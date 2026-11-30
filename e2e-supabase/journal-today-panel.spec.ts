import { test, expect, type Page, type APIRequestContext } from "@playwright/test";
import { signIn } from "../e2e/helpers/auth";
import { completeOnboarding } from "../e2e/helpers/onboarding";
import { ru } from "../lib/i18n/dictionaries/ru";
const fake = "http://127.0.0.1:54329";
const date = new Date().toISOString().slice(0,10);
const keys = ["bias_defined", "key_levels_marked", "events_checked", "risk_limits_checked", "ready_to_follow_plan"] as const;
test.use({ timezoneId: "UTC", reducedMotion: "reduce" });
// Two full sign-ins and onboarding are part of these isolated integration scenarios.
test.setTimeout(120_000);
const today = (page: Page) => page.getByTestId("today-panel");
const check = (page: Page, index: number) => today(page).getByRole("checkbox", { name: ru.journal.tradingPlan.checklistItems[keys[index]], exact:true });
async function prepare(page: Page, request: APIRequestContext, email: string, cloud = true) {
  await signIn(page,email); await completeOnboarding(page, `Today${Date.now() % 100000}`, { after:"left" });
  const profile = await (await request.get(`${fake}/__test/profile?email=${encodeURIComponent(email)}`)).json();
  await request.get(`${fake}/__test/cloud-flag?email=${encodeURIComponent(email)}&on=${cloud ? 1 : 0}`);
  await page.evaluate(id => localStorage.setItem(`ayra:${id}:ayra_sync_state`,JSON.stringify({ initialSyncAt:new Date().toISOString() })),profile.id);
  return profile.id as string;
}
const rows = async (request: APIRequestContext, email: string) => (await (await request.get(`${fake}/__test/cloud-rows?email=${encodeURIComponent(email)}`)).json()) as {table:string;data:{checklist?:{done:boolean}[];futureMetadata?:unknown}}[];
async function installPlan(request: APIRequestContext, email: string) {
  await request.post(`${fake}/__test/cloud-put?email=${encodeURIComponent(email)}&table=journal_day_plans`,{data:{id:date,date,schemaVersion:6,bias:[],levels:[],events:[],limits:{maxDailyLoss:{type:"r",value:3}},checklist:keys.map(key=>({key,done:false})),futureMetadata:{keep:true},createdAt:`${date}T00:00:00Z`,updatedAt:`${date}T00:00:00Z`}});
}
async function createLocalPlan(page: Page, index: number) {
  await page.goto("/journal?tab=plan");
  await page.locator("#plan-checklist").getByRole("checkbox",{name:ru.journal.tradingPlan.checklistItems[keys[index]],exact:true}).check();
  await expect(page.getByTestId("plan-save-status")).toHaveText(ru.journal.planWorkspace.saved);
  await page.goto("/journal"); await expect(check(page,index)).toBeChecked();
}

test("Today uses existing day-plan cloud row across devices and offline; unknown fields survive", async ({browser,request}) => {
  const email=`TodaySync_${Date.now()}@example.com`, a=await browser.newContext(), A=await a.newPage();
  await prepare(A,request,email); await installPlan(request,email);
  await A.goto("/journal"); await expect(today(A).getByRole("checkbox")).toHaveCount(5);
  await check(A,0).check();
  await expect.poll(async()=> (await rows(request,email)).find(row=>row.table==="journal_day_plans")?.data.checklist?.[0].done).toBe(true);
  const b=await browser.newContext(), B=await b.newPage(); await signIn(B,email); await B.waitForURL(url=>!url.pathname.startsWith("/login"));
  await B.goto("/journal"); await expect(check(B,0)).toBeChecked(); await check(B,1).check();
  await expect.poll(async()=> (await rows(request,email)).find(row=>row.table==="journal_day_plans")?.data.checklist?.[1].done).toBe(true);
  await A.reload(); await expect(check(A,1)).toBeChecked();
  await a.setOffline(true); await check(A,2).check(); await expect(check(A,2)).toBeChecked();
  expect((await rows(request,email)).find(row=>row.table==="journal_day_plans")?.data.checklist?.[2].done).toBe(false);
  await a.setOffline(false); await A.reload();
  await expect.poll(async()=> (await rows(request,email)).find(row=>row.table==="journal_day_plans")?.data.checklist?.[2].done).toBe(true);
  await B.reload(); await expect(check(B,2)).toBeChecked();
  expect((await rows(request,email)).find(row=>row.table==="journal_day_plans")?.data.futureMetadata).toEqual({keep:true});
  await a.close(); await b.close();
});

test("Today A → B → Guest → A isolates saved checks, including cloud-disabled B", async ({page,request})=>{
  const emailA=`TodayA_${Date.now()}@example.com`,emailB=`TodayB_${Date.now()}@example.com`;
  await prepare(page,request,emailA); await installPlan(request,emailA); await page.goto("/journal"); await check(page,0).check();
  await expect.poll(async()=> (await rows(request,emailA)).find(row=>row.table==="journal_day_plans")?.data.checklist?.[0].done).toBe(true);
  const logout=async()=>{await page.goto("/settings/account");await page.getByRole("button",{name:"Выйти",exact:true}).click();await page.waitForURL(/\/login/);};
  await logout(); await prepare(page,request,emailB,false); await page.goto("/journal"); await expect(today(page).getByRole("checkbox")).toHaveCount(0);
  await createLocalPlan(page,1); await expect(check(page,0)).not.toBeChecked(); await page.reload(); await expect(check(page,1)).toBeChecked();
  expect((await rows(request,emailB)).filter(row=>row.table==="journal_day_plans")).toEqual([]);
  await logout(); await page.getByRole("button",{name:"Продолжить без входа"}).click(); await page.waitForURL(url=>!url.pathname.startsWith("/login"));
  if(new URL(page.url()).pathname.startsWith("/awakening")) await completeOnboarding(page,`Guest${Date.now()%100000}`);
  await page.goto("/journal"); await expect(today(page).getByRole("checkbox")).toHaveCount(0); await createLocalPlan(page,2); await expect(check(page,0)).not.toBeChecked();
  await signIn(page,emailA); await page.waitForURL(url=>url.pathname==="/"||url.pathname.startsWith("/profile-select"));
  if(new URL(page.url()).pathname.startsWith("/profile-select")) await page.getByRole("button",{name:"Не переносить",exact:true}).click();
  await page.goto("/journal"); await expect(check(page,0)).toBeChecked(); await expect(check(page,1)).not.toBeChecked(); await expect(check(page,2)).not.toBeChecked();
  const saved=(await rows(request,emailA)).find(row=>row.table==="journal_day_plans")!.data.checklist!;
  expect(saved.map(item=>item.done)).toEqual([true,false,false,false,false]);
});
