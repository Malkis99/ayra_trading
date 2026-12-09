import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { completeOnboarding } from "../e2e/helpers/onboarding";
import { submitRegistration } from "../e2e/helpers/auth";

const FAKE_SUPABASE = "http://127.0.0.1:54329";
const q = (email: string) => encodeURIComponent(email);
const lastCode = async (request: APIRequestContext, email: string) =>
  (await (await request.get(`${FAKE_SUPABASE}/__test/last-code?email=${q(email)}`)).json()).code as string | null;
const cloudProfile = async (request: APIRequestContext, email: string) =>
  (await request.get(`${FAKE_SUPABASE}/__test/profile?email=${q(email)}`)).json();
const draft = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("ayra_registration_draft") || "null"));

/**
 * AUTH-PR2: Registration → part of the onboarding (draft, no session) → «Forgot password» instead of the sign-up code →
 * the recovery code confirms the e-mail and gives a session → the router applies the draft (the Auth server's e-mail
 * matches, the account is new) → the onboarding continues where it was and finishes into the account.
 */
test.describe("AUTH-PR2 password recovery before the e-mail was confirmed", () => {
  test.use({ reducedMotion: "reduce" });
  test.setTimeout(120_000);

  test("registration → partial onboarding → password recovery → confirmed session → draft applied → onboarding finished", async ({ page, request }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const email = `Recover_${Date.now()}@example.com`;
    const nickname = `Rcv${Date.now() % 100000}`;

    await page.goto("/login");
    await submitRegistration(page, email);
    await page.waitForURL((u) => u.pathname === "/awakening", { timeout: 10000 });
    // part of the onboarding: the nickname step only
    const nick = page.locator('input[placeholder="A-Z a-z 0-9 _ . -"]');
    await nick.fill(nickname);
    await page.getByRole("button", { name: "Продолжить" }).click();
    await expect(nick).toBeHidden();
    expect((await draft(page)).onboarding.answers.nickname).toBe(nickname);
    const signupCode = await lastCode(request, email);

    // the sign-up letter is not used: «Forgot password» from the sign-in screen
    await page.goto("/login");
    await expect(page.getByTestId("login-resume-registration")).toBeVisible();
    await page.getByTestId("forgot-link").click();
    await page.fill("#email-input", email);
    await page.getByRole("button", { name: "Отправить код" }).click();
    await expect(page.locator("#new-password-input")).toBeVisible();
    const recoveryCode = await lastCode(request, email);
    expect(recoveryCode).not.toBe(signupCode);
    await page.fill("#otp-input", recoveryCode!);
    await page.fill("#new-password-input", "recovered password 1");
    await page.getByRole("button", { name: "Сохранить пароль" }).click();

    // confirmed session → the router applied the draft: back in the onboarding, past the nickname, as the account
    await page.waitForURL((u) => u.pathname === "/awakening", { timeout: 15000 });
    expect(await draft(page)).toBeNull();
    const account = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => /^ayra:.+:ayra_demo_v1$/.test(k));
      return key ? JSON.parse(localStorage.getItem(key)!) : null;
    });
    expect(account.onboarding.answers.nickname).toBe(nickname);
    await expect(nick).toBeHidden();

    // the rest of the onboarding, then Home; the nickname from the draft is the account's in the cloud
    await completeOnboarding(page, nickname);
    await expect.poll(async () => (await cloudProfile(request, email)).nickname).toBe(nickname);

    // AUTH-PR3: Settings shows the e-mail as the Auth server confirmed it (the recovery code confirmed it)
    await page.goto("/settings/account");
    await expect(page.getByTestId("email-status")).toHaveAttribute("data-state", "confirmed");
  });
});
