import { test, expect, type BrowserContext, type Page } from "@playwright/test";
import { signIn } from "../e2e/helpers/auth";
import { completeOnboarding } from "../e2e/helpers/onboarding";
import { auditProp, auditTrades, AUDIT_NOW } from "../lib/journal/__fixtures__/dashboard-audit";
import { ru } from "../lib/i18n/dictionaries/ru";
const fake = `http://127.0.0.1:${process.env.FAKE_SUPABASE_PORT || "54329"}`;

const email = `profile_evidence_${Date.now()}@example.com`, second = `profile_empty_${Date.now()}@example.com`;
let stateA: Awaited<ReturnType<BrowserContext["storageState"]>> | undefined;
let original: { id: string }[];

// Separate setup and independently reviewable scenarios keep the ordinary 30s test budget; no retries.
test.beforeAll(async ({ browser, request }) => {
  const a = await browser.newContext(), p = await a.newPage();
  try {
    await signIn(p, email); await completeOnboarding(p, `Profile${Date.now() % 100000}`);
    const { id } = await (await request.get(`${fake}/__test/profile?email=${encodeURIComponent(email)}`)).json();
    await request.get(`${fake}/__test/cloud-flag?email=${encodeURIComponent(email)}&on=1`);
    await p.evaluate(id => localStorage.setItem(`ayra:${id}:ayra_sync_state`, JSON.stringify({ initialSyncAt: new Date().toISOString() })), id);
    for (const [table, data] of [["journal_accounts", auditProp], ...auditTrades().map(row => ["journal_trades", row])] as const)
      expect((await request.post(`${fake}/__test/cloud-put?email=${encodeURIComponent(email)}&table=${table}`, { data })).ok()).toBe(true);
    expect((await request.post(`${fake}/__test/cloud-put?email=${encodeURIComponent(email)}&table=journal_week_plans`, { data: { id: "2026-11-30", weekStartDate: "2026-11-30", goals: ["Owner A only"], focus: "Risk", createdAt: "2026-11-30T00:00:00Z", updatedAt: "2026-11-30T00:00:00Z" } })).ok()).toBe(true);
    original = (await (await request.get(`${fake}/__test/cloud-rows?email=${encodeURIComponent(email)}`)).json() as { table: string; data: { id: string } }[])
      .filter(row => row.table === "journal_trades").map(row => row.data).sort((a, b) => a.id.localeCompare(b.id));
    await p.goto("/profile");
    await expect(p.getByTestId("overview-trader")).toHaveAttribute("data-state", "cloud_confirmed");
    stateA = await a.storageState();
    // An independent device must not inherit a live leader lease from the exporting tab.
    // Keep all account records and Auth state; only this device-local coordinator is omitted.
    const leases = stateA.origins.flatMap(origin => origin.localStorage.filter(entry => entry.name.endsWith(":ayra_sync_lease")));
    expect(leases).toHaveLength(1);
    for (const origin of stateA.origins) origin.localStorage = origin.localStorage.filter(entry => !entry.name.endsWith(":ayra_sync_lease"));
  } finally { await a.close(); }
});
test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext(), page = await context.newPage();
  try { await signIn(page, second); await completeOnboarding(page, `Empty${Date.now() % 100000}`); }
  finally { await context.close(); }
});

async function check(page: Page) {
      const panel = page.getByTestId("overview-trader");
      await expect(panel).toHaveAttribute("data-state", "cloud_confirmed");
      await expect(panel.getByTestId("profile-metric-closed").locator("dd")).toHaveText("5");
      await expect(panel.getByTestId("profile-metric-r").locator("dd")).toHaveText("-0.50 R");
      await expect(panel.getByTestId("profile-metric-r")).toContainText("3 из 5");
      await expect(panel.getByTestId("profile-metric-process").locator("dd")).toHaveText("53/100");
      await expect(panel.getByTestId("profile-metric-winrate").locator("dd")).toHaveText("40%");
      await expect(page.getByTestId("overview-week-plan")).toHaveText(ru.profile.overviewV3.saved);
      await expect(page.getByTestId("overview-week")).toContainText("Целей записано: 1");
}

test("J3-C: two devices and offline/reconnect keep the saved Profile copy read-only", async ({ browser, request }) => {
  const a = await browser.newContext({ storageState: stateA }), other = await browser.newContext();
  const p = await a.newPage(), q = await other.newPage();
  const errors: string[] = [];
  for (const page of [p, q]) { page.on("pageerror", e => errors.push(e.message)); page.on("crash", () => errors.push("page crash")); }
  try {
    // Restore the real session before freezing only the analytical clock into the past.
    await p.goto("/profile"); await expect(p.getByTestId("overview-trader")).toHaveAttribute("data-state", "cloud_confirmed");
    await p.clock.setFixedTime(new Date(AUDIT_NOW)); await p.reload(); await check(p);
    await a.setOffline(true); await expect(p.getByTestId("overview-trader")).toHaveAttribute("data-state", "partial");
    await expect(p.getByTestId("overview-trader").getByRole("status")).toHaveText(ru.profile.journalEvidence.incomplete);
    await expect(p.getByTestId("profile-metric-r").locator("dd")).toHaveText("-0.50 R");
    await a.setOffline(false);
    await signIn(q, email); await q.waitForURL(u => !u.pathname.startsWith("/login"));
    await q.clock.setFixedTime(new Date(AUDIT_NOW)); await q.goto("/profile"); await check(q);
    await p.reload(); await check(p);
    const after = (await (await request.get(`${fake}/__test/cloud-rows?email=${encodeURIComponent(email)}`)).json() as { table: string; data: { id: string } }[])
      .filter(row => row.table === "journal_trades").map(row => row.data).sort((a, b) => a.id.localeCompare(b.id));
    expect(after).toEqual(original); expect(errors).toEqual([]);
  } finally { await a.close(); await other.close(); }
});

test("J3-C: A → Guest → B → A hides other owners' Profile statistics", async ({ browser }) => {
  const a = await browser.newContext({ storageState: stateA }), p = await a.newPage();
  try {
    await p.goto("/profile"); await expect(p.getByTestId("overview-trader")).toHaveAttribute("data-state", "cloud_confirmed");
    await p.clock.setFixedTime(new Date(AUDIT_NOW)); await p.reload(); await check(p);
    await p.getByRole("tab", { name: "Статистика", exact: true }).click();
    await expect(p.getByRole("tabpanel")).toHaveAttribute("id", "profile-panel-stats");
    await p.getByTestId("statistics-progress").locator("summary").click();
    await p.getByTestId("profile-content-scroll").evaluate(el => { el.scrollTop = 600; });
    await expect.poll(() => p.evaluate(() => Object.keys(sessionStorage).filter(key => key.endsWith(":desktop:stats")).map(key => sessionStorage.getItem(key)))).toContain("600");
    await p.goto("/settings/account"); await p.getByRole("button", { name: "Выйти", exact: true }).click();
    await p.waitForURL(u => u.pathname === "/login");
    await p.evaluate(() => localStorage.setItem("ayra_guest_dismissed", "1"));
    await p.goto("/profile");
    await expect(p.getByTestId("overview-trader")).toHaveAttribute("data-state", "local");
    await expect(p.getByTestId("profile-metric-closed").locator("dd")).toHaveText("0");
    await expect(p.getByTestId("profile-metric-r").locator("dd")).toHaveText("—");
    await expect(p.getByTestId("overview-week-plan")).toHaveText(ru.profile.overviewV3.noPlan);
    await p.getByRole("tab", { name: "Статистика", exact: true }).click();
    await expect.poll(() => p.getByTestId("profile-content-scroll").evaluate(el => el.scrollTop)).toBe(0);
    // Restore the normal signed-out routing policy after deliberately visiting Guest.
    await p.evaluate(() => localStorage.removeItem("ayra_guest_dismissed"));
    await signIn(p, second); await p.waitForURL(u => !u.pathname.startsWith("/login")); await p.goto("/profile");
    await expect(p.getByTestId("overview-trader")).toHaveAttribute("data-state", "local");
    await expect(p.getByTestId("profile-metric-closed").locator("dd")).toHaveText("0");
    await expect(p.getByTestId("overview-week-plan")).toHaveText(ru.profile.overviewV3.noPlan);
    await p.getByRole("tab", { name: "Статистика", exact: true }).click();
    await expect.poll(() => p.getByTestId("profile-content-scroll").evaluate(el => el.scrollTop)).toBe(0);
    await p.goto("/settings/account"); await p.getByRole("button", { name: "Выйти", exact: true }).click(); await p.waitForURL(u => u.pathname === "/login");
    await signIn(p, email); await p.waitForURL(u => !u.pathname.startsWith("/login")); await p.goto("/profile"); await check(p);
    await p.getByRole("tab", { name: "Статистика", exact: true }).click();
    await expect(p.getByTestId("statistics-progress")).toHaveAttribute("open", "");
    await expect.poll(() => p.getByTestId("profile-content-scroll").evaluate(el => el.scrollTop)).toBe(600);
  } finally { await a.close(); }
});

test("Profile display: local A / Guest / B preferences survive reconnect and never sync to another device", async ({ browser }) => {
  // The preceding logout test revokes its session; each device needs a fresh independent login.
  const a=await browser.newContext(), p=await a.newPage();
  const device=await browser.newContext(), q=await device.newPage();
  const errors:string[]=[];p.on("pageerror",e=>errors.push(e.message));q.on("pageerror",e=>errors.push(e.message));
  const edit=async(page:Page)=>{await page.getByTestId("profile-settings").click();await expect(page.getByTestId("profile-display-settings")).toBeVisible();};
  const close=async(page:Page)=>{await page.getByRole("button",{name:ru.profile.edit.close,exact:true}).click();await expect(page.getByTestId("overview-header")).toBeVisible();};
  const logout=async()=>{await p.goto("/settings/account");await p.getByRole("button",{name:"Выйти",exact:true}).click();await p.waitForURL(u=>u.pathname==="/login");};
  try {
    await signIn(p,email);await p.waitForURL(u=>!u.pathname.startsWith("/login"));
    await p.goto("/profile");await expect(p.getByTestId("overview-trader")).toHaveAttribute("data-state","cloud_confirmed");
    await edit(p);await a.setOffline(true);
    await p.getByRole("checkbox",{name:ru.profile.display.plan,exact:true}).uncheck();
    await p.getByRole("checkbox",{name:ru.profile.display.trading,exact:true}).uncheck();
    await a.setOffline(false);await close(p);await p.reload();await expect(p.getByTestId("overview-header")).toBeVisible();
    await expect(p.getByTestId("overview-plan")).toHaveCount(0);await expect(p.getByTestId("overview-trader")).toHaveCount(0);await expect(p.getByTestId("overview-progress")).toBeVisible();
    await signIn(q,email);await q.waitForURL(u=>!u.pathname.startsWith("/login"));await q.goto("/profile");await expect(q.getByTestId("overview-trader")).toHaveAttribute("data-state","cloud_confirmed");await expect(q.getByTestId("overview-plan")).toBeVisible();
    await logout();await p.evaluate(()=>localStorage.setItem("ayra_guest_dismissed","1"));await p.goto("/profile");await expect(p.getByTestId("overview-trader")).toHaveAttribute("data-state","local");
    await edit(p);await p.getByRole("checkbox",{name:ru.profile.display.progress,exact:true}).uncheck();await close(p);await expect(p.getByTestId("overview-plan")).toBeVisible();await expect(p.getByTestId("overview-progress")).toHaveCount(0);
    await p.evaluate(()=>localStorage.removeItem("ayra_guest_dismissed"));await signIn(p,second);await p.waitForURL(u=>!u.pathname.startsWith("/login"));await p.goto("/profile");
    await expect(p.getByTestId("overview-plan")).toBeVisible();await expect(p.getByTestId("overview-trader")).toBeVisible();await expect(p.getByTestId("overview-progress")).toBeVisible();
    await edit(p);await p.getByRole("checkbox",{name:ru.profile.display.plan,exact:true}).uncheck();await close(p);
    await logout();await signIn(p,email);await p.waitForURL(u=>!u.pathname.startsWith("/login"));await p.goto("/profile");
    await expect(p.getByTestId("overview-header")).toBeVisible();await expect(p.getByTestId("overview-plan")).toHaveCount(0);await expect(p.getByTestId("overview-trader")).toHaveCount(0);await expect(p.getByTestId("overview-progress")).toBeVisible();
    await edit(p);await p.getByRole("button",{name:ru.profile.display.reset}).click();await close(p);await expect(p.getByTestId("overview-plan")).toBeVisible();await expect(p.getByTestId("overview-trader")).toBeVisible();
    expect(errors).toEqual([]);
  } finally {await a.close();await device.close();}
});
