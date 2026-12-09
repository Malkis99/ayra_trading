import { test, expect, type Page } from "@playwright/test";
import { submitRegistration } from "./helpers/auth";
import { completeOnboarding } from "./helpers/onboarding";

/**
 * AUTH-PR2 (mock auth): Registration → local onboarding (draft, no session) → e-mail code → the account.
 * The mock behaves like Confirm email ON: registering gives no session; the code 123456 confirms the e-mail.
 */
const GUEST = { name: "GuestZed", level: 3, xp: 40, onboarding: { status: "done", step: 5, answers: { nickname: "GuestZed" } } };

async function mock(page: Page, opts: { guest?: object; seed?: (w: Window) => void } = {}) {
  await page.addInitScript((guest) => {
    (window as any).__AYRA_E2E_AUTH_MOCK__ = true;
    if (sessionStorage.getItem("e2e_seeded")) return;
    sessionStorage.setItem("e2e_seeded", "1");
    if (guest) localStorage.setItem("ayra_demo_v1", JSON.stringify(guest));
  }, opts.guest ?? null);
}

const draft = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("ayra_registration_draft") || "null"));
const accountState = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => /^ayra:.+:ayra_demo_v1$/.test(k));
    return key ? JSON.parse(localStorage.getItem(key)!) : null;
  });
const enterCode = async (page: Page, code = "123456") => {
  await page.fill("#verify-code", code);
  await page.click("[data-testid='verify-submit']");
};

test.describe("AUTH-PR2 registration with a local onboarding", () => {
  test("new registration: no session, the whole onboarding, the code, then the account with these answers; the guest is untouched", async ({ page }) => {
    await mock(page, { guest: GUEST });
    await page.goto("/login");
    await submitRegistration(page, "Pr2_New@Example.com");

    // no session: the onboarding runs into the draft, starting clean (not the guest's answers)
    await page.waitForURL((u) => u.pathname === "/awakening");
    await expect(page.locator('input[placeholder="A-Z a-z 0-9 _ . -"]')).toHaveValue("");
    expect(await page.evaluate(() => localStorage.getItem("ayra_mock_auth_v1"))).toBeNull();
    const d0 = await draft(page);
    expect(d0.email).toBe("pr2_new@example.com");
    expect(JSON.stringify(d0)).not.toContain("test-password");

    // «Начать» on the finale leads to the code screen, not into the app
    await completeOnboarding(page, "PrTwoNew", { after: "none" });
    await page.waitForURL((u) => u.pathname === "/verify-email");
    await expect(page.getByTestId("verify-sent-to")).toContainText("p***@example.com");
    expect((await draft(page)).onboarding.status).toBe("done");
    // the guest's own game was not changed by the onboarding
    expect(JSON.parse((await page.evaluate(() => localStorage.getItem("ayra_demo_v1")))!).name).toBe("GuestZed");

    // a wrong code: an honest error, still here
    await enterCode(page, "111111");
    await expect(page.getByTestId("verify-error")).toBeVisible();

    await enterCode(page);
    // the guest profile on this device is offered (an explicit choice), as after an onboarding before
    await page.waitForURL((u) => u.pathname === "/profile-select", { timeout: 15000 });
    await page.click("button:has-text('Не переносить')");
    await page.waitForURL((u) => u.pathname === "/", { timeout: 10000 });

    const account = await accountState(page);
    expect(account.onboarding.status).toBe("done");
    expect(account.onboarding.answers.nickname).toBe("PrTwoNew");
    expect(account.level ?? 1).toBe(1); // the guest's level 3 did not come along
    expect(await draft(page)).toBeNull();
    await expect(page.locator("body")).toContainText("PrTwoNew");
  });

  test("a reload during the onboarding and on the code screen continues where it was", async ({ page }) => {
    await mock(page);
    await page.goto("/login");
    await submitRegistration(page, "pr2_reload@example.com");
    await page.waitForURL((u) => u.pathname === "/awakening");
    const nick = page.locator('input[placeholder="A-Z a-z 0-9 _ . -"]');
    await nick.fill("ReloadMe");
    await page.click('button:has-text("Продолжить")');
    await expect(nick).toBeHidden();

    await page.reload();
    await page.waitForURL((u) => u.pathname === "/awakening");
    await expect(nick).toBeHidden(); // still past the nickname step
    expect((await draft(page)).onboarding.answers.nickname).toBe("ReloadMe");

    await page.goto("/verify-email");
    await expect(page.getByTestId("verify-awakening-pending")).toBeVisible();
    await page.reload();
    await expect(page.getByTestId("verify-email")).toBeVisible();
    // back to the onboarding from the code screen
    await page.click("[data-testid='verify-awakening-pending'] button");
    await page.waitForURL((u) => u.pathname === "/awakening");

    // the sign-in screen offers to continue the registration
    await page.goto("/login");
    await expect(page.getByTestId("login-resume-registration")).toContainText("p***@example.com");
  });

  test("the code before finishing the onboarding: the account continues it with the answers already given", async ({ page }) => {
    await mock(page);
    await page.goto("/login");
    await submitRegistration(page, "pr2_early@example.com");
    await page.waitForURL((u) => u.pathname === "/awakening");
    await page.locator('input[placeholder="A-Z a-z 0-9 _ . -"]').fill("EarlyBird");
    await page.click('button:has-text("Продолжить")');
    await page.goto("/verify-email");
    await enterCode(page);
    await page.waitForURL((u) => u.pathname === "/awakening", { timeout: 15000 });
    const account = await accountState(page);
    expect(account.onboarding.answers.nickname).toBe("EarlyBird");
    expect(await draft(page)).toBeNull();
  });

  test("another account signing in on this device never receives the draft; the draft stays for its owner", async ({ page }) => {
    await mock(page);
    await page.goto("/login");
    await submitRegistration(page, "owner_a@example.com");
    await page.waitForURL((u) => u.pathname === "/awakening");
    await page.locator('input[placeholder="A-Z a-z 0-9 _ . -"]').fill("OwnerA");
    await page.click('button:has-text("Продолжить")');

    // someone else registers and confirms on the same device (a different e-mail: a fresh draft replaces A's only
    // through the form; here B signs in with a session made elsewhere)
    await page.evaluate(() => {
      const user = { id: "mock-user-id-other-b", email: "other_b@example.com", created_at: new Date().toISOString() };
      localStorage.setItem("ayra_mock_accounts_v1", JSON.stringify({ ...(JSON.parse(localStorage.getItem("ayra_mock_accounts_v1") || "{}")), "other_b@example.com": { ...user, password: "x", confirmed: true } }));
      localStorage.setItem("ayra_mock_auth_v1", JSON.stringify({ user, profile: null }));
    });
    await page.goto("/auth/continue");
    await page.waitForURL((u) => u.pathname === "/awakening", { timeout: 15000 });
    await expect(page.locator('input[placeholder="A-Z a-z 0-9 _ . -"]')).not.toHaveValue("OwnerA");
    const account = await accountState(page);
    expect(account?.onboarding?.answers?.nickname ?? "").not.toBe("OwnerA");
    expect((await draft(page))?.email).toBe("owner_a@example.com");
  });

  test("an expired draft (over 7 days) is gone: the code screen says so", async ({ page }) => {
    await page.addInitScript(() => {
      (window as any).__AYRA_E2E_AUTH_MOCK__ = true;
      const old = new Date(Date.now() - 8 * 24 * 3600 * 1000);
      localStorage.setItem(
        "ayra_registration_draft",
        JSON.stringify({ v: 1, id: "old", email: "old@example.com", createdAt: old.toISOString(), expiresAt: new Date(old.getTime() + 7 * 24 * 3600 * 1000).toISOString(), name: "", onboarding: { status: "inProgress", step: 1, subStep: 0, answers: {} }, profile: {} })
      );
    });
    await page.goto("/verify-email");
    await expect(page.getByTestId("verify-no-draft")).toBeVisible();
    expect(await draft(page)).toBeNull();
  });

  for (const vp of [{ w: 390, h: 844 }, { w: 1440, h: 900 }]) {
    test(`code screen fits ${vp.w}px without horizontal scroll`, async ({ page }) => {
      await page.setViewportSize({ width: vp.w, height: vp.h });
      await mock(page);
      await page.goto("/login");
      await submitRegistration(page, "pr2_layout@example.com");
      await page.waitForURL((u) => u.pathname === "/awakening");
      await page.goto("/verify-email");
      await expect(page.getByTestId("verify-email")).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      await expect(page.locator("#verify-code")).toBeInViewport();
      await page.waitForTimeout(800); // the card rises in; the shot shows it settled
      await page.screenshot({ path: `test-results/auth-pr2-verify-${vp.w}.png`, fullPage: true });
    });
  }
});
