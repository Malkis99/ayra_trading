import { test, expect, type Page } from "@playwright/test";
import { ru } from "../lib/i18n/dictionaries/ru";

async function freshVisitor(page: Page, seedGuest = false) {
  await page.addInitScript((seed) => {
    (window as any).__AYRA_E2E_AUTH_MOCK__ = true;
    if (sessionStorage.getItem("e2e_seeded")) return;
    sessionStorage.setItem("e2e_seeded", "1");
    if (seed) {
      localStorage.setItem(
        "ayra_demo_v1",
        JSON.stringify({ name: "GuestZed", level: 7, xp: 40, onboarding: { status: "done", answers: {} } })
      );
    }
  }, seedGuest);
}

async function expectNoCommunityCard(page: Page) {
  const main = page.locator("main");
  const { communityTitle, communityEmpty, communityLink } = ru.publicHome;
  await expect(main.getByRole("heading", { name: communityTitle, exact: true })).toHaveCount(0);
  await expect(main.getByText(communityEmpty, { exact: true })).toHaveCount(0);
  await expect(main.getByRole("link", { name: communityLink, exact: true })).toHaveCount(0);
}

test.describe("Home for visitors who are not signed in", () => {
  test("shows shared blocks and a sign-in card, but no personal data", async ({ page }) => {
    await freshVisitor(page, true);
    await page.goto("/");
    expect(new URL(page.url()).pathname).toBe("/");

    const main = page.locator("main");
    await expect(main).toContainText("Войди в аккаунт, чтобы видеть свой прогресс");
    await expect(main).toContainText("Тема дня");
    await expect(main.getByRole("heading", { name: "Рынок сегодня" })).toHaveCount(1);
    await expectNoCommunityCard(page);
    await expect(main).toContainText("Не является финансовой рекомендацией");
    await expect(main.getByTestId("today-important")).toBeVisible();
    const marketLink = page.getByRole("link", { name: /Открыть рынок|Open Market/ });
    await expect(marketLink).toHaveCount(1);
    await expect(marketLink).toHaveAttribute("href", "/market");

    // No demo data / example quest on the public guest home
    await expect(main).not.toContainText("ДЕМО-ДАННЫЕ");
    await expect(main).not.toContainText("Демо-данные для примера");
    await expect(main).not.toContainText("Пример задания");

    // No personal data anywhere on the page (local guest profile stays hidden)
    await expect(page.locator("body")).not.toContainText("GuestZed");
    await expect(main).not.toContainText("Ежедневная награда");
    await expect(main).not.toContainText("Твой персонаж");
  });

  test("'Продолжить без входа' switches to the local guest dashboard", async ({ page }) => {
    await freshVisitor(page, true);
    await page.goto("/");
    await page.getByRole("button", { name: "Продолжить без входа" }).click();
    await expect(page.locator("body")).toContainText("GuestZed");
    await expect(page.locator("main")).toContainText("Твой персонаж");
    await expectNoCommunityCard(page);
    // Shared blocks are rendered once, not duplicated
    await expect(page.locator("main h4", { hasText: "Тема дня" })).toHaveCount(1);
  });

  test("other sections still require sign-in or the guest choice", async ({ page }) => {
    await freshVisitor(page);
    await page.goto("/journal");
    await page.waitForURL("**/login**", { timeout: 5000 });
  });

  for (const width of [360, 1440]) {
    test("public and guest fit " + width, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await freshVisitor(page, true);
      await page.goto("/");
      for (const view of ["public-home", "home-dashboard"]) {
        if (view === "home-dashboard") await page.getByRole("button", { name: "Продолжить без входа" }).click();
        const root = page.getByTestId(view);
        await expect(root).toBeVisible();
        await expect(root.getByTestId("today-important")).toBeVisible();
        await expect(root).not.toContainText("ДЕМО");
        expect(await root.evaluate(el => Math.max(el.scrollWidth - el.clientWidth, document.documentElement.scrollWidth - window.innerWidth))).toBeLessThanOrEqual(0);
      }
    });
  }

  test("360px: no horizontal overflow, sign-in button tappable", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await freshVisitor(page);
    await page.goto("/");
    const signIn = page.locator("main").getByRole("link", { name: "Войти" });
    await expect(signIn).toBeVisible();
    const box = await signIn.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    const overflow = await page.evaluate(() => {
      const main = document.querySelector("main")!;
      return Math.max(document.documentElement.scrollWidth - window.innerWidth, main.scrollWidth - main.clientWidth);
    });
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
