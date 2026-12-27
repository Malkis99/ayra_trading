import { expect, test, type Locator, type Page } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { companionEn, companionRu } from "../lib/companion/messages";
import { moreEn, moreRu } from "../lib/companion/more-messages";
import { windowEn, windowRu } from "../lib/companion/window-messages";
import { dayEn, dayRu } from "../lib/journal/day-messages";
import { insightEn, insightRu } from "../lib/companion/insight-messages";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";

const SHOTS = process.env.COMPANION_SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
/** Opens a tool of the window from its «Tools» page. */
const tool = async (panel: Locator, id: string) => { await panel.locator("#companion-tab-tools").click(); await panel.locator(`[data-tool="${id}"]`).click(); };
/** The clock of the page is ours, so walks and flights need small steps of it. */
const pass = async (page: Page, ms: number) => { for (let i = 0; i < ms; i += 100) await page.clock.runFor(100); };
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
  const t = lang === "ru" ? companionRu : companionEn, w = lang === "ru" ? windowRu : windowEn;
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

    await panel.getByTestId("companion-settings-open").click();
    await panel.getByTestId("companion-skin-owl").click();
    await panel.getByTestId("companion-color-blue").click();
    await expect(panel.getByTestId("companion-wear-crown")).toBeDisabled();
    await panel.getByTestId("companion-name").fill("Neo");
    await panel.getByTestId("companion-name").press("Enter");
    await expect(panel.getByRole("heading", { level: 2 })).toHaveText("Neo");
    await shot(page, `look-${lang}-${width}`);

    await tool(panel, "reminders");
    await panel.getByTestId("companion-reminder-text").fill("Drink water");
    await panel.getByTestId("companion-reminder-time").fill("13:30");
    await panel.getByTestId("companion-reminder-add").click();
    await expect(panel.getByTestId("companion-reminder")).toContainText("Drink water");
    await shot(page, `reminders-${lang}-${width}`);
    await panel.getByTestId("companion-settings-open").click();
    await panel.locator('[data-section="settings"]').click();
    await expect(panel.getByTestId("companion-settings")).toBeVisible();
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
    await tool(panel, "gate");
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
    await tool(panel, "gate");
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
  await page.getByRole("button", { name: en.home.quickActions.addTrade }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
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
  await panel.getByTestId("companion-settings-open").click();
  const off = panel.getByTestId("companion-off");
  await off.getByRole("button", { name: moreEn.off.button }).click();
  await off.getByRole("button", { name: moreEn.off.sure }).click();
  const nothing = async () => { for (const id of ["companion-panel", "companion-dock", "companion-handle", "companion-bubble"]) await expect(page.getByTestId(id), id).toHaveCount(0); };
  await nothing();
  await page.reload();
  await page.clock.runFor(70_000);
  await nothing();
  await page.goto("/legal/terms");
  await expect(page.locator("main")).toBeVisible();
  await expect(page.getByTestId("companion-dock")).toHaveCount(0);
  await page.goto("/profile");
  await expect(page.locator("main")).toBeVisible();
  await expect(page.getByTestId("stage-companion")).toHaveCount(0);
  // the way back is in the settings of the site
  await page.goto("/settings/interface");
  await page.getByTestId("companion-settings-card").getByRole("switch", { name: moreEn.off.label }).click();
  await expect(page.getByTestId("companion-open")).toBeVisible();
});

for (const lang of ["ru", "en"] as const) for (const width of [360, 1440]) {
  const w = lang === "ru" ? windowRu : windowEn;
  test(`Companion window ${lang} ${width}: every page and tool works and fits, nothing is lost after a reload`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await open(page, lang, width);
    await page.getByTestId("companion-open").click();
    const panel = page.getByTestId("companion-panel");
    for (const id of ["market", "diary", "calendar", "tools", "guide", "now"] as const) {
      const tab = panel.getByRole("tab", { name: w.pages[id], exact: true });
      await tab.click();
      await expect(tab).toHaveAttribute("aria-selected", "true");
      expect(await panel.evaluate((el) => Array.from(el.querySelectorAll("*")).filter((x) => { const r = x.getBoundingClientRect(), b = el.getBoundingClientRect(); return r.width > 0 && !x.closest('[aria-hidden="true"]') && r.right > b.right + 1; }).length), `${id} fits`).toBe(0);
      await shot(page, `window-${id}-${lang}-${width}`);
    }
    await fits(page);

    await tool(panel, "risk");
    await panel.getByTestId("companion-risk-instrument").fill("xauusd");
    for (const [key, value] of [["risk", "300"], ["entry", "2650"], ["stop", "2645,5"], ["target", "2662"]]) await panel.getByTestId(`companion-risk-${key}`).fill(value);
    await expect(panel.getByTestId("companion-risk-result")).toContainText("0.66"); // 300 / (4.5 × 100), rounded down
    await shot(page, `window-risk-${lang}-${width}`);
    await tool(panel, "calc");
    await panel.getByTestId("companion-calc-text").fill("200+10%");
    await expect(panel.getByTestId("companion-calc-result")).toHaveText("220");
    await panel.getByTestId("companion-calc-equals").click();
    await panel.locator("#companion-tab-calendar").click();
    await panel.getByTestId("companion-entry-text").fill("15:00 Review");
    await panel.getByTestId("companion-entry-add").click();
    await expect(panel.getByTestId("companion-entry")).toContainText("15:00");

    await page.reload();
    await page.getByTestId("companion-open").click();
    await tool(panel, "calc");
    await expect(panel).toContainText("200+10% = 220");
    await panel.locator("#companion-tab-calendar").click();
    await expect(panel.getByTestId("companion-entry")).toContainText("Review");
    expect(errors).toEqual([]);
  });

  test(`Companion ${lang} ${width}: walks to a place, points at it and goes on to the next one`, async ({ page }) => {
    await open(page, lang, width);
    await page.getByTestId("companion-open").click();
    const panel = page.getByTestId("companion-panel"), bubble = page.getByTestId("companion-bubble"), target = page.getByTestId("companion-target");
    await panel.getByTestId("companion-show").click();
    await expect(panel).toHaveCount(0);
    await pass(page, 4000);
    await expect(page.getByTestId("companion-pointing")).toBeVisible();
    await expect(target).toBeVisible();
    await expect(bubble).toContainText(w.guide.places.add[1]);
    await bubble.getByRole("button", { name: w.guide.next }).click();
    await pass(page, 4000);
    await expect(bubble).toContainText(w.guide.places.homeQuests[1]);
    const place = await page.locator('[data-guide="home-quests"]').boundingBox(), frame = await target.boundingBox();
    expect(Math.abs(frame!.x + 7 - place!.x)).toBeLessThan(6);
    await shot(page, `points-${lang}-${width}`);
    await page.keyboard.press("Escape");
    await expect(target).toBeHidden();

    // a place of another page: a real link, then the same finger there
    await page.getByTestId("companion-open").click();
    await panel.locator("#companion-tab-guide").click();
    await panel.locator('[data-part="/journal"]').click();
    await panel.locator('[data-place="plan"]').click();
    await page.waitForURL("**/journal?tab=plan");
    await expect(async () => { await pass(page, 1500); await expect(bubble).toContainText(w.guide.places.plan[1], { timeout: 500 }); }).toPass({ timeout: 20_000 });
    await fits(page);
    await shot(page, `points-plan-${lang}-${width}`);
    await bubble.getByRole("button", { name: w.guide.got }).click();
    await expect(bubble).toHaveCount(0);
  });
}

test("Companion window: goes to another edge by dragging, stays there, keeps the page in use when pinned", async ({ page }) => {
  await open(page, "en", 1440);
  await expect(page.getByTestId("companion-handle")).toBeVisible();
  await page.getByTestId("companion-handle").click();
  const frame = page.getByTestId("companion-frame"), panel = page.getByTestId("companion-panel");
  await expect(frame).toHaveAttribute("data-edge", "right");
  await expect.poll(async () => { const b = (await panel.boundingBox())!; return Math.round(b.x + b.width); }).toBe(1440);
  // the page behind is not dimmed and works; a press on it closes a window that is not pinned
  await page.mouse.click(700, 60);
  await expect(panel).toHaveCount(0);
  await page.getByTestId("companion-handle").click();
  await panel.getByTestId("companion-pin").click();
  const head = (await panel.getByTestId("companion-head").boundingBox())!;
  await page.mouse.move(head.x + 20, head.y + 8);
  await page.mouse.down();
  await page.mouse.move(700, 500, { steps: 6 });
  await page.mouse.move(10, 300, { steps: 8 });
  await page.mouse.up();
  await expect(frame).toHaveAttribute("data-edge", "left");
  await expect.poll(async () => Math.round((await panel.boundingBox())!.x)).toBe(0);
  await page.locator('main a[href="/quests"]:visible').first().click();
  await page.waitForURL("**/quests");
  await expect(panel).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("companion-handle")).toHaveAttribute("data-edge", "left");
  await page.getByTestId("companion-handle").click();
  await panel.getByTestId("companion-settings-open").click();
  await panel.locator('[data-section="window"]').click();
  await panel.locator('[data-accent="green"]').click();
  await expect(panel).toHaveCSS("--c-pri", /40 101 74/);
  await panel.getByRole("button", { name: windowEn.settings.reset }).click();
  await expect(frame).toHaveAttribute("data-edge", "right");
});

test("Companion: walks by itself, never over a control, and stops by one switch", async ({ page }) => {
  await open(page, "en", 1440);
  const figure = page.getByTestId("companion-open");
  await expect(figure).toBeVisible();
  await pass(page, 6000);
  await page.mouse.click(700, 60); // the greeting is closed
  const seen = new Set<number>();
  for (let i = 0; i < 12; i++) {
    await pass(page, 5000);
    if (await page.getByTestId("companion-bubble").count()) await page.mouse.click(700, 60);
    const box = (await figure.boundingBox())!;
    seen.add(Math.round(box.x));
    // whatever is under a figure that can be pressed is not something else that can be pressed
    const over = await page.evaluate(({ x, y, w, h }) => {
      const root = document.querySelector('[data-testid="companion-open"]')!;
      if (getComputedStyle(root).pointerEvents === "none") return false;
      return document.elementsFromPoint(x + w / 2, y + h / 2).some((el) => !el.closest("[data-companion]") && !!el.closest("a,button,input"));
    }, { x: box.x, y: box.y, w: box.width, h: box.height });
    expect(over).toBe(false);
  }
  expect(seen.size).toBeGreaterThan(2);
  await page.getByTestId("companion-handle").click();
  await page.getByTestId("companion-walk").click();
  await page.keyboard.press("Escape");
  await pass(page, 3000);
  const still = (await figure.boundingBox())!;
  await pass(page, 30_000);
  expect((await figure.boundingBox())!.x).toBe(still.x);
});

test("Companion: an alarm rings on any page and is put off for five minutes", async ({ page }) => {
  await open(page, "en", 1440);
  await page.getByTestId("companion-open").click();
  const panel = page.getByTestId("companion-panel");
  await tool(panel, "alarm");
  await panel.getByTestId("companion-alarm-time").fill("14:02");
  await panel.getByTestId("companion-alarm-label").fill("London check");
  await panel.getByTestId("companion-alarm-add").click();
  await page.keyboard.press("Escape");
  await page.clock.fastForward(125_000);
  const bell = page.getByTestId("companion-ringing");
  await expect(bell).toContainText("London check");
  await bell.getByRole("button", { name: windowEn.alarm.snooze }).click();
  await expect(bell).toHaveCount(0);
  await page.clock.fastForward(301_000);
  await expect(bell).toContainText("London check");
  await bell.getByRole("button", { name: windowEn.alarm.stop, exact: true }).click();
  await expect(bell).toHaveCount(0);
});

test("Companion: with reduced motion it stays in its place and shows places without flying", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "en", 1440);
  const figure = page.getByTestId("companion-open");
  await expect(figure).toBeVisible();
  await pass(page, 500);
  const before = (await figure.boundingBox())!;
  await pass(page, 40_000);
  expect((await figure.boundingBox())!.x).toBe(before.x);
  await page.getByTestId("companion-handle").click();
  await page.getByTestId("companion-show").click();
  await pass(page, 1500);
  await expect(page.getByTestId("companion-pointing")).toBeVisible();
});

// COMPANION-02: the trading day and the checklist live in the Journal's plan of that date
for (const lang of ["ru", "en"] as const) for (const width of [360, 1440]) {
  const m = lang === "ru" ? dayRu : dayEn, dict = lang === "ru" ? ru : en;
  test(`Trading day ${lang} ${width}: a checklist item and the day plan go from the companion to the plan and back, and stay after a reload`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const panel = page.getByTestId("companion-panel"), day = page.getByTestId("companion-day"), plan = page.getByTestId("trading-plan");
    const openDay = async () => { await page.getByTestId("companion-open").click(); await panel.locator("#companion-tab-now").click(); await panel.getByTestId("companion-day-open").click(); await expect(day).toBeVisible(); };
    const read = () => page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!).plans.find((p: { date: string }) => p.date === "2026-12-02"));
    await open(page, lang, width);
    await openDay();
    await expect(day).toHaveAttribute("data-status", "none");
    // created at the companion
    await day.getByTestId("companion-checklist-add").fill("DXY 1");
    await day.getByRole("button", { name: m.list.addBtn, exact: true }).click();
    await expect(day.getByRole("checkbox", { name: "DXY 1" })).toBeVisible();
    await day.getByTestId("companion-day-focus").fill("London only");
    await day.getByTestId("companion-day-focus-save").click();
    await expect(day.getByTestId("companion-day-focus-save")).toHaveCount(0);
    await day.locator('[data-step="news"]').getByRole("checkbox").click();
    await expect(day.locator('[data-item="events_checked"]')).toHaveAttribute("data-done", "true"); // one tick, not two
    await day.getByRole("button", { name: m.move.start }).scrollIntoViewIfNeeded();
    await fits(page);
    await shot(page, `day-pre-${lang}-${width}`);
    await day.getByRole("button", { name: m.move.start }).click();
    await expect(day).toHaveAttribute("data-status", "active");
    await shot(page, `day-intra-${lang}-${width}`);
    await page.getByTestId("companion-day-plan").click();
    // changed in the plan of the Journal
    await expect(plan.getByTestId("plan-day")).toContainText("London only");
    if (await panel.isVisible()) await panel.getByRole("button", { name: lang === "ru" ? companionRu.close : companionEn.close, exact: true }).click();
    await expect(plan.getByRole("checkbox", { name: dict.journal.tradingPlan.checklistItems.events_checked })).toBeChecked();
    await plan.getByRole("button", { name: `${m.list.edit}: DXY 1` }).click();
    await plan.getByLabel(m.list.edit, { exact: true }).fill("DXY 2");
    await plan.getByRole("button", { name: m.list.save, exact: true }).click();
    await page.clock.runFor(1000);
    await expect.poll(async () => (await read()).checklist.at(-1).text).toBe("DXY 2");
    await plan.locator("#plan-checklist").scrollIntoViewIfNeeded();
    await fits(page);
    await shot(page, `day-plan-${lang}-${width}`);
    // seen and ticked at the companion, over the open plan
    await openDay();
    await day.locator('[data-stage="pre"]').click();
    await day.getByRole("checkbox", { name: "DXY 2" }).click();
    await expect.poll(async () => (await read()).checklist.at(-1).done).toBe(true);
    await expect(plan.getByRole("checkbox", { name: "DXY 2" })).toBeChecked();
    // the end of the day
    await day.locator('[data-stage="post"]').click();
    await day.getByRole("button", { name: m.post.answers.yes, exact: true }).click();
    await day.getByTestId("companion-day-lesson").fill("Wait for the close");
    await day.getByTestId("companion-day-lesson-save").click();
    await expect(day.getByTestId("companion-day-lesson-save")).toHaveCount(0);
    await shot(page, `day-post-${lang}-${width}`);
    await day.getByTestId("companion-day-close").click();
    await expect(day).toHaveAttribute("data-status", "closed");
    await fits(page);
    // everything is there after a reload, in one record of this date
    await page.reload();
    await expect(plan.getByTestId("plan-day")).toHaveAttribute("data-status", "closed");
    await expect(plan.getByRole("checkbox", { name: "DXY 2" })).toBeChecked();
    await openDay();
    await expect(day).toHaveAttribute("data-status", "closed");
    await expect(day.getByTestId("companion-day-lesson")).toHaveValue("Wait for the close");
    await day.getByRole("button", { name: m.move.reopen }).click(); // back to the plan in one press
    await expect(day).toHaveAttribute("data-status", "active");
    expect(await read()).toMatchObject({ date: "2026-12-02", day: { status: "active", focus: "London only" }, review: { followedPlan: "yes", lesson: "Wait for the close", completedAt: expect.any(String) } });
    expect(errors).toEqual([]);
  });
}

test("CW-002: every text size keeps the page inside the window and the focus ring in sight", async ({ page }) => {
  await open(page, "ru", 360);
  await page.getByTestId("companion-open").click();
  const panel = page.getByTestId("companion-panel"), body = panel.locator("[data-tab]");
  for (const size of ["s", "m", "l"]) {
    await page.evaluate((text) => { const k = "ayra_companion_v1", v = JSON.parse(localStorage.getItem(k) ?? '{"version":1}'); localStorage.setItem(k, JSON.stringify({ ...v, version: 1, win: { ...v.win, text } })); window.dispatchEvent(new Event("ayra:companion")); }, size);
    for (const tab of ["now", "calendar", "tools"]) {
      await panel.locator(`#companion-tab-${tab}`).click();
      const out = await body.evaluate((el) => {
        const box = el.parentElement!.getBoundingClientRect(), wrong: string[] = [];
        if (el.parentElement!.scrollWidth > el.parentElement!.clientWidth + 1) wrong.push("wider than the window");
        for (const c of el.querySelectorAll<HTMLElement>("a,button,input,textarea")) {
          const r = c.getBoundingClientRect();
          if (r.width && (r.left - 2 < box.left - 0.5 || r.right + 2 > box.right + 0.5)) wrong.push(c.textContent || c.tagName);
        }
        return wrong;
      });
      expect(out, `${size} ${tab}`).toEqual([]);
    }
  }
});

// COMPANION-05: the week and what repeats, counted from the Journal's trades; a pattern goes to today's checklist
for (const lang of ["ru", "en"] as const) for (const width of [360, 1440]) {
  const m = lang === "ru" ? insightRu : insightEn, mistake = (lang === "ru" ? ru : en).journal.mistakes.fomo;
  test(`Week and patterns ${lang} ${width}: the week, the patterns and one of them in the checklist after a reload`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const panel = page.getByTestId("companion-panel"), week = page.getByTestId("companion-week");
    await open(page, lang, width);
    await page.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem("ayra_journal_v1")!), base = raw.trades[0];
      raw.trades = Array.from({ length: 24 }, (_, i) => {
        const at = new Date(Date.UTC(2026, 11, 2 - Math.floor(i / 2), 7 + (i % 2))).toISOString(), good = i % 2 === 0, r = [1.3, -0.8, 1.1, -1][i % 4];
        return { ...base, id: `w${i}`, status: "closed", openedAt: at, closedAt: at, session: good ? "london" : "asia", mistakes: good ? [] : ["fomo"], emotions: [], rMultiple: r, pnlMoney: r * 100, result: good ? "win" : "loss", createdAt: at, updatedAt: at };
      });
      localStorage.setItem("ayra_journal_v1", JSON.stringify(raw));
    });
    await page.reload();
    const openWeek = async () => { await page.getByTestId("companion-open").click(); await panel.locator("#companion-tab-diary").click(); await panel.getByTestId("companion-week-open").click(); await expect(week).toBeVisible(); };
    await openWeek();
    await expect(week.getByTestId("companion-week-r")).toHaveText("+1.1 R"); // Monday to Wednesday: 0.5 + 0.1 + 0.5
    await expect(week).toContainText(mistake);
    await fits(page);
    await shot(page, `week-${lang}-${width}`);
    await week.getByRole("button", { name: m.tabs.patterns, exact: true }).click();
    const row = week.locator('[data-pattern="mistake"][data-key="fomo"]');
    await expect(row).toContainText(mistake);
    await fits(page);
    await shot(page, `patterns-${lang}-${width}`);
    await row.getByRole("button", { name: m.add, exact: true }).click();
    await expect(row).toContainText(m.has);
    await page.reload();
    await page.getByTestId("companion-open").click();
    await panel.locator("#companion-tab-now").click();
    await panel.getByTestId("companion-day-open").click();
    await expect(page.getByTestId("companion-day").getByRole("checkbox", { name: m.rules.mistake.replace("{x}", mistake) })).toBeVisible();
    // the link leads to the week plan of the Journal
    await panel.locator("#companion-tab-diary").click();
    await panel.getByTestId("companion-week-open").click();
    await page.getByTestId("companion-week-plan").click();
    await expect(page.getByTestId("week-plan")).toBeVisible();
    expect(new URL(page.url()).searchParams.has("view")).toBe(false);
    expect(errors).toEqual([]);
  });
}

// COMPANION-06: an own item of the checklist as a rule for every day
for (const [lang, width] of [["ru", 360], ["en", 1440]] as const) {
  const m = lang === "ru" ? dayRu : dayEn;
  test(`Daily rule ${lang} ${width}: made today, waiting unticked tomorrow, stopped from the plan`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const panel = page.getByTestId("companion-panel"), day = page.getByTestId("companion-day"), plan = page.getByTestId("trading-plan");
    const openDay = async () => { await page.getByTestId("companion-open").click(); await panel.locator("#companion-tab-now").click(); await panel.getByTestId("companion-day-open").click(); await expect(day).toBeVisible(); };
    await open(page, lang, width);
    await openDay();
    const list = day.getByTestId("companion-checklist");
    await day.getByTestId("companion-checklist-add").fill("DXY 1");
    await list.getByRole("button", { name: m.list.daily, exact: true }).click();
    await list.getByRole("button", { name: m.list.addBtn, exact: true }).click();
    await expect(list.getByRole("img", { name: m.list.dailyOn })).toBeVisible();
    await list.getByRole("checkbox", { name: "DXY 1" }).click();
    await expect(list.getByRole("checkbox", { name: "DXY 1" })).toBeChecked();
    await list.scrollIntoViewIfNeeded();
    await fits(page);
    await shot(page, `daily-${lang}-${width}`);
    // the next day
    await page.clock.fastForward(24 * 3_600_000);
    await page.reload();
    await openDay();
    await expect(day).toHaveAttribute("data-date", "2026-12-03");
    await expect(list.getByRole("checkbox", { name: "DXY 1" })).not.toBeChecked();
    await page.getByTestId("companion-day-plan").click();
    if (await panel.isVisible()) await panel.getByRole("button", { name: lang === "ru" ? companionRu.close : companionEn.close, exact: true }).click();
    const repeat = plan.getByRole("button", { name: `${m.list.daily}: DXY 1`, exact: true });
    await expect(repeat).toHaveAttribute("aria-pressed", "true");
    await repeat.click();
    await expect(repeat).toHaveAttribute("aria-pressed", "false");
    await page.clock.runFor(1000);
    await fits(page);
    await plan.locator("#plan-checklist").scrollIntoViewIfNeeded();
    await shot(page, `daily-plan-${lang}-${width}`);
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!).plans.find((p: { date: string }) => p.date === "2026-12-03")?.checklist.at(-1).daily ?? null)).toBeNull();
    expect(errors).toEqual([]);
  });
}

// COMPANION-07: one window of one size, and the new helpers in it
for (const [lang, width] of [["ru", 360], ["ru", 1440], ["en", 360], ["en", 1440]] as const) {
  const w = lang === "ru" ? windowRu : windowEn;
  test(`One window ${lang} ${width}: every page has the same size and scrolls inside`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await open(page, lang, width);
    await page.getByTestId("companion-open").click();
    const panel = page.getByTestId("companion-panel"), body = panel.getByTestId("companion-body");
    await page.clock.runFor(1000);
    const box = () => panel.evaluate((el) => { const r = el.getBoundingClientRect(), t = el.querySelector('[role="tablist"]')!.getBoundingClientRect(); return [r.left, r.top, r.width, r.height, t.top].map(Math.round); });
    const first = await box();
    expect(first[1]).toBeGreaterThanOrEqual(0);
    expect(first[1] + first[3]).toBeLessThanOrEqual((width < 768 ? 800 : 900) + 1);
    for (const id of ["market", "diary", "calendar", "tools", "guide", "now"] as const) {
      await panel.locator(`#companion-tab-${id}`).click();
      expect(await box(), id).toEqual(first);
      expect(await body.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), `${id} is not wider`).toBe(true);
    }
    // what does not fit is reached by scrolling, and the place is kept while the window is open
    const more = panel.getByTestId("companion-more");
    await expect(more).toHaveAttribute("data-on", "true");
    await body.hover();
    await page.mouse.wheel(0, 150);
    await expect.poll(() => body.evaluate((el) => el.scrollTop)).toBeGreaterThan(100);
    const at = await body.evaluate((el) => el.scrollTop);
    await panel.locator("#companion-tab-guide").click();
    expect(await body.evaluate((el) => el.scrollTop)).toBe(0);
    await panel.locator("#companion-tab-now").click();
    expect(await body.evaluate((el) => el.scrollTop)).toBe(at);
    await body.evaluate((el) => el.scrollTo(0, el.scrollHeight));
    await expect(more).toHaveAttribute("data-on", "false");
    await panel.locator("#companion-tab-now").click();
    expect(await body.evaluate((el) => el.scrollTop)).toBe(0);
    // tools and settings are the same window too
    for (const id of ["reserve", "breath", "list"] as const) {
      await tool(panel, id);
      expect(await box(), id).toEqual(first);
      if (id === "reserve") {
        await panel.getByTestId("companion-reserve-risk").fill("10");
        await expect(panel.getByTestId("companion-reserve")).toContainText("27.1%"); // 1 − 0.9³
      }
      if (id === "breath") {
        const breath = panel.getByTestId("companion-breath");
        await panel.getByTestId("companion-breath-start").click();
        await page.clock.runFor(1000);
        await expect(breath).toHaveAttribute("data-state", "in");
        await page.clock.runFor(4000);
        await expect(breath).toHaveAttribute("data-state", "out");
      }
      await fits(page);
      await shot(page, `one-${id}-${lang}-${width}`);
      if (id === "breath") { await page.clock.runFor(56_000); await expect(panel.getByTestId("companion-breath")).toHaveAttribute("data-state", "over"); }
    }
    // the whole checklist is ticked: the companion notices
    const list = panel.getByTestId("companion-checklist");
    for (const item of await list.getByRole("checkbox").all()) { await item.click(); await expect(item).toBeChecked(); }
    await page.clock.runFor(1500);
    await expect(panel).toContainText(w.react.list[0]);
    await panel.getByTestId("companion-settings-open").click();
    expect(await box(), "settings").toEqual(first);
    // a quick entry of today is the same entry in the calendar
    await panel.locator("#companion-tab-now").click();
    const quick = panel.getByTestId("companion-quick");
    await quick.getByTestId("companion-entry-text").fill("DXY 1");
    await quick.getByTestId("companion-entry-text").press("Enter");
    await expect(quick.getByTestId("companion-entry")).toContainText("DXY 1");
    await quick.scrollIntoViewIfNeeded();
    await shot(page, `one-now-${lang}-${width}`);
    await panel.locator("#companion-tab-calendar").click();
    await expect(panel.getByTestId("companion-entry")).toContainText("DXY 1");
    await panel.locator("#companion-tab-guide").click();
    await panel.locator('[data-part="/journal"]').click();
    await shot(page, `one-guide-${lang}-${width}`);
    expect(errors).toEqual([]);
  });
}

test("One window: its height is a choice, and the keyboard opens and closes it", async ({ page }) => {
  await open(page, "ru", 1440);
  await expect(page.getByTestId("companion-open")).toBeVisible();
  const panel = page.getByTestId("companion-panel");
  await page.keyboard.press("Alt+KeyA");
  await expect(panel).toBeVisible();
  const height = () => panel.evaluate((el) => Math.round(el.getBoundingClientRect().height));
  expect(await height()).toBe(660);
  await panel.getByTestId("companion-settings-open").click();
  await panel.locator('[data-section="window"]').click();
  await panel.getByRole("group", { name: windowRu.settings.height }).or(panel.getByRole("radiogroup", { name: windowRu.settings.height })).getByText(windowRu.steps.l).click();
  await expect.poll(height).toBe(780);
  await shot(page, "one-window-setting");
  await page.setViewportSize({ width: 1440, height: 600 });
  await expect.poll(height).toBe(572); // a low screen: the window still fits
  await page.keyboard.press("Alt+KeyA");
  await expect(panel).toHaveCount(0);
});

// COMPANION-08: a real finger on a phone
test.describe("Phone sheet", () => {
  test.use({ hasTouch: true });
  /** A swipe of one finger as the browser gets it from a screen. */
  const swipe = async (page: Page, x: number, from: number, to: number) => {
    const cdp = await page.context().newCDPSession(page), at = (y: number) => [{ x, y }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(from) });
    for (let i = 1; i <= 12; i++) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(from + ((to - from) * i) / 12) });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
    await page.waitForTimeout(250);
  };
  for (const lang of ["ru", "en"] as const)
    test(`Phone sheet ${lang}: the page under it stays, the sheet scrolls, its head pulls it away`, async ({ page }) => {
      await open(page, lang, 360);
      const main = page.locator("main"), top = () => main.evaluate((el) => el.scrollTop);
      await expect(page.getByTestId("companion-open")).toBeVisible();
      await swipe(page, 180, 600, 300);
      await expect.poll(top).toBeGreaterThan(50); // the finger is real: without the sheet the page moves
      let before = -1;
      await expect.poll(async () => { const was = before; before = await top(); return was === before; }, { intervals: [300] }).toBe(true); // the glide after the finger is over
      await page.getByTestId("companion-open").click();
      const panel = page.getByTestId("companion-panel"), body = panel.getByTestId("companion-body"), inside = () => body.evaluate((el) => el.scrollTop);
      await page.clock.runFor(1000);
      const box = (await body.boundingBox())!, y = box.y + box.height / 2;
      await swipe(page, 180, y + 120, y - 120);
      await expect.poll(inside).toBeGreaterThan(60);
      expect(await top()).toBe(before);
      // to the very end and further, back to the start and further, over the head, over the shaded page, on a short page
      await body.evaluate((el) => el.scrollTo(0, el.scrollHeight));
      await swipe(page, 180, y + 150, y - 150);
      await body.evaluate((el) => el.scrollTo(0, 0));
      await swipe(page, 180, y - 120, y + 150);
      await swipe(page, 180, box.y - 20, box.y - 90);
      await swipe(page, 180, 90, 20);
      await panel.locator("#companion-tab-tools").click();
      await panel.locator('[data-tool="focus"]').click();
      await swipe(page, 180, y + 120, y - 120);
      expect(await top()).toBe(before);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await expect(panel).toBeVisible();
      await shot(page, `phone-sheet-${lang}`);
      // a short pull comes back, a long one closes; then the page moves again
      const head = (await panel.getByTestId("companion-grip").boundingBox())!;
      await swipe(page, 180, head.y + 8, head.y + 40);
      await expect(panel).toBeVisible();
      await swipe(page, 180, head.y + 8, head.y + 260);
      await expect(panel).toHaveCount(0);
      await swipe(page, 180, 600, 400);
      await expect.poll(top).toBeGreaterThan(before);
      // the shaded page closes the sheet too
      await page.getByTestId("companion-open").click();
      await page.touchscreen.tap(180, 60);
      await expect(panel).toHaveCount(0);
    });
});

for (const [lang, width] of [["ru", 360], ["en", 1440]] as const) {
  const m = lang === "ru" ? moreRu : moreEn;
  test(`My data and the briefing ${lang} ${width}: the same numbers as on the site`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await open(page, lang, width);
    await page.evaluate(() => localStorage.setItem("ayra_market_watchlist", JSON.stringify({ version: 1, ids: ["xauusd", "eurusd"], updatedAt: "2026-12-01T00:00:00Z" })));
    await page.getByTestId("companion-open").click();
    const panel = page.getByTestId("companion-panel");
    await panel.getByTestId("companion-mine-open").click();
    const mine = panel.getByTestId("companion-mine");
    const saved = await page.evaluate(() => { const j = JSON.parse(localStorage.getItem("ayra_journal_v1")!); return { trades: j.trades.length, name: j.accounts[0].name }; });
    await expect(mine.locator('[data-category="journal"]')).toContainText(saved.name);
    await expect(mine.locator('[data-category="journal"]')).toContainText(String(saved.trades));
    for (const c of ["person", "quests", "journal", "market", "academy"]) await expect(mine.locator(`[data-category="${c}"]`)).toBeVisible();
    await fits(page);
    await shot(page, `mine-${lang}-${width}`);
    // one line: a task for tomorrow, then it is in the calendar; an alarm; a reminder with days in a row
    await panel.locator("#companion-tab-now").click();
    const line = panel.getByTestId("companion-entry-text"), go = async (text: string) => { await line.fill(text); await panel.getByTestId("companion-entry-add").click(); await expect(line).toHaveValue(""); };
    await line.fill(lang === "ru" ? "завтра 14:30 DXY" : "tomorrow 14:30 DXY");
    await expect(panel.getByTestId("companion-will")).toContainText("14:30 DXY");
    await shot(page, `line-${lang}-${width}`);
    await panel.getByTestId("companion-entry-add").click();
    await go(lang === "ru" ? "будильник 23:40" : "alarm 23:40");
    await go(lang === "ru" ? "каждый день 21:00 DXY" : "every day 21:00 DXY");
    await expect(panel.getByTestId("companion-due").getByRole("button")).toContainText("21:00 DXY");
    const desk = await page.evaluate(() => { const key = Object.keys(localStorage).find((k) => k.endsWith("ayra_companion_desk_v1"))!; return JSON.parse(localStorage.getItem(key)!); });
    expect(desk.days["2026-12-03"][0]).toMatchObject({ kind: "plan", at: "14:30", text: "DXY" });
    expect(desk.alarms[0]).toMatchObject({ at: "23:40", on: true });
    // two days later the task still waits, and the briefing brings it to today
    await page.clock.fastForward(48 * 3_600_000);
    await page.reload();
    await page.getByTestId("companion-open").click();
    await panel.locator("#companion-tab-now").click();
    await panel.getByTestId("companion-brief-open").click();
    const brief = panel.getByTestId("companion-brief");
    await expect(brief).toContainText(m.brief.old);
    await fits(page);
    await shot(page, `brief-${lang}-${width}`);
    await brief.getByTestId("companion-bring").click();
    await expect(brief).not.toContainText(m.brief.old);
    await expect(brief).toContainText("DXY");
    expect(errors).toEqual([]);
  });
}

test("The companion is in the Universe too, for people who are inside", async ({ page }) => {
  await open(page, "en", 1440, "/universe");
  await expect(page.getByTestId("companion-open")).toBeVisible({ timeout: 30_000 });
  await page.getByTestId("companion-open").click();
  await expect(page.getByTestId("companion-panel")).toBeVisible();
  await shot(page, "universe-companion");
});
