import { test, expect } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";
import { timeZoneLabel } from "../lib/timezones";

test.use({ timezoneId: "Asia/Tokyo" });
for (const zone of ["America/New_York", "Asia/Tbilisi"]) {
  for (const [lang, width] of [
    ["ru", 390],
    ["en", 1440],
  ] as const) {
    test(`Reports PERF-05: ${zone}, ${lang}, profile dates survive filters and reload`, async ({
      page,
    }) => {
      const now = new Date("2026-11-01T12:00:00Z"),
        t = (lang === "ru" ? ru : en).journal.reports2;
      await page.clock.setFixedTime(now);
      await seedJournalV2(page, lang);
      await page.addInitScript((zone) => {
        if (sessionStorage.getItem("reports-perf05-seeded")) return;
        sessionStorage.setItem("reports-perf05-seeded", "1");
        const game = JSON.parse(localStorage.getItem("ayra_demo_v1")!);
        game.profile.timezone = zone;
        localStorage.setItem("ayra_demo_v1", JSON.stringify(game));
        const journal = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
        const base = journal.trades[0];
        // 03:30Z belongs to Oct 31 in NY; 05:30Z and 06:30Z are
        // the two occurrences of 01:30 on Nov 1. In Tbilisi all are Nov 1.
        journal.trades = ["03", "05", "06"].map((hour, i) => ({
          ...base,
          id: `zone-${i}`,
          instrument: `ZONE${i}`,
          pnlMoney: 100,
          rMultiple: 1,
          openedAt: `2026-11-01T${hour}:30:00Z`,
          closedAt: `2026-11-01T${hour}:30:00Z`,
        }));
        localStorage.setItem("ayra_journal_v1", JSON.stringify(journal));
      }, zone);
      await page.setViewportSize({ width, height: 1000 });
      await page.goto("/journal?tab=reports");
      const period = page.getByLabel(t.period, { exact: true });
      await period.selectOption("today");
      const expected = zone === "America/New_York" ? 2 : 3;
      await expect(page.getByTestId("reports-metric-net")).toContainText(`+${expected}.00 R`);
      await page.getByTestId("reports-methodology").locator("summary").click();
      const meta = page.getByTestId("reports-freshness");
      await expect(meta).toContainText(timeZoneLabel(zone, lang, now));
      await expect(meta).toContainText("2026-11-01 — 2026-11-01");
      await expect(meta).toContainText(`${t.matches}: ${expected}`);
      await expect(meta).not.toContainText(/(?:Asia|America|Europe)\/[A-Za-z_]+/);
      const before = await page.evaluate(() => localStorage.getItem("ayra_journal_v1"));
      await page.getByTestId("reports-more-filters").locator("[data-report-control]").click();
      await page.getByLabel(t.instrument, { exact: true }).selectOption("ZONE1");
      await expect(page.getByTestId("reports-metric-net")).toContainText("+1.00 R");
      await page.getByLabel(t.instrument, { exact: true }).selectOption("");
      await period.selectOption("custom");
      await page.getByLabel(t.from, { exact: true }).fill("2026-11-01");
      await page.getByLabel(t.to, { exact: true }).fill("2026-11-01");
      await expect(page.getByTestId("reports-metric-net")).toContainText(`+${expected}.00 R`);
      await page.reload();
      await page.getByLabel(t.period, { exact: true }).selectOption("today");
      await expect(page.getByTestId("reports-metric-net")).toContainText(`+${expected}.00 R`);
      expect(await page.evaluate(() => localStorage.getItem("ayra_journal_v1"))).toBe(before);
      expect(
        await page.evaluate(
          () => JSON.parse(localStorage.getItem("ayra_demo_v1")!).profile.timezone
        )
      ).toBe(zone);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      );
    });
  }
}
