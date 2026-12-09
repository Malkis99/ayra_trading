import { test, expect, type BrowserContext, type Page } from "@playwright/test";

/**
 * SETTINGS 2.0 (mock auth): «Sign out» in the app sidebar (desktop) and the profile menu (phone), the settings fixes, and what must not change —
 * signing out keeps the guest's data and this device's registration draft; other tabs follow.
 */
const ID = "mock-user-id-settings2";
const EMAIL = "settings2@example.com";

async function signedIn(target: Page | BrowserContext, extra?: { guest?: boolean; draft?: boolean }) {
  await target.addInitScript(({ id, email, extra }) => {
    (window as any).__AYRA_E2E_AUTH_MOCK__ = true;
    if (localStorage.getItem("s2_seeded")) return;
    localStorage.setItem("s2_seeded", "1");
    const now = new Date().toISOString();
    const user = { id, email, created_at: now };
    localStorage.setItem("ayra_mock_accounts_v1", JSON.stringify({ [email]: { ...user, password: "test-password-123", confirmed: true } }));
    localStorage.setItem("ayra_mock_auth_v1", JSON.stringify({ user: { ...user, hasPassword: true }, profile: { id, nickname: "SettingsTwo", locale: "ru", timezone: "UTC", age_group: "18-24", minor_mode: false, consent_at: now, consent_version: "1.0-draft", created_at: now, updated_at: now } }));
    localStorage.setItem(`ayra:${id}:ayra_demo_v1`, JSON.stringify({ name: "SettingsTwo", onboarding: { status: "done", step: 5, subStep: 0, answers: { nickname: "SettingsTwo" } } }));
    if (extra?.guest) localStorage.setItem("ayra_demo_v1", JSON.stringify({ name: "GuestZed", level: 3 }));
    if (extra?.draft) {
      const in7 = new Date(Date.now() + 6 * 864e5).toISOString();
      localStorage.setItem("ayra_registration_draft", JSON.stringify({ v: 1, id: "d1", email: "other@example.com", createdAt: now, expiresAt: in7, name: "", onboarding: { status: "inProgress", step: 1, subStep: 0, answers: {} }, profile: {} }));
    }
  }, { id: ID, email: EMAIL, extra: extra ?? null });
}
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe("SETTINGS 2.0 — Sign out: the app sidebar (desktop), the profile menu (phone)", () => {
  const noneInSettings = async (page: Page) => {
    // never in the settings navigation nor in the Account section
    await expect(page.getByTestId("settings-menu").getByRole("button")).toHaveCount(0);
    await expect(page.locator("main").getByRole("button", { name: "Выйти", exact: true })).toHaveCount(0);
  };

  for (const from of ["/journal", "/quests", "/settings/account"]) {
    test(`desktop: «Выйти» at the bottom of the sidebar on ${from} — the guest's data and the registration draft stay`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await signedIn(page, { guest: true, draft: true });
      await page.goto(from);
      const button = page.getByTestId("sidebar-sign-out");
      await expect(button).toBeVisible();
      await expect(button).toHaveText("Выйти");
      await expect(page.locator("aside").first().locator("a, button").last()).toHaveAttribute("data-testid", "sidebar-sign-out");
      if (from === "/settings/account") await noneInSettings(page);
      await button.click();
      await page.waitForURL((u) => u.pathname === "/login" || u.pathname === "/", { timeout: 10_000 });
      await expect(page.getByTestId("sidebar-sign-out")).toHaveCount(0);
      const kept = await page.evaluate(() => ({ guest: localStorage.getItem("ayra_demo_v1"), draft: localStorage.getItem("ayra_registration_draft"), account: localStorage.getItem("ayra:mock-user-id-settings2:ayra_demo_v1") }));
      expect(kept.guest).toContain("GuestZed");
      expect(kept.draft).toContain("other@example.com");
      expect(kept.account).toContain("SettingsTwo"); // signing out is not erasing the account's copy
    });
  }

  test("a low window (1440×520): the sidebar scrolls and «Выйти» is reachable and works", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 520 });
    await signedIn(page);
    await page.goto("/journal");
    const button = page.getByTestId("sidebar-sign-out");
    await button.scrollIntoViewIfNeeded();
    await expect(button).toBeInViewport();
    await button.click();
    await page.waitForURL((u) => u.pathname === "/login" || u.pathname === "/", { timeout: 10_000 });
  });

  test("phone (390): the existing profile menu signs out for real (it used to only show a toast); nothing new elsewhere", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await signedIn(page, { guest: true, draft: true });
    await page.goto("/settings");
    await expect(page.getByTestId("settings-list").getByRole("button")).toHaveCount(0);
    await expect(page.locator("nav.fixed.bottom-0").getByRole("link")).toHaveCount(6);
    await page.goto("/settings/account");
    await expect(page.locator("main").getByRole("button", { name: "Выйти", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Профиль", exact: true }).click();
    const item = page.getByTestId("profile-menu-sign-out");
    await expect(item).toHaveText("Выйти");
    await item.click();
    await page.waitForURL((u) => u.pathname === "/login" || u.pathname === "/", { timeout: 10_000 });
    const left = await page.evaluate(() => ({ session: localStorage.getItem("ayra_mock_auth_v1"), guest: localStorage.getItem("ayra_demo_v1"), draft: localStorage.getItem("ayra_registration_draft") }));
    expect(left.session ?? "").not.toContain("settings2@example.com"); // really signed out
    expect(left.guest).toContain("GuestZed");
    expect(left.draft).toContain("other@example.com");
  });

  test("a guest: no «Выйти» in the sidebar nor in the profile menu", async ({ page }) => {
    await page.addInitScript(() => { (window as any).__AYRA_E2E_AUTH_MOCK__ = true; localStorage.setItem("ayra_guest_dismissed", "1"); });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/journal");
    await expect(page.locator("aside").first()).toBeVisible();
    await expect(page.getByTestId("sidebar-sign-out")).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Профиль", exact: true }).click();
    await expect(page.getByRole("link", { name: "Настройки", exact: true }).last()).toBeVisible();
    await expect(page.getByTestId("profile-menu-sign-out")).toHaveCount(0);
  });

  test("EN: «Sign out» in the sidebar and in the profile menu (one wording)", async ({ page }) => {
    await signedIn(page);
    await page.addInitScript(() => localStorage.setItem("ayra_lang", "en"));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/journal");
    await expect(page.getByTestId("sidebar-sign-out")).toHaveText("Sign out");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Profile", exact: true }).click();
    await expect(page.getByTestId("profile-menu-sign-out")).toHaveText("Sign out");
  });

  test("two tabs: signing out in one, the other follows (no «Выйти» left there)", async ({ context }) => {
    await signedIn(context);
    const a = await context.newPage();
    const b = await context.newPage();
    for (const p of [a, b]) {
      await p.setViewportSize({ width: 1440, height: 900 });
      await p.goto("/journal");
      await expect(p.getByTestId("sidebar-sign-out")).toBeVisible();
    }
    await a.getByTestId("sidebar-sign-out").click();
    await a.waitForURL((u) => u.pathname === "/login" || u.pathname === "/", { timeout: 10_000 });
    await expect(b.getByTestId("sidebar-sign-out")).toHaveCount(0, { timeout: 10_000 });
  });
});

test.describe("SETTINGS 2.0 — the settings themselves", () => {
  test("language and the AI consent are kept after a reload; the AI consent is the same switch as elsewhere", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signedIn(page);
    await page.goto("/settings/privacy");
    const consent = page.getByTestId("privacy-ai-consent").getByRole("switch");
    const before = await consent.getAttribute("aria-checked");
    await consent.click();
    await expect(consent).toHaveAttribute("aria-checked", before === "true" ? "false" : "true");
    await page.reload();
    await expect(page.getByTestId("privacy-ai-consent").getByRole("switch")).toHaveAttribute("aria-checked", before === "true" ? "false" : "true");

    await page.goto("/settings/interface");
    await page.locator("main").getByRole("button", { name: "English" }).click();
    await expect(page.locator("main").getByRole("heading", { level: 1 })).toHaveText("Settings");
    await page.reload();
    await expect(page.locator("main").getByRole("heading", { level: 1 })).toHaveText("Settings");
    await expect(page.getByTestId("sidebar-sign-out")).toHaveText("Sign out");
    // the interface section no longer lists notifications and privacy as if they lived here
    await expect(page.locator("main")).not.toContainText("social");
  });

  test("RU only in RU: no English leftovers in Cloud and data, Account (guest) and Notifications (guest, with a way to sign in)", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(() => { (window as any).__AYRA_E2E_AUTH_MOCK__ = true; localStorage.setItem("ayra_guest_dismissed", "1"); });
    await page.goto("/settings/cloud");
    await page.waitForTimeout(800);
    for (const leftover of ["MB total quota", "Warning"]) await expect(page.locator("main")).not.toContainText(leftover);
    await page.goto("/settings/account");
    await expect(page.locator("main")).toContainText("Только на устройстве");
    await expect(page.locator("main")).not.toContainText("Local Only");
    await page.goto("/settings/notifications");
    await expect(page.getByTestId("notifications-guest").getByRole("link", { name: "Войти" })).toHaveAttribute("href", "/login");
  });

  test("every section, signed in, at 360 / 390 / 768 / 1440: no horizontal scroll", async ({ page }) => {
    test.setTimeout(120_000);
    await signedIn(page);
    for (const w of [360, 390, 768, 1440]) {
      await page.setViewportSize({ width: w, height: 900 });
      for (const s of ["profile", "journal", "cloud", "account", "notifications", "interface", "privacy"]) {
        await page.goto(`/settings/${s}`);
        await page.waitForTimeout(250);
        expect(await overflow(page), `${s} at ${w}`).toBeLessThanOrEqual(0);
      }
    }
  });

  test("Profile: the row says what it is (not a copy of its button); both actions look alike", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await signedIn(page);
    await page.goto("/settings/profile");
    const main = page.locator("main");
    await expect(main).toContainText("Ответы знакомства");
    await expect(main.getByText("Пройти знакомство / Изменить ответы", { exact: true })).toHaveCount(1);
    const a = await main.getByRole("link", { name: /Изменить ответы/ }).getAttribute("class");
    const b = await main.getByRole("link", { name: /Редактировать профиль/ }).getAttribute("class");
    expect(a).toBe(b);
  });
});
