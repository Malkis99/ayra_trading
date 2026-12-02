import { test, expect, type Page } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";

// PERF-05: the plan period showed the profile's raw IANA id ("Asia/Tbilisi"), and the trade editor the device's. Both
// show a localised name / UTC offset now. The plan days stay counted in the PROFILE's zone, whatever the device's is.

const day = "2026-12-01";
const IANA = /\b(Asia|America|Europe|Africa|Australia|Pacific)\/[A-Za-z_]+/;

async function seed(page: Page, lang: "ru" | "en", profileZone: string) {
  await page.clock.setFixedTime(new Date(`${day}T12:00:00Z`));
  await seedJournalV2(page, lang);
  await page.addInitScript((zone) => {
    if (sessionStorage.getItem("plan-zone")) return;
    sessionStorage.setItem("plan-zone", "1");
    const game = JSON.parse(localStorage.getItem("ayra_demo_v1")!);
    game.profile = { ...game.profile, timezone: zone };
    localStorage.setItem("ayra_demo_v1", JSON.stringify(game));
  }, profileZone);
}

for (const device of ["UTC", "Asia/Tbilisi", "America/New_York"]) test.describe(`device ${device}`, () => {
  test.use({ timezoneId: device, reducedMotion: "reduce" });
  for (const [profileZone, offset] of [["Asia/Tbilisi", "UTC+4"], ["America/New_York", "UTC−5"]] as const) {
    for (const [lang, width] of [["ru", 390], ["en", 1440]] as const) {
      test(`profile ${profileZone}, ${lang} ${width}: Dashboard and Plan show ${offset}, never the IANA id`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await seed(page, lang, profileZone);
        await page.goto("/journal?tab=dashboard");
        const progress = page.getByTestId("plan-progress");
        await expect(progress.getByTestId("plan-zone")).toHaveText(offset);
        await expect(progress).not.toContainText(IANA);
        await page.goto("/journal?tab=plan");
        await expect(page.getByTestId("plan-progress").getByTestId("plan-zone")).toHaveText(offset);
        await expect(page.getByTestId("plan-progress")).not.toContainText(IANA);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        // the stored profile zone is the IANA id, untouched
        expect(await page.evaluate(() => JSON.parse(localStorage.getItem("ayra_demo_v1")!).profile.timezone)).toBe(profileZone);
      });
    }
  }
});

test.describe("trade editor: the device's zone by name, not by id", () => {
  test.use({ timezoneId: "Asia/Tbilisi", reducedMotion: "reduce" });
  for (const [lang, d] of [["ru", ru], ["en", en]] as const) test(`${lang}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seed(page, lang, "America/New_York");
    await page.goto("/journal?tab=trades");
    await page.getByTestId("trades-table").getByText("EURUSD", { exact: true }).locator("visible=true").first().click();
    await page.getByTestId("trade-quick-view").getByRole("button", { name: d.journal.tradesTab.editTradeBtn, exact: true }).click();
    const drawer = page.getByTestId("add-trade-drawer");
    const prefix = d.journal.addTradeModal.editorTimeZone.split("{zone}")[0];
    const note = drawer.getByText(prefix, { exact: false });
    await expect(note).toContainText("UTC+4");
    await expect(note).not.toContainText(IANA);
    if (lang === "ru") await expect(note).toContainText("Грузия");
    else await expect(note).toContainText("Georgia");
  });
});
