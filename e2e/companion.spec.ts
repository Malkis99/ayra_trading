import { expect, test, type Page } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { companionEn, companionRu } from "../lib/companion/messages";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";

const SHOTS = process.env.COMPANION_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
/** Wednesday 14:00 in Tbilisi: the market is open, there is no plan for the day. */
const NOW = new Date("2026-12-02T10:00:00Z");

async function open(page: Page, lang: "ru" | "en", width: number, path = "/") {
  await page.setViewportSize({ width, height: width < 768 ? 800 : 900 });
  await page.clock.install({ time: NOW });
  await seedJournalV2(page, lang);
  await page.addInitScript(() => {
    if (sessionStorage.getItem("companion-seeded")) return;
    sessionStorage.setItem("companion-seeded", "1");
    const raw = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
    raw.accounts = raw.accounts.slice(0, 1);
    raw.trades = raw.trades.filter((t: { accountId: string }) => t.accountId === "usd");
    raw.strategies[0].rules = [{ id: "sweep", group: "entry", text: "Sweep + FVG", weight: "required" }];
    raw.strategies[0].riskLimit = { type: "percent", value: 1 };
    localStorage.setItem("ayra_journal_v1", JSON.stringify(raw));
  });
  await page.goto(path);
}

for (const lang of ["ru", "en"] as const) for (const width of [360, 1440]) {
  const t = lang === "ru" ? companionRu : companionEn;
  test(`Companion ${lang} ${width}: greets once, shows the person, keeps a chosen look and a reminder`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await open(page, lang, width);
    await expect(page.getByTestId("companion-open")).toBeVisible();
    await page.clock.runFor(6000);
    const bubble = page.getByTestId("companion-bubble");
    const panel = page.getByTestId("companion-panel");
    if (width < 768) {
      // nothing covers the page on a phone: a dot, and the words when the person opens it
      await expect(page.getByTestId("companion-dot")).toBeVisible();
      await expect(bubble).toHaveCount(0);
    } else {
      await expect(bubble).toHaveAttribute("data-nudge", "hello");
      await expect(bubble).toContainText("JournalTester");
    }
    await fits(page);
    await shot(page, `hello-${lang}-${width}`);
    if (width < 768) await page.getByTestId("companion-open").click();
    else await bubble.getByRole("button", { name: t.actions.panel }).click();
    await expect(panel).toContainText(t.skins.fox);
    await expect(panel.getByTestId("companion-person")).toContainText("JournalTester");
    await expect(panel.getByTestId("companion-person")).toHaveAttribute("href", "/profile");
    await expect(panel.getByTestId("companion-today").locator('[data-nudge="plan"]')).toBeVisible();
    await shot(page, `now-${lang}-${width}`);

    await panel.getByRole("tab", { name: t.tabs.look, exact: true }).click();
    await panel.getByTestId("companion-skin-owl").click();
    await panel.getByTestId("companion-color-blue").click();
    await expect(panel.getByTestId("companion-wear-crown")).toBeDisabled();
    await panel.getByTestId("companion-name").fill("Neo");
    await panel.getByTestId("companion-name").press("Enter");
    await expect(panel.getByRole("heading", { level: 2 })).toHaveText("Neo");
    await shot(page, `look-${lang}-${width}`);

    await panel.getByRole("tab", { name: t.tabs.reminders, exact: true }).click();
    await panel.getByTestId("companion-reminder-text").fill("Drink water");
    await panel.getByTestId("companion-reminder-time").fill("13:30");
    await panel.getByTestId("companion-reminder-add").click();
    await expect(panel.getByTestId("companion-reminder")).toContainText("Drink water");
    await shot(page, `reminders-${lang}-${width}`);
    await panel.getByRole("tab", { name: t.tabs.settings, exact: true }).click();
    await shot(page, `settings-${lang}-${width}`);
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);

    // the greeting never comes again; the due reminder does, and one press closes it for the day
    await page.reload();
    await expect(page.getByTestId("companion-open").getByTestId("companion-figure")).toHaveAttribute("data-skin", "owl");
    await page.clock.runFor(6000);
    await expect(bubble).toHaveAttribute("data-nudge", "reminder");
    await bubble.getByRole("button", { name: t.actions.done }).click();
    await expect(bubble).toHaveCount(0);
    await page.reload();
    await page.clock.runFor(6000);
    await expect(page.getByTestId("companion-open")).toBeVisible();
    await expect(page.locator('[data-testid="companion-bubble"][data-nudge="reminder"]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test(`Companion ${lang} ${width}: before a trade compares with own rules, prefills the form, records a skip`, async ({ page }) => {
    await open(page, lang, width);
    await page.getByTestId("companion-open").click();
    const panel = page.getByTestId("companion-panel");
    await panel.getByRole("tab", { name: t.tabs.gate, exact: true }).click();
    await expect(panel.getByTestId("companion-gate-result")).toHaveCount(0);
    await panel.getByRole("combobox", { name: t.gate.strategy }).or(panel.getByRole("button", { name: t.gate.strategy })).first().click();
    await page.getByRole("option", { name: "Test Strategy" }).click();
    await panel.getByTestId("companion-gate-instrument").fill("eurusd");
    for (const [key, value] of [["entry", "1,1"], ["stop", "1.09"], ["target", "1.13"], ["risk", "2"]]) await panel.getByTestId(`companion-gate-${key}`).fill(value);
    const result = panel.getByTestId("companion-gate-result");
    await expect(result).toHaveAttribute("data-fits", "false");
    await expect(result.locator('[data-state="no"]')).toHaveCount(3); // risk, the required condition, calm
    await result.scrollIntoViewIfNeeded();
    await shot(page, `gate-no-${lang}-${width}`);
    await panel.getByTestId("companion-gate-risk").fill("0.5");
    await panel.getByLabel("Sweep + FVG").check();
    await panel.getByLabel(t.gate.calmTick).check();
    await expect(result).toHaveAttribute("data-fits", "true");
    await result.scrollIntoViewIfNeeded();
    await shot(page, `gate-ok-${lang}-${width}`);
    await result.getByRole("button", { name: t.gate.skip }).click();
    await expect(panel).toHaveCount(0);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!).noTrades);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ accountId: "usd", instrument: "EURUSD", reason: "other" });

    await page.getByTestId("companion-open").click();
    await panel.getByRole("tab", { name: t.tabs.gate, exact: true }).click();
    await panel.getByTestId("companion-gate-instrument").fill("GBPUSD");
    await panel.getByTestId("companion-gate-entry").fill("1.25");
    await panel.getByRole("button", { name: t.gate.record }).click();
    const form = page.getByRole("dialog");
    await expect(form).toBeVisible();
    await expect.poll(() => form.locator("input").evaluateAll((els) => els.map((e) => (e as HTMLInputElement).value))).toContain("GBPUSD");
  });

  test(`Companion ${lang} ${width}: stands on the profile stage and changes in the wardrobe`, async ({ page }) => {
    const d = lang === "ru" ? ru : en;
    await open(page, lang, width, "/profile");
    const stage = page.getByTestId("stage-companion");
    await expect(stage).toBeVisible();
    await expect(page.getByTestId("companion-open")).toHaveCount(0);
    const inside = await page.evaluate(() => { const a = document.querySelector('[data-testid="stage-companion"]')!.getBoundingClientRect(), b = document.querySelector('[data-testid="profile-stage"]')!.getBoundingClientRect(); return a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom; });
    expect(inside).toBe(true);
    await shot(page, `profile-${lang}-${width}`);
    await page.getByRole("tab", { name: d.profile.tabsV3.wardrobe, exact: true }).click();
    const section = page.getByTestId("companion-section");
    await section.getByTestId("companion-skin-octo").click();
    await section.getByTestId("companion-color-rose").click();
    await expect(stage.getByTestId("companion-figure")).toHaveAttribute("data-skin", "octo");
    await section.getByTestId("companion-skin-octo").scrollIntoViewIfNeeded();
    await shot(page, `wardrobe-${lang}-${width}`);
    await stage.click();
    await expect(page.getByTestId("companion-panel")).toBeVisible();
    await fits(page);
  });
}

test("Companion: a soft remark leaves as soon as the person works with the page, and a window stops the figure", async ({ page }) => {
  await open(page, "en", 1440);
  await expect(page.getByTestId("companion-open")).toBeVisible();
  await page.clock.runFor(6000);
  await expect(page.getByTestId("companion-bubble")).toBeVisible();
  await page.mouse.click(700, 60);
  await expect(page.getByTestId("companion-bubble")).toHaveCount(0);
  await page.getByTestId("companion-open").click();
  await expect.poll(() => page.evaluate(() => document.querySelector('[data-testid="companion-open"] svg')!.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length)).toBe(0);
});

test("Companion: silent in focus mode, absent on sign-in and legal pages, off by one switch", async ({ page }) => {
  await open(page, "en", 1440);
  await expect(page.getByTestId("companion-open")).toBeVisible();
  await page.getByRole("button", { name: en.nav.focusMode, exact: true }).click();
  await page.clock.runFor(70_000);
  await expect(page.getByTestId("companion-bubble")).toHaveCount(0);
  await page.getByTestId("companion-open").click();
  const panel = page.getByTestId("companion-panel");
  await panel.getByRole("tab", { name: companionEn.tabs.settings, exact: true }).click();
  await panel.getByRole("switch", { name: companionEn.settings.on }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("companion-dock")).toHaveCount(0);
  await page.goto("/legal/terms");
  await expect(page.locator("main")).toBeVisible();
  await expect(page.getByTestId("companion-dock")).toHaveCount(0);
  await page.goto("/profile");
  await page.getByTestId("stage-companion").click(); // still reachable, so it can be switched on again
  await expect(panel).toBeVisible();
});
