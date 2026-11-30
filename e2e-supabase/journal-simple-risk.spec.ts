import { test, expect, type Page, type APIRequestContext } from "@playwright/test";
import { signIn } from "../e2e/helpers/auth";
import { completeOnboarding } from "../e2e/helpers/onboarding";
import { seedRiskArchive, readRiskArchive } from "../e2e/helpers/risk-archive";
import { ru } from "../lib/i18n/dictionaries/ru";

const fake = "http://127.0.0.1:54329";
// Full sign-in/onboarding on two isolated devices, not an increased action timeout.
test.setTimeout(120_000);
test.use({ timezoneId: "UTC" });
const date = new Date().toISOString().slice(0, 10);
const cap = (page: Page) => page.getByRole("spinbutton", { name: ru.journal.tradingPlan.maxRiskPerTrade, exact: true });
async function prepare(page: Page, request: APIRequestContext, email: string) {
  await signIn(page, email); await completeOnboarding(page, `Daily${Date.now() % 100000}`, { after: "left" });
  const profile = await (await request.get(`${fake}/__test/profile?email=${encodeURIComponent(email)}`)).json();
  await request.get(`${fake}/__test/cloud-flag?email=${encodeURIComponent(email)}&on=1`);
  await page.evaluate(id => localStorage.setItem(`ayra:${id}:ayra_sync_state`, JSON.stringify({ initialSyncAt: new Date().toISOString() })), profile.id);
  return profile.id as string;
}
const rows = async (request: APIRequestContext, email: string) =>
  (await (await request.get(`${fake}/__test/cloud-rows?email=${encodeURIComponent(email)}`)).json()) as { table: string; data: { limits?: { maxRiskPerTrade?: { value: number } }; checklist?: { done: boolean }[] } }[];

test("legacy day risk syncs through Journal, survives offline/reload and never touches retired Builder", async ({ browser, request }) => {
  const email = `DailyRisk_${Date.now()}@example.com`, a = await browser.newContext(), A = await a.newPage();
  const uid = await prepare(A, request, email);
  const oldPlan = { id: date, schemaVersion: 6, date, bias: [], levels: [], events: [], limits: { maxRiskPerTrade: { type: "percent", value: .5 }, maxDailyLoss: { type: "r", value: 2 }, maxTrades: 3 }, checklist: [{ key: "events_checked", done: false }], createdAt: `${date}T00:00:00Z`, updatedAt: `${date}T00:00:00Z`, futureMetadata: { keep: true } };
  await request.post(`${fake}/__test/cloud-put?email=${encodeURIComponent(email)}&table=journal_day_plans`, { data: oldPlan });
  let riskRequests = 0;
  A.on("request", request => { if (request.url().includes("/rpc/journal_risk_")) riskRequests++; });
  await A.goto(`/journal?tab=plan&date=${date}`);
  const archived = await seedRiskArchive(A, `account:${uid}`);
  await expect(cap(A)).toHaveValue("0.5");
  await cap(A).fill("0.75");
  await A.locator("#plan-checklist").getByRole("checkbox", { name: ru.journal.tradingPlan.checklistItems.events_checked }).check();
  await expect.poll(async () => (await rows(request, email)).find(row => row.table === "journal_day_plans")?.data.limits?.maxRiskPerTrade?.value).toBe(.75);
  await expect.poll(async () => (await rows(request, email)).find(row => row.table === "journal_day_plans")?.data.checklist?.[0].done).toBe(true);
  const b = await browser.newContext(), B = await b.newPage();
  await signIn(B, email); await B.waitForURL(url => !url.pathname.startsWith("/login"));
  await B.goto(`/journal?tab=plan&date=${date}`); await expect(cap(B)).toHaveValue("0.75");
  await B.reload(); await expect(cap(B)).toHaveValue("0.75");
  await expect(B.locator("#plan-checklist").getByRole("checkbox", { name: ru.journal.tradingPlan.checklistItems.events_checked })).toBeChecked();
  await a.setOffline(true); await cap(A).fill("1.25");
  await expect(A.getByTestId("plan-save-status")).toHaveText(ru.journal.planWorkspace.saved);
  expect((await rows(request, email)).find(row => row.table === "journal_day_plans")?.data.limits?.maxRiskPerTrade?.value).toBe(.75);
  await a.setOffline(false); await A.reload();
  await expect.poll(async () => (await rows(request, email)).find(row => row.table === "journal_day_plans")?.data.limits?.maxRiskPerTrade?.value).toBe(1.25);
  await B.reload(); await expect(cap(B)).toHaveValue("1.25");
  expect(await readRiskArchive(A, `account:${uid}`)).toEqual(archived); expect(riskRequests).toBe(0);
  const stored = await A.evaluate(id => JSON.parse(localStorage.getItem(`ayra:${id}:ayra_journal_v1`)!).plans, uid);
  expect(stored.find((plan: { date: string }) => plan.date === date).futureMetadata).toEqual({ keep: true });
  await a.close(); await b.close();
});

test("A → B → Guest → A keeps day limits isolated and cloud-disabled plans local", async ({ page, request }) => {
  const emailA = `RiskA_${Date.now()}@example.com`, emailB = `RiskB_${Date.now()}@example.com`;
  await prepare(page, request, emailA);
  await page.goto("/journal?tab=plan"); await cap(page).fill("0.5");
  await expect.poll(async () => (await rows(request, emailA)).find(row => row.table === "journal_day_plans")?.data.limits?.maxRiskPerTrade?.value).toBe(.5);
  const logout = async () => {
    await page.goto("/settings/account"); await page.getByRole("button", { name: "Выйти", exact: true }).click(); await page.waitForURL(/\/login/);
  };
  await logout(); await prepare(page, request, emailB);
  await request.get(`${fake}/__test/cloud-flag?email=${encodeURIComponent(emailB)}&on=0`);
  await page.goto("/journal?tab=plan"); await expect(cap(page)).toHaveValue("");
  await cap(page).fill("2"); await expect(page.getByTestId("plan-save-status")).toHaveText(ru.journal.planWorkspace.saved);
  await page.reload(); await expect(cap(page)).toHaveValue("2");
  expect((await rows(request, emailB)).filter(row => row.table === "journal_day_plans")).toEqual([]);
  await logout(); await page.getByRole("button", { name: "Продолжить без входа" }).click();
  await page.waitForURL(url => !url.pathname.startsWith("/login"));
  if (new URL(page.url()).pathname.startsWith("/awakening")) await completeOnboarding(page, `Guest${Date.now() % 100000}`);
  await page.goto("/journal?tab=plan"); await expect(cap(page)).toHaveValue("");
  await cap(page).fill("3"); await expect(page.getByTestId("plan-save-status")).toHaveText(ru.journal.planWorkspace.saved);
  await signIn(page, emailA);
  await page.waitForURL(url => url.pathname === "/" || url.pathname.startsWith("/profile-select"));
  if (new URL(page.url()).pathname.startsWith("/profile-select")) await page.getByRole("button", { name: "Не переносить", exact: true }).click();
  await page.goto("/journal?tab=plan"); await expect(cap(page)).toHaveValue("0.5");
  expect((await rows(request, emailA)).find(row => row.table === "journal_day_plans")?.data.limits?.maxRiskPerTrade?.value).toBe(.5);
});
