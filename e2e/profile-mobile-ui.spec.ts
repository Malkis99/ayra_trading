import { expect, test, type Locator } from "@playwright/test";
import { seedStatistics } from "./helpers/profile-statistics";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";

async function fits(element: Locator) {
  await expect.poll(() => element.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
}

for (const lang of ["ru", "en"] as const) {
  for (const [width, height] of [[360,844],[390,844],[768,900],[1024,900],[1440,900],[390,520],[1440,520]]) {
    test(`Profile mobile UI ${lang} ${width}x${height}: aligned values, container grids and unchanged data`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await seedStatistics(page, lang);
      await page.addInitScript(() => {
        const state = JSON.parse(localStorage.getItem("ayra_demo_v1")!);
        state.name = "MaxLengthTraderName_1234";
        state.coins = 1234567890123;
        localStorage.setItem("ayra_demo_v1", JSON.stringify(state));
        const journal = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
        journal.trades[0].rMultiple = 1234567890123;
        localStorage.setItem("ayra_journal_v1", JSON.stringify(journal));
      });
      const errors: string[] = [];
      page.on("pageerror", error => errors.push(error.message));
      page.on("crash", () => errors.push("page crash"));
      await page.goto("/profile");
      const header = page.getByTestId("overview-header");
      await expect(header).toBeVisible();
      await expect(page.getByTestId("profile-nickname")).toHaveText("MaxLengthTraderName_1234");
      await page.evaluate(() => document.fonts.ready);
      const saved = await page.evaluate(() => ({ game: localStorage.getItem("ayra_demo_v1"), journal: localStorage.getItem("ayra_journal_v1") }));
      await fits(header);
      for (const value of [page.getByTestId("overview-coins"), page.getByTestId("profile-metric-r").locator("dd")]) {
        const lines = await value.evaluate(el => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return new Set(Array.from(range.getClientRects(), rect => rect.top)).size;
        });
        expect(lines, `Numeric value must fit on one line: ${await value.textContent()}`).toBe(1);
        expect(await value.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      }
      const social = ["followers", "following", "likes"].map(id => page.getByTestId(`social-${id}`));
      const boxes = await Promise.all(social.map(item => item.boundingBox()));
      expect(Math.max(...boxes.map(box => box!.y)) - Math.min(...boxes.map(box => box!.y))).toBeLessThan(1);
      const name = await page.getByTestId("profile-nickname").boundingBox();
      const settings = page.getByTestId("profile-settings"), gear = await settings.boundingBox();
      expect(gear!.x).toBeGreaterThanOrEqual(name!.x + name!.width);
      expect(gear!.y).toBeLessThan(name!.y + name!.height);
      expect(gear!.width).toBeGreaterThanOrEqual(44);
      expect(gear!.height).toBeGreaterThanOrEqual(44);
      await fits(page.getByTestId("overview-trader").getByTestId("profile-metric-r"));
      const stage = page.getByTestId("profile-stage");
      const stageText = (lang === "ru" ? ru : en).profile.stage;
      for (const label of [stageText.rotateLeft, stageText.resetView, stageText.rotateRight]) {
        const box = await stage.getByRole("button", { name: label, exact: true }).boundingBox();
        expect(box!.width).toBeGreaterThanOrEqual(44);
        expect(box!.height).toBeGreaterThanOrEqual(44);
      }
      const turn = stage.locator('[style*="rotateY"]').first();
      await stage.getByRole("button", { name: stageText.rotateRight, exact: true }).click();
      await expect(turn).toHaveAttribute("style", /rotateY\(45deg\)/);
      await stage.getByRole("button", { name: stageText.resetView, exact: true }).click();
      await expect(turn).toHaveAttribute("style", /rotateY\(0deg\)/);
      const original = await stage.boundingBox();
      await stage.evaluate(el => { (window as unknown as { retainedStage: Element }).retainedStage = el; });
      const tabs = page.getByTestId("profile-tabs").getByRole("tab");
      for (const [index, id] of ["overview", "stats", "wardrobe", "achievements", "coins"].entries()) {
        await tabs.nth(index).click();
        const panel = page.getByRole("tabpanel");
        await expect(panel).toHaveAttribute("id", `profile-panel-${id}`);
        await expect(tabs.nth(index)).toHaveAttribute("aria-selected", "true");
        await fits(panel);
        if (id === "stats") {
          await expect(page.getByTestId("profile-journal")).toHaveAttribute("data-state", "local");
          // Independent fixture arithmetic: large R replaces 2R; remaining known R is -.5+.75+1 = 1.25.
          await expect(page.getByTestId("profile-metric-r").locator("dd")).toHaveText("+1234567890124.25 R");
          await expect(page.getByTestId("profile-metric-process").locator("dd")).toHaveText("65/100");
        }
        if (id === "wardrobe") {
          const appearance = page.getByTestId("appearance-section");
          await fits(appearance);
          for (const control of await appearance.getByRole("button").all()) {
            const box = await control.boundingBox();
            expect(box!.height).toBeGreaterThanOrEqual(44);
          }
          const item = page.getByTestId("wardrobe-item");
          for (const card of await item.all()) await fits(card);
        }
        if (id === "achievements") {
          const cards = page.getByTestId("achievement-card");
          for (const card of await cards.all()) expect((await card.boundingBox())!.width).toBeGreaterThanOrEqual(200);
        }
        expect(await stage.evaluate(el => el === (window as unknown as { retainedStage: Element }).retainedStage)).toBe(true);
        if (width >= 1024) expect((await stage.boundingBox())!.y).toBeCloseTo(original!.y, 0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      }
      await tabs.first().click();
      await tabs.first().focus();
      await page.keyboard.press("ArrowRight");
      await expect(tabs.nth(1)).toBeFocused();
      await expect(page.getByRole("tabpanel")).toHaveAttribute("id", "profile-panel-stats");
      await tabs.first().click();
      await settings.focus();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Shift+Tab");
      await expect(settings).toBeFocused();
      expect(await settings.evaluate(el => el.matches(":focus-visible"))).toBe(true);
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("edit-profile")).toBeVisible();
      expect(await page.evaluate(() => ({ game: localStorage.getItem("ayra_demo_v1"), journal: localStorage.getItem("ayra_journal_v1") }))).toEqual(saved);
      expect(errors).toEqual([]);
    });
  }
}
