import { test, expect, type Page } from "@playwright/test";
import { QUESTIONS_CATALOG } from "../lib/awakening";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";
import { seedAwakeningUI } from "./helpers/awakening-ui";

test.use({ reducedMotion: "reduce" });

async function footerFits(page: Page) {
  const result = await page.locator("footer").evaluate(el => {
    const footer = el.getBoundingClientRect();
    const buttons = Array.from(el.querySelectorAll("button")).map(button => ({ name: button.getAttribute("aria-label") || button.textContent, box: button.getBoundingClientRect() }));
    const issues: string[] = [];
    for (const { name, box } of buttons) {
      if (box.width < 44 || box.height < 44) issues.push(`target: ${name}`);
      if (box.left < footer.left - 1 || box.right > footer.right + 1 || box.top < 0 || box.bottom > innerHeight + 1) issues.push(`clipped: ${name}`);
    }
    for (let i = 0; i < buttons.length; i++) for (let j = i + 1; j < buttons.length; j++) {
      const a = buttons[i].box, b = buttons[j].box;
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1) issues.push(`overlap: ${buttons[i].name} / ${buttons[j].name}`);
    }
    if (document.documentElement.scrollWidth > innerWidth) issues.push("document overflow");
    return issues;
  });
  expect(result).toEqual([]);
}

for (const lang of ["ru", "en"] as const) {
  const a = (lang === "ru" ? ru : en).awakening;
  test(`UI-02 ${lang}: optional goal footer has no collisions at 390`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seedAwakeningUI(page, lang, 4);
    await page.goto("/awakening");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(a.q.tradingGoal.title);
    await footerFits(page);
  });

  for (const [width, height] of [[320, 844], [360, 844], [375, 844], [390, 844], [414, 844], [430, 844], [768, 900], [1024, 900], [1440, 900], [390, 520], [1440, 520]] as const) {
    test(`UI-02 ${lang} ${width}x${height}: every question, scrolling, focus and saved answers`, async ({ page, browserName }) => {
      test.skip(browserName === "webkit" && width !== 390, "WebKit mobile matrix: 390×844 and 390×520");
      await page.setViewportSize({ width, height });
      await seedAwakeningUI(page, lang);
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      page.on("crash", () => errors.push("page crash"));
      await page.goto("/awakening");
      const next = page.locator("footer").getByRole("button", { name: a.continue, exact: true });
      const heading = page.getByRole("heading", { level: 1 });
      for (const question of QUESTIONS_CATALOG) {
        const title = (a.q as Record<string, { title: string }>)[question.id].title;
        await expect(heading).toHaveText(title);
        await expect(heading).toBeFocused();
        await footerFits(page);
        // Last inputs remain reachable even when the viewport is shorter than the scene + form.
        const controls = page.getByTestId("awakening-content").locator("input:enabled, textarea:enabled, button:enabled");
        if (await controls.count()) {
          const last = controls.last();
          await last.focus();
          // Textarea focus reveals its caret; scroll the full field into view before checking its border.
          await last.scrollIntoViewIfNeeded();
          await expect(last).toBeInViewport();
          await expect.poll(() => last.evaluate(el => el.getBoundingClientRect().bottom <= document.querySelector("footer")!.getBoundingClientRect().top + 1)).toBe(true);
          await page.keyboard.press("Tab");
          expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("BODY");
        }
        await expect(next).toBeEnabled();
        await next.click();
      }
      await expect(page.getByTestId("awakening-finale")).toBeVisible();
      const draft = await page.evaluate(() => JSON.parse(localStorage.getItem("ayra_registration_draft") || "{}"));
      expect(draft.onboarding.step).toBe(5);
      expect(draft.onboarding.answers.experience).toBe("1_2_years");
      expect(draft.onboarding.answers.markets).toEqual(["forex"]);
      expect(draft.onboarding.answers.mainProblem).toBe("discipline");
      expect(draft.onboarding.status).toBe("inProgress");
      expect(errors).toEqual([]);
    });
  }
}

for (const lang of ["ru", "en"] as const) {
  const a = (lang === "ru" ? ru : en).awakening;
  test(`UI-02 ${lang}: custom answers, skip, Back, keyboard and low-window finale`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 520 });
    await seedAwakeningUI(page, lang, 4);
    await page.goto("/awakening");
    const footer = page.locator("footer");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(a.q.tradingGoal.title);
    const guestBefore = await page.evaluate(() => localStorage.getItem("ayra_demo_v1"));
    const custom = "LongCustomAnswer".repeat(12);
    await page.getByTestId("awakening-content").locator("input").fill(custom);
    await page.getByRole("button", { name: a.addBtn, exact: true }).click();
    await expect(footer.getByRole("button", { name: a.skipQuestion, exact: true })).toHaveCount(0);
    const remove = page.getByRole("button", { name: a.wow.removeItem.replace("{item}", custom), exact: true });
    await remove.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const box = (await remove.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44); expect(box.height).toBeGreaterThanOrEqual(44);
    await remove.click();
    await expect(footer.getByRole("button", { name: a.skipQuestion, exact: true })).toBeVisible();
    await footer.getByRole("button", { name: a.back, exact: true }).focus();
    await page.keyboard.press("Tab");
    const next = footer.getByRole("button", { name: a.continue, exact: true });
    await expect(next).toBeFocused();
    expect(await next.evaluate(el => el.matches(":focus-visible"))).toBe(true);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(a.q.joinReason.title);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(a.q.tradingGoal.title);
    await footer.getByRole("button", { name: a.skipQuestion, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(a.q.joinReason.title);
    await footer.getByRole("button", { name: a.skipEntireStep, exact: true }).click();
    const finale = page.getByTestId("awakening-finale");
    const start = page.getByRole("button", { name: a.startBtn, exact: true });
    await expect(start).toBeVisible();
    expect(await finale.evaluate(el => getComputedStyle(el).overflowY)).toBe("auto");
    await finale.hover();
    await page.mouse.wheel(0, 500);
    await expect.poll(() => finale.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    await page.getByTestId("finale-nickname").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("finale-nickname")).toBeInViewport();
    await start.click();
    await expect(page).toHaveURL(url => url.pathname === "/verify-email");
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("ayra_registration_draft") || "{}").onboarding.status)).toBe("done");
    expect(await page.evaluate(() => localStorage.getItem("ayra_demo_v1"))).toBe(guestBefore);
  });
}

test("UI-02: required questions, live language switch, reload and read-only lease", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 520 });
  await seedAwakeningUI(page, "ru", 1, 0, true);
  await page.goto("/awakening");
  const next = page.locator("footer").getByRole("button", { name: ru.awakening.continue, exact: true });
  await expect(next).toBeDisabled();
  await expect(page.locator("footer").getByRole("button", { name: ru.awakening.skipQuestion, exact: true })).toHaveCount(0);
  await page.getByPlaceholder("A-Z a-z 0-9 _ . -").fill("UI_Tester");
  await next.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(ru.awakening.q.language_timezone.title);
  await page.locator("header").getByRole("button", { name: "EN", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(en.awakening.q.language_timezone.title);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(en.awakening.q.language_timezone.title);
  const second = await context.newPage();
  await second.goto("/awakening");
  await expect(second.locator("footer").getByRole("button", { name: en.awakening.continue, exact: true })).toBeDisabled();
  await footerFits(second);
  await second.close();
});
