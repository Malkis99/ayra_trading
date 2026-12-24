import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { completeOnboarding } from "../e2e/helpers/onboarding";
import { signIn } from "../e2e/helpers/auth";
import { ru } from "../lib/i18n/dictionaries/ru";
import { dayRu } from "../lib/journal/day-messages";

const FAKE_SUPABASE = "http://127.0.0.1:54329";

async function account(page: Page, request: APIRequestContext, name: string) {
  const email = `companion_${Date.now()}_${Math.round(Math.random() * 1e4)}@example.com`;
  await signIn(page, email);
  await completeOnboarding(page, name);
  return (await (await request.get(`${FAKE_SUPABASE}/__test/profile?email=${encodeURIComponent(email)}`)).json()).id as string;
}
const skin = (page: Page) => page.getByTestId("companion-open").getByTestId("companion-figure");

// COMPANION-01: a signed-in person has the companion with their own name in it; its look belongs to that account only
test("Companion of an account: own profile, own look, nothing for the next account and nothing on the sign-in page", async ({ page, request }) => {
  const first = `Co${Date.now() % 100000}`;
  const userId = await account(page, request, first);
  await page.goto("/quests");
  await page.getByTestId("companion-open").click();
  const panel = page.getByTestId("companion-panel");
  await expect(panel.getByTestId("companion-person")).toContainText(first);
  await panel.getByTestId("companion-settings-open").click();
  await panel.getByTestId("companion-skin-owl").click();
  await page.keyboard.press("Escape");
  await expect(skin(page)).toHaveAttribute("data-skin", "owl");
  const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.endsWith("ayra_companion_v1")));
  expect(keys).toEqual([`ayra:${userId}:ayra_companion_v1`]);

  await page.getByTestId("sidebar-sign-out").click();
  await page.waitForURL("**/login**");
  await expect(page.getByTestId("companion-dock")).toHaveCount(0);

  const second = `Cp${Date.now() % 100000}`;
  await account(page, request, second);
  await page.goto("/quests");
  await expect(skin(page)).toHaveAttribute("data-skin", "fox");
  await page.getByTestId("companion-open").click();
  await expect(panel.getByTestId("companion-person")).toContainText(second);
  await expect(panel).not.toContainText(first);
});

// COMPANION-02: the trading day is a part of the account's Journal; the next account of this browser gets none of it
test("The trading day of an account: kept in its own journal, empty for the next account", async ({ page, request }) => {
  const panel = page.getByTestId("companion-panel"), day = page.getByTestId("companion-day");
  const openDay = async () => { await page.goto("/quests"); await page.getByTestId("companion-open").click(); await panel.getByTestId("companion-day-open").click(); await expect(day).toBeVisible(); };
  const userId = await account(page, request, `Da${Date.now() % 100000}`);
  await openDay();
  await day.getByTestId("companion-day-focus").fill("Focus of A");
  await expect(day.getByTestId("companion-day-focus")).toBeEnabled();
  await day.getByTestId("companion-day-focus-save").click();
  await expect(day.getByTestId("companion-day-focus-save")).toHaveCount(0);
  await day.getByTestId("companion-checklist-add").fill("Item of A");
  await day.getByTestId("companion-checklist-add").press("Enter");
  await expect(day.getByRole("checkbox", { name: "Item of A" })).toBeVisible();
  const holders = () => page.evaluate(() => Object.keys(localStorage).filter((k) => localStorage.getItem(k)!.includes("Focus of A")));
  expect((await holders()).every((k) => k.startsWith(`ayra:${userId}:`))).toBe(true);
  expect(await holders()).toContain(`ayra:${userId}:ayra_journal_v1`);

  await page.keyboard.press("Escape");
  await page.getByTestId("sidebar-sign-out").click();
  await page.waitForURL("**/login**");
  await account(page, request, `Db${Date.now() % 100000}`);
  await openDay();
  await expect(day).toHaveAttribute("data-status", "none");
  await expect(day.getByTestId("companion-day-focus")).toHaveValue("");
  await expect(panel).not.toContainText("Item of A");
});

// the day goes with the plan record through the Journal's own sync (fake server only), also after work without the network
test("The trading day on two devices: started offline on one, seen and closed on the other", async ({ browser, request }) => {
  const email = `companion2_${Date.now()}@example.com`, note = ru.journal.tradingPlan.notePlaceholder;
  const day = (p: Page) => p.getByTestId("companion-day");
  const openDay = async (p: Page) => { await p.getByTestId("companion-open").click(); await p.getByTestId("companion-panel").getByTestId("companion-day-open").click(); await expect(day(p)).toBeVisible(); };
  const cloud = async () => ((await (await request.get(`${FAKE_SUPABASE}/__test/cloud-rows?email=${encodeURIComponent(email)}`)).json()) as { table: string; data: { day?: { status: string; focus?: string } } }[]).find((r) => r.table === "journal_day_plans")?.data.day;
  const a = await browser.newContext(), A = await a.newPage();
  await signIn(A, email);
  await completeOnboarding(A, `Dv${Date.now() % 100000}`);
  const id = (await (await request.get(`${FAKE_SUPABASE}/__test/profile?email=${encodeURIComponent(email)}`)).json()).id as string;
  await request.get(`${FAKE_SUPABASE}/__test/cloud-flag?email=${encodeURIComponent(email)}&on=1`);
  await A.evaluate((user) => localStorage.setItem(`ayra:${user}:ayra_sync_state`, JSON.stringify({ initialSyncAt: new Date().toISOString() })), id);
  await A.goto("/journal?tab=plan");
  await A.getByPlaceholder(note).fill("Base plan");
  await expect.poll(cloud).toBeUndefined();
  await expect(A.getByTestId("plan-save-status")).toHaveText(ru.journal.planWorkspace.saved);
  await openDay(A);
  await a.setOffline(true);
  await day(A).getByTestId("companion-day-focus").fill("Focus from A");
  await day(A).getByTestId("companion-day-focus-save").click();
  await expect(day(A).getByTestId("companion-day-focus-save")).toHaveCount(0);
  await day(A).getByRole("button", { name: dayRu.move.start }).click();
  await expect(day(A)).toHaveAttribute("data-status", "active"); // kept on this device
  expect(await cloud()).toBeUndefined();
  await a.setOffline(false);
  await expect.poll(cloud, { timeout: 20_000 }).toMatchObject({ status: "active", focus: "Focus from A" });

  const b = await browser.newContext(), B = await b.newPage();
  await signIn(B, email);
  await B.waitForURL((url) => !url.pathname.startsWith("/login"));
  await B.goto("/journal?tab=plan");
  await expect(B.getByTestId("plan-day")).toContainText("Focus from A", { timeout: 20_000 });
  await openDay(B);
  await day(B).locator('[data-stage="post"]').click();
  await day(B).getByTestId("companion-day-close").click();
  await expect(day(B)).toHaveAttribute("data-status", "closed");
  await expect.poll(cloud, { timeout: 20_000 }).toMatchObject({ status: "closed", focus: "Focus from A" });
  await A.reload();
  await expect(A.getByTestId("plan-day")).toHaveAttribute("data-status", "closed", { timeout: 20_000 });
  await a.close();
  await b.close();
});
