import { test, expect } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";
test.use({ timezoneId: "Asia/Tokyo" });
for (const [lang, width] of [
  ["ru", 390],
  ["en", 1440],
] as const) {
  test(`J3-A ${lang}: legacy/import/open evidence is read-only across reload and reconnect`, async ({
    page,
    context,
  }) => {
    const d = lang === "ru" ? ru : en,
      t = d.journal.planIdentity,
      presentation = d.journal.planPresentation;
    await page.clock.setFixedTime(new Date("2026-12-02T03:00:00Z"));
    await seedJournalV2(page, lang);
    await page.addInitScript(() => {
      if (sessionStorage.getItem("j3a")) return;
      sessionStorage.setItem("j3a", "1");
      const game = JSON.parse(localStorage.getItem("ayra_demo_v1")!);
      game.profile.timezone = "America/New_York";
      localStorage.setItem("ayra_demo_v1", JSON.stringify(game));
      const raw = JSON.parse(localStorage.getItem("ayra_journal_v1")!),
        base = raw.trades[0];
      const row = (id: string, openedAt: string, extra = {}) => ({
        ...base,
        id,
        openedAt,
        createdAt: openedAt,
        updatedAt: openedAt,
        processScore: undefined,
        ruleChecks: {},
        source: "import",
        verification: "imported",
        ...extra,
      });
      raw.trades = [
        row("open_import", "2026-12-02T02:00:00Z", {
          status: "open",
          closedAt: undefined,
          pnlMoney: undefined,
          rMultiple: undefined,
        }),
        row("eur", "2026-12-01T10:00:00Z", { accountId: "eur", closedAt: "2026-12-03T00:00:00Z" }),
        row("future", "2026-12-02T04:00:00Z"),
        row("deleted", "2026-12-02T02:00:00Z", { deletedAt: "2026-12-02T02:30:00Z" }),
        row("imprecise", "2026-12-01"),
      ];
      raw.plans = [
        {
          date: "2026-12-01",
          bias: [],
          levels: [],
          events: [],
          checklist: [],
          limits: { maxTrades: 3 },
          createdAt: "2026-12-01T08:00:00Z",
          updatedAt: "2026-12-01T09:00:00Z",
          review: {
            rating: 0,
            followedPlan: "yes",
            emotions: [],
            completedAt: "2026-12-02T03:00:00Z",
          },
          futureMetadata: { keep: true },
        },
      ];
      localStorage.setItem("ayra_journal_v1", JSON.stringify(raw));
    });
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/journal?tab=plan");
    const card = page.getByTestId("plan-progress");
    await expect(card).toContainText("1 / 1");
    const wealth = () =>
      page.evaluate(() => {
        const g = JSON.parse(localStorage.getItem("ayra_demo_v1")!);
        return { xp: g.xp, coins: g.coins, achievements: g.achievements };
      });
    await expect.poll(async () => typeof (await wealth()).xp).toBe("number");
    const baseline = await wealth(),
      records = await page.evaluate(() => localStorage.getItem("ayra_journal_v1"));
    const check = async () => {
      // A recorded completion action is not proof of preparation, filled Review or historical compliance.
      const metric = (label: string) => card.getByText(label, { exact: true }).locator("..").locator("dd");
      await expect(metric(presentation.review)).toHaveText("1");
      await expect(metric(presentation.preparation)).toHaveText("0");
      await expect(metric(presentation.unknownHistory)).toHaveText("1");
      await card.getByText(t.details, { exact: true }).click();
      await expect(card.getByText("2 / 3", { exact: true })).toBeVisible();
      await expect(card.getByText(t.riskUnknown, { exact: true })).toBeVisible();
      await expect(card.getByText(t.selfAssessment, { exact: true }).locator("..")).toContainText(
        t.unknown
      );
      await expect(card.getByText(t.reviewFields, { exact: true }).locator("..")).toContainText(
        "0/6"
      );
      await card.getByText(t.provenance, { exact: true }).click();
      await expect(card.getByText("trade:open_import", { exact: true })).toBeVisible();
      await expect(card.getByText("trade:eur", { exact: true })).toBeVisible();
      for (const excluded of ["future", "deleted", "imprecise"])
        await expect(card.getByText(`trade:${excluded}`, { exact: true })).toHaveCount(0);
      expect(await wealth()).toEqual(baseline);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      );
    };
    await check();
    await context.setOffline(true);
    await card.getByText(t.details, { exact: true }).click();
    await card.getByText(t.details, { exact: true }).click();
    await expect(card.getByText("2 / 3", { exact: true })).toBeVisible();
    expect(await wealth()).toEqual(baseline);
    await context.setOffline(false);
    await page.reload();
    await check();
    expect(await page.evaluate(() => localStorage.getItem("ayra_journal_v1"))).toBe(records);
    expect(await wealth()).toEqual(baseline);
  });
}
