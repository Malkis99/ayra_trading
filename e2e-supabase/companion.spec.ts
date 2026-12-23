import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { completeOnboarding } from "../e2e/helpers/onboarding";
import { signIn } from "../e2e/helpers/auth";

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
