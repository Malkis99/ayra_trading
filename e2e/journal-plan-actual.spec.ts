import { test, expect } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";
import { mkdirSync } from "node:fs";
test.use({ timezoneId: "Asia/Tokyo" });
for (const lang of ["ru", "en"] as const) for (const width of [360, 390, 768, 1024, 1440]) {
  test(`J3-B ${lang} ${width}: shared limits, opened-day evidence and read-only filters`, async ({ page, context }) => {
    const dict = lang === "ru" ? ru : en, t = dict.journal.planActual, r = dict.journal.reports2;
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("crash", () => errors.push("page crash"));
    await page.clock.setFixedTime(new Date("2026-11-02T12:00:00Z"));
    await seedJournalV2(page, lang);
    await page.addInitScript(() => {
      if (sessionStorage.getItem("j3b-seeded")) return;
      sessionStorage.setItem("j3b-seeded", "1");
      const game = JSON.parse(localStorage.getItem("ayra_demo_v1")!); game.profile.timezone = "America/New_York";
      localStorage.setItem("ayra_demo_v1", JSON.stringify(game));
      const journal = JSON.parse(localStorage.getItem("ayra_journal_v1")!), base = journal.trades[0];
      const row = (id: string, openedAt: string, extra = {}) => ({ ...base, id, openedAt, updatedAt: openedAt,
        closedAt: undefined, status: "open", pnlMoney: undefined, rMultiple: undefined, processScore: undefined, ruleChecks: {}, source: "import", verification: "imported", ...extra });
      journal.trades = [
        row("fold-usd", "2026-11-01T05:30:00Z", { processScore: 0 }),
        row("fold-eur", "2026-11-01T06:30:00Z", { accountId: "eur" }),
        row("future", "2026-11-03T12:00:00Z"), row("deleted", "2026-11-01T12:00:00Z", { deletedAt: "2026-11-01T13:00:00Z" }),
        row("imprecise", "2026-11-01"),
      ];
      journal.plans = [{ date: "2026-11-01", bias: [], levels: [], events: [], checklist: [{ key: "events_checked", done: false }],
        limits: { maxTrades: 1, maxRiskPerTrade: { type: "percent", value: 0.5 } }, planRevision: "synthetic-v2-after-entry",
        createdAt: "2026-11-01T08:00:00Z", updatedAt: "2026-11-01T09:00:00Z", firstSavedAt: "2026-11-01T08:00:00Z",
        review: { rating: 0, followedPlan: "yes", emotions: [], completedAt: "2026-11-02T10:00:00Z" } }];
      localStorage.setItem("ayra_journal_v1", JSON.stringify(journal));
    });
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/journal?tab=reports");
    await page.getByTestId("reports-section-process").click();
    const panel = page.getByTestId("reports-plan-actual"), day = panel.getByTestId("evidence-day-2026-11-01");
    await expect(panel).toHaveAttribute("data-state", "local");
    await expect(panel.locator("article")).toHaveCount(4);
    await expect(panel.getByTestId("evidence-summary-trades")).toContainText("2");
    await expect(panel.getByTestId("evidence-summary-trades")).toContainText(t.aboveLimit);
    await expect(panel.getByTestId("evidence-summary-timing")).toContainText(t.afterTrading);
    await expect(panel.getByTestId("evidence-summary-review")).toContainText(t.reviewEmpty);
    const details = panel.getByTestId("evidence-details");
    await expect(details).not.toHaveAttribute("open", "");
    await details.locator(":scope > summary").focus(); await page.keyboard.press("Enter");
    await expect(details).toHaveAttribute("open", "");
    for (const group of ["plan", "prep", "risk", "review"])
      await panel.getByTestId(`evidence-group-${group}`).locator(":scope > summary").click();
    await expect(day.getByTestId("evidence-opens").locator("dd").first()).toHaveText("2");
    await expect(day.getByTestId("evidence-score").locator("dd").first()).toHaveText("0");
    await expect(day.getByTestId("evidence-review").locator("dd").first()).toHaveText(t.yes);
    await expect(day.getByTestId("evidence-fields").locator("dd").first()).toHaveText("0/6");
    await expect(day.getByTestId("evidence-assessment").locator("dd").first()).toHaveText(t.unknown);
    await expect(day.getByTestId("evidence-risk").locator("dd").first()).toHaveText(t.unknown);
    await expect(day.getByTestId("evidence-historical").locator("dd").first()).toHaveText(t.unknown);
    const records = await page.evaluate(() => localStorage.getItem("ayra_journal_v1"));
    const wealth = () => page.evaluate(() => { const g = JSON.parse(localStorage.getItem("ayra_demo_v1")!); return { xp: g.xp, coins: g.coins, achievements: g.achievements, chronicle: g.chronicle }; });
    const before = await wealth();
    const picker = page.getByTestId("reports-account-picker"), trigger = picker.locator("[data-report-control]");
    await trigger.click(); await picker.getByRole("checkbox", { name: "Main USD · USD", exact: true }).check(); await trigger.press("Escape");
    await expect(day.getByTestId("evidence-opens").locator("dd").first()).toHaveText("1");
    await expect(day.getByTestId("evidence-current")).toContainText(t.within);
    await expect(day.getByTestId("evidence-owner").locator("dd")).toHaveText("2");
    await expect(day.getByTestId("evidence-owner-comparison")).toContainText(t.exceeded);
    await panel.getByTestId("evidence-calculation").locator(":scope > summary").click();
    await expect(day.getByText("trade:fold-usd", { exact: true })).toBeVisible(); await expect(day).toContainText("synthetic-v2-after-entry");
    for (const id of ["future", "deleted", "imprecise"]) await expect(panel).not.toContainText(`trade:${id}`);
    if ((lang === "ru" || lang === "en") && (width === 390 || width === 1440)) {
      mkdirSync("docs/screenshots/j3b", { recursive: true });
      await details.locator(":scope > summary").press("Escape");
      await expect(details).not.toHaveAttribute("open", "");
      await panel.evaluate(el => el.scrollIntoView({ block: "start" }));
      await page.screenshot({ path: `docs/screenshots/j3b/${lang}-${width}.png`, fullPage: true });
      await context.setOffline(true); await expect(panel).toHaveAttribute("data-state", "local");
      await expect(panel.getByTestId("evidence-summary-trades")).toContainText(t.aboveLimit); await context.setOffline(false);
      await page.reload(); await page.getByTestId("reports-section-process").click(); await expect(panel).toHaveAttribute("data-state", "local");
    }
    await page.emulateMedia({ colorScheme: "light" });
    await expect(panel.locator("article")).toHaveCount(4);
    expect(await page.evaluate(() => localStorage.getItem("ayra_journal_v1"))).toBe(records);
    if ((lang === "ru" && width === 390) || (lang === "en" && width === 1440)) {
      // Synthetic state changes exercise filled, plan-only, multi-day and empty UI without touching real records.
      const filledRecords = await page.evaluate(() => {
        const raw = JSON.parse(localStorage.getItem("ayra_journal_v1")!), p = raw.plans[0];
        p.firstSavedAt = "2026-11-01T04:05:00Z"; p.prepConfirmedAt = "2026-11-01T04:10:00Z";
        p.limits.maxTrades = 3; p.checklist[0].done = true;
        p.review = { rating: 4, followedPlan: "yes", followedPlanConfirmedAt: "2026-11-01T23:00:00Z", emotions: ["calm"],
          whatWorked: "Synthetic observation", whatToImprove: "Synthetic observation", lesson: "Synthetic observation", completedAt: "2026-11-01T23:00:00Z" };
        raw.plans.push({ ...p, date: "2026-10-31", firstSavedAt: undefined, prepConfirmedAt: undefined, checklist: [], review: undefined, limits: { maxTrades: 0 } });
        const saved = JSON.stringify(raw); localStorage.setItem("ayra_journal_v1", saved); window.dispatchEvent(new StorageEvent("storage", { key: null })); return saved;
      });
      await expect(panel.getByTestId("evidence-summary-trades")).toContainText(t.inLimit);
      await expect(panel.getByTestId("evidence-summary-prep")).toContainText(t.prepared);
      await expect(panel.getByTestId("evidence-summary-review")).toContainText(t.reviewFilled);
      await expect(panel.getByTestId("evidence-summary-review").getByRole("progressbar")).toHaveAttribute("aria-valuenow", "6");
      await panel.evaluate(el => el.scrollIntoView({ block: "start" }));
      await page.screenshot({ path: `docs/screenshots/j3b/${lang}-${width}-filled.png`, fullPage: true });
      await panel.getByLabel(t.day).selectOption("2026-10-31");
      await expect(panel.getByTestId("evidence-summary-trades")).toContainText(t.inLimit);
      await expect(panel.getByTestId("evidence-summary-timing")).toContainText(t.noOpens);
      await expect(panel.getByTestId("evidence-summary-review")).toContainText(t.notConfirmed);
      expect(await page.evaluate(() => localStorage.getItem("ayra_journal_v1"))).toBe(filledRecords);
      const emptyRecords = await page.evaluate(() => {
        const raw = JSON.parse(localStorage.getItem("ayra_journal_v1")!); raw.trades = []; raw.plans = [];
        const saved = JSON.stringify(raw); localStorage.setItem("ayra_journal_v1", saved); window.dispatchEvent(new StorageEvent("storage", { key: null })); return saved;
      });
      await expect(panel).toContainText(t.empty);
      await expect(panel.locator("article")).toHaveCount(0);
      expect(await page.evaluate(() => localStorage.getItem("ayra_journal_v1"))).toBe(emptyRecords);
      await panel.evaluate(el => el.scrollIntoView({ block: "start" }));
      await page.screenshot({ path: `docs/screenshots/j3b/${lang}-${width}-empty.png`, fullPage: true });
      expect(await wealth()).toEqual(before);
    }
    expect(await wealth()).toEqual(before);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}
