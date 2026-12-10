import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { seedJournalV2 } from "./helpers/journal-v2";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";

const ids = ["overview", "stats", "wardrobe", "achievements", "coins"] as const;

for (const lang of ["ru", "en"] as const) for (const width of [360, 390, 768, 1024, 1440]) {
  test(`Profile layout ${lang} ${width}: all five tabs, stable original stage, keyboard and read-only view`, async ({ page }) => {
    const t = (lang === "ru" ? ru : en).profile.tabsV3;
    await page.setViewportSize({ width, height: 900 });
    await seedJournalV2(page, lang);
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("crash", () => errors.push("crash"));
    await page.goto("/profile");
    const stage = page.getByTestId("profile-stage"), tabs = page.getByTestId("profile-tabs");
    await expect(stage.locator("[data-character]")).toHaveCount(2);
    await expect(page.getByTestId("overview-header")).toBeVisible();
    const saved = await page.evaluate(() => ({ game: localStorage.getItem("ayra_demo_v1"), journal: localStorage.getItem("ayra_journal_v1") }));
    const original = await stage.boundingBox();
    await stage.evaluate(el => { (window as unknown as { profileStageNode: Element }).profileStageNode = el; });
    for (const id of ids) {
      await tabs.getByRole("tab", { name: t[id], exact: true }).click();
      await expect(page.getByRole("tabpanel")).toHaveAttribute("id", `profile-panel-${id}`);
      await expect(tabs.getByRole("tab", { selected: true })).toHaveText(t[id]);
      expect(await stage.evaluate(el => el === (window as unknown as { profileStageNode: Element }).profileStageNode)).toBe(true);
      const box = await stage.boundingBox();
      expect(box!.width).toBeCloseTo(original!.width, 0);
      expect(box!.height).toBeCloseTo(original!.height, 0);
      if (width >= 1024) { expect(box!.x).toBeCloseTo(original!.x, 0); expect(box!.y).toBeCloseTo(original!.y, 0); }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(await page.locator('main').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    }
    // Existing roving-tab pattern remains operational in a narrower right column.
    await tabs.getByRole("tab", { name: t.overview, exact: true }).click();
    await tabs.getByRole("tab", { name: t.overview, exact: true }).press("ArrowRight");
    await expect(page.getByRole("tabpanel")).toHaveAttribute("id", "profile-panel-stats");
    await expect(tabs.getByRole("tab", { name: t.stats, exact: true })).toBeFocused();
    const scrollTarget = width >= 1024 ? page.getByTestId("profile-content-scroll") : page.locator("main");
    if ((lang === "ru" && width === 1440) || (lang === "en" && width === 360)) {
      await page.evaluate(() => { (document.activeElement as HTMLElement)?.blur(); return document.fonts.ready.then(() => {}); });
      await scrollTarget.evaluate(el => { el.scrollTop = 0; });
      await expect.poll(() => scrollTarget.evaluate(el => el.scrollTop)).toBe(0);
      mkdirSync("docs/screenshots/profile2-layout", { recursive: true });
      await page.screenshot({ path: `docs/screenshots/profile2-layout/${lang}-${width}-after.png` });
    }
    await page.getByRole("tabpanel").focus();
    await page.keyboard.press("PageDown");
    await expect.poll(() => scrollTarget.evaluate(el => el.scrollTop)).toBeGreaterThan(50);
    if (width >= 1024) {
      expect((await stage.boundingBox())!.y).toBeCloseTo(original!.y, 0);
      expect(await page.locator("main").evaluate(el => el.scrollTop)).toBe(0);
    }
    const after = await page.evaluate(() => ({ game: localStorage.getItem("ayra_demo_v1"), journal: localStorage.getItem("ayra_journal_v1") }));
    expect(after).toEqual(saved);
    expect(errors).toEqual([]);
  });
}

for (const width of [390, 1440]) test(`Profile ${width}: restores tab positions, Back/Forward and reload`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await seedJournalV2(page, "ru");
  await page.goto("/profile?tab=stats");
  await expect(page.getByRole("heading", { name: "Статистика", exact: true })).toBeVisible();
  const pane = width >= 1024 ? page.getByTestId("profile-content-scroll") : page.locator("main");
  await page.getByTestId("statistics-progress").locator("summary").click();
  await pane.evaluate(el => { el.scrollTop = 600; });
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem(`ayra.profile.scroll.v1:guest:${innerWidth >= 1024 ? 'desktop' : 'mobile'}:stats`))).toBe("600");
  await page.getByRole("tab", { name: "Монеты", exact: true }).click();
  await expect(page.getByRole("tabpanel")).toHaveAttribute("id", "profile-panel-coins");
  await page.goBack();
  await expect(page.getByRole("tabpanel")).toHaveAttribute("id", "profile-panel-stats");
  await page.getByTestId("statistics-progress").evaluate(el => { (el as HTMLDetailsElement).open = true; });
  await expect.poll(() => pane.evaluate(el => el.scrollTop)).toBe(600);
  await page.reload();
  await expect(page.getByRole("tabpanel")).toHaveAttribute("id", "profile-panel-stats");
  await page.getByTestId("statistics-progress").evaluate(el => { (el as HTMLDetailsElement).open = true; });
  await expect.poll(() => pane.evaluate(el => el.scrollTop)).toBe(600);
  await page.goForward();
  await expect(page.getByRole("tabpanel")).toHaveAttribute("id", "profile-panel-coins");
  await page.getByRole("tab", { name: "Статистика", exact: true }).click();
  await page.getByTestId("statistics-progress").evaluate(el => { (el as HTMLDetailsElement).open = true; });
  await expect.poll(() => pane.evaluate(el => el.scrollTop)).toBe(600);
});

test("Profile resize: desktop panes and mobile flow keep separate positions; stage controls remain reachable", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedJournalV2(page, "en");
  await page.goto("/profile?tab=stats");
  await expect(page.getByRole("tabpanel")).toHaveAttribute("id", "profile-panel-stats");
  const content = page.getByTestId("profile-content-scroll"), aside = page.locator("main aside");
  const desktopKey = "ayra.profile.scroll.v1:guest:desktop:stats";
  const mobileKey = "ayra.profile.scroll.v1:guest:mobile:stats";
  await page.getByTestId("statistics-progress").locator("summary").click();
  await content.evaluate(el => { el.scrollTop = 600; });
  await expect.poll(() => page.evaluate(key => sessionStorage.getItem(key), desktopKey)).toBe("600");
  await aside.evaluate(el => { el.scrollTop = 30; });
  await expect.poll(() => aside.evaluate(el => el.scrollTop)).toBe(30);
  await page.getByRole("tab", { name: "Coins", exact: true }).click();
  // Complete the App Router visit before clicking back; click() alone does not await route commit.
  await expect(page.getByRole("tabpanel")).toHaveAttribute("id", "profile-panel-coins");
  await expect.poll(() => aside.evaluate(el => el.scrollTop)).toBe(30);
  await page.getByRole("tab", { name: "Statistics", exact: true }).click();
  await expect(page.getByRole("tabpanel")).toHaveAttribute("id", "profile-panel-stats");
  await page.getByTestId("statistics-progress").evaluate(el => { (el as HTMLDetailsElement).open = true; });
  await expect.poll(() => content.evaluate(el => el.scrollTop)).toBe(600);
  await page.setViewportSize({ width: 390, height: 900 });
  await expect.poll(() => content.evaluate(el => getComputedStyle(el).overflowY)).toBe("visible");
  await expect.poll(() => page.evaluate(key => sessionStorage.getItem(key), desktopKey)).toBe("600");
  await page.locator("main").evaluate(el => { el.scrollTop = 300; });
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("ayra.profile.scroll.v1:guest:mobile:stats"))).toBe("300");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByTestId("statistics-progress").evaluate(el => { (el as HTMLDetailsElement).open = true; });
  await expect.poll(() => content.evaluate(el => el.scrollTop)).toBe(600);
  await expect.poll(() => page.evaluate(key => sessionStorage.getItem(key), desktopKey)).toBe("600");
  await expect.poll(() => page.evaluate(key => sessionStorage.getItem(key), mobileKey)).toBe("300");
  await expect.poll(() => aside.evaluate(el => el.scrollTop)).toBe(30);
  await expect.poll(() => page.locator("main").evaluate(el => el.scrollTop)).toBe(0);
});
