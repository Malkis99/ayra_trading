import { test, expect } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { seedJournalV2 } from "./helpers/journal-v2";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";

test.use({ timezoneId: "Asia/Tokyo" });
for (const lang of ["ru", "en"] as const) for (const width of [360, 390, 768, 1024, 1440]) {
  test(`J3-C ${lang} ${width}: historical statistics, period and Plan facts stay read-only`, async ({ page, context }) => {
    const d = lang === "ru" ? ru : en, t = d.profile.journalEvidence;
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message)); page.on("crash", () => errors.push("page crash"));
    await page.setViewportSize({ width, height: 900 });
    await page.clock.setFixedTime(new Date("2026-11-02T12:00:00Z"));
    await seedJournalV2(page, lang);
    await page.addInitScript(() => {
      if (sessionStorage.getItem("j3c-seeded")) return;
      sessionStorage.setItem("j3c-seeded", "1");
      const game = JSON.parse(localStorage.getItem("ayra_demo_v1")!); game.profile.timezone = "America/New_York";
      localStorage.setItem("ayra_demo_v1", JSON.stringify(game));
      const raw = JSON.parse(localStorage.getItem("ayra_journal_v1")!), base = raw.trades[0];
      const at = "2026-11-01T05:30:00Z", row = (id: string, extra = {}) => ({ ...base, id, openedAt: at, closedAt: "2026-11-01T07:00:00Z",
        processScore: undefined, ruleChecks: {}, rMultiple: undefined, mistakes: [], source: "import", verification: "imported", ...extra });
      raw.trades = [row("zero", { rMultiple: 0, pnlMoney: 0, result: "breakeven", processScore: 0 }), row("unknown", { accountId: "eur" }),
        row("open", { status: "open", closedAt: undefined }),
        row("old", { openedAt: "2001-01-01T00:00:00Z", closedAt: "2001-01-02T00:00:00Z", rMultiple: 5 }),
        row("future", { openedAt: "2027-01-01T00:00:00Z", rMultiple: 99 }), row("deleted", { deletedAt: at, rMultiple: 99 })];
      raw.plans = [{ date: "2026-11-01", bias: [], levels: [], events: [], checklist: [], limits: { maxTrades: 3 }, createdAt: at, updatedAt: at,
        review: { rating: 0, followedPlan: "yes", emotions: [] } }];
      localStorage.setItem("ayra_journal_v1", JSON.stringify(raw));
    });
    await page.goto("/profile");
    const overview = page.getByTestId("overview-trader");
    await expect(overview).toHaveAttribute("data-state", "local");
    await expect(overview).toHaveAttribute("data-period", "30d");
    await expect(overview.getByTestId("profile-metric-closed").locator("dd")).toHaveText("2");
    await expect(overview.getByTestId("profile-metric-r").locator("dd")).toHaveText("0.00 R");
    await expect(overview.getByTestId("profile-metric-r")).toContainText(lang === "ru" ? "1 из 2" : "1 of 2");
    await expect(overview.getByTestId("profile-metric-process").locator("dd")).toHaveText("0/100");
    await expect(overview.getByTestId("profile-metric-winrate").locator("dd")).toHaveText("50%");
    await expect(overview.getByTestId("profile-plan-facts")).not.toContainText("100%");
    const before = await page.evaluate(() => ({ journal: localStorage.getItem("ayra_journal_v1"), game: JSON.parse(localStorage.getItem("ayra_demo_v1")!) }));
    await overview.getByText(t.details, { exact: true }).focus(); await page.keyboard.press("Enter");
    await expect(overview.getByTestId("profile-opened")).toHaveText("3");
    await expect(overview.getByTestId("profile-activity-streak")).toHaveText("1");
    await expect(overview.getByText(t.distinction)).toBeVisible();
    await overview.getByText(t.details, { exact: true }).press("Enter");
    await page.getByRole("tab", { name: d.profile.tabsV3.stats, exact: true }).click();
    const panel = page.getByTestId("profile-journal"), periods = page.getByRole("group", { name: t.period });
    await expect(panel.getByTestId("profile-metric-closed").locator("dd")).toHaveText("2");
    await periods.getByRole("button", { name: d.profile.statsTab.periodSelector.all, exact: true }).click();
    await expect(panel).toHaveAttribute("data-period", "all");
    await expect(panel.getByTestId("profile-metric-closed").locator("dd")).toHaveText("3");
    await expect(panel.getByTestId("profile-metric-r").locator("dd")).toHaveText("+5.00 R");
    await periods.getByRole("button", { name: d.profile.statsTab.periodSelector.d30, exact: true }).click();
    await expect(panel.getByTestId("profile-metric-r").locator("dd")).toHaveText("0.00 R");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    if ((lang === "ru" && width === 390) || (lang === "en" && width === 1440)) {
      mkdirSync("docs/screenshots/j3c", { recursive: true });
      await panel.scrollIntoViewIfNeeded(); await page.screenshot({ path: `docs/screenshots/j3c/${lang}-${width}.png` });
      await context.setOffline(true); await expect(panel).toHaveAttribute("data-state", "local"); await context.setOffline(false);
      await page.reload(); await expect(panel.getByTestId("profile-metric-r").locator("dd")).toHaveText("0.00 R");
    }
    const after = await page.evaluate(() => ({ journal: localStorage.getItem("ayra_journal_v1"), game: JSON.parse(localStorage.getItem("ayra_demo_v1")!) }));
    expect(after.journal).toBe(before.journal);
    for (const key of ["xp", "coins", "achievements", "chronicle"]) expect(after.game[key]).toEqual(before.game[key]);
    expect(errors).toEqual([]);
  });
}
