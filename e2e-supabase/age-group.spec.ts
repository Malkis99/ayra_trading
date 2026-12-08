import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { signIn } from "../e2e/helpers/auth";
import { completeOnboarding } from "../e2e/helpers/onboarding";

// Identity F1 (migration 0026): the age group of a signed-in account lives on the server and changes only through
// set_age_group (first choice and the move into 16–17 at once, any other change 24 hours after the previous one); the
// device shows what the server holds. The fake server applies the same rules and refuses a direct write of age_group.
const FAKE_SUPABASE = "http://127.0.0.1:54329";

const serverProfile = async (request: APIRequestContext, email: string) =>
  (await (await request.get(`${FAKE_SUPABASE}/__test/profile?email=${encodeURIComponent(email)}`)).json()) as
    { age_group: string | null; minor_mode: boolean } | null;
const setServerAge = (request: APIRequestContext, email: string, group: string, agoHours = 0) =>
  request.get(`${FAKE_SUPABASE}/__test/age-group?email=${encodeURIComponent(email)}&group=${encodeURIComponent(group)}&agoHours=${agoHours}`);
const minorBadge = (page: Page) => page.getByText("Режим 16–17 лет активен");
const nick = (p: string) => `${p}${Date.now() % 1000000}`;

test.describe("Identity F1: the age group lives on the server", () => {
  test("a first choice of 16–17 goes to the server at once and the device shows the 16–17 mode", async ({ page, request }) => {
    const email = `f1minor_${Date.now()}@example.com`;
    await signIn(page, email);
    await completeOnboarding(page, nick("Minor"), { age: "16–17 лет" });
    await expect.poll(async () => (await serverProfile(request, email))?.age_group, { timeout: 10000 }).toBe("16-17");
    expect((await serverProfile(request, email))?.minor_mode).toBe(true);
    await page.goto("/settings");
    await expect(minorBadge(page)).toBeVisible();
  });

  test("leaving 16–17 within 24 hours is refused: the person stays at the question and the device keeps 16–17", async ({ page, request }) => {
    const email = `f1refuse_${Date.now()}@example.com`;
    await signIn(page, email);
    await page.waitForURL("**/awakening**", { timeout: 15000 });
    // 16–17 was chosen a moment ago on another device; this device still answers 18–24
    await setServerAge(request, email, "16-17", 0);
    await completeOnboarding(page, nick("Refused"), { after: "none" });
    const alert = page.getByTestId("age-group-error");
    await expect(alert).toContainText("не чаще раза в 24 часа");
    expect(new URL(page.url()).pathname).toBe("/awakening");
    await expect(page.getByRole("radio", { name: /16–17 лет/ })).toHaveAttribute("aria-checked", "true");
    const server = await serverProfile(request, email);
    expect(server?.age_group).toBe("16-17");
    expect(server?.minor_mode).toBe(true);
    // a new answer clears the message; the server is still the one deciding
    await page.getByRole("radio", { name: /16–17 лет/ }).click();
    await expect(alert).toHaveCount(0);
  });

  test("a server 16–17 person picking another group keeps the 16–17 answers until the server agrees (no unlock by the answer)", async ({ page, request }) => {
    const email = `f1unlock_${Date.now()}@example.com`;
    await signIn(page, email);
    await page.waitForURL("**/awakening**", { timeout: 15000 });
    await setServerAge(request, email, "16-17", 0);
    await page.reload();
    await page.waitForURL("**/awakening**", { timeout: 15000 });
    await completeOnboarding(page, nick("Unlock"), {
      after: "none",
      atStep4: async () => {
        // the trading goal: the 16–17 set only, although «18–24» is picked on this screen
        await expect(page.getByRole("checkbox", { name: /Освоить дисциплину/ }).or(page.getByRole("radio", { name: /Освоить дисциплину/ }))).toBeVisible();
        await expect(page.getByText("Стабильный доход")).toHaveCount(0);
        await expect(page.getByText("Финансовая независимость")).toHaveCount(0);
      },
    });
    await expect(page.getByTestId("age-group-error")).toContainText("не чаще раза в 24 часа");
    expect((await serverProfile(request, email))?.age_group).toBe("16-17");
  });

  test("another device takes the server's group at sign-in (the server wins over the device's copy)", async ({ page, request, browser }) => {
    const email = `f1device_${Date.now()}@example.com`;
    await signIn(page, email);
    await completeOnboarding(page, nick("Device"));
    await expect.poll(async () => (await serverProfile(request, email))?.age_group, { timeout: 10000 }).toBe("18-24");
    await page.goto("/settings");
    await expect(minorBadge(page)).toHaveCount(0);

    // the group becomes 16–17 elsewhere (another device): this device follows on its next load
    await setServerAge(request, email, "16-17", 0);
    await page.reload();
    await expect(minorBadge(page)).toBeVisible({ timeout: 10000 });

    // a brand-new device (no local copy at all) shows 16–17 right after signing in
    const other = await browser.newContext();
    const second = await other.newPage();
    await signIn(second, email);
    await second.waitForURL((url) => url.pathname !== "/login" && !url.pathname.startsWith("/auth"), { timeout: 15000 });
    await second.goto("/settings");
    await expect(minorBadge(second)).toBeVisible({ timeout: 10000 });
    await other.close();
  });
});
