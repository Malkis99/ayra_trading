import { test, expect, type Page } from "@playwright/test";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";

/** Plan safety: damaged daily plans open protected, limit errors name the field, date keys stop at 9999-12-31. */
test.use({ timezoneId: "UTC", reducedMotion: "reduce" });
const at = "2026-12-01T08:00:00Z";
const day = "2026-12-01";
const plan = (edit: Record<string, unknown> = {}) => ({ date: day, bias: [], levels: [], events: [], checklist: [], createdAt: at, updatedAt: at, ...edit });

async function seed(page: Page, lang: "ru" | "en", plans: unknown[], weekPlans: unknown[] = []) {
  await page.clock.setFixedTime(new Date(`${day}T12:00:00Z`));
  await page.addInitScript(({ lang, plans, weekPlans }) => {
    if (sessionStorage.getItem("ps-seed")) return;
    sessionStorage.setItem("ps-seed", "1");
    localStorage.clear(); localStorage.setItem("ayra_guest_dismissed", "1"); localStorage.setItem("ayra_lang", lang);
    localStorage.setItem("ayra_demo_v1", JSON.stringify({ name: "PlanTester", onboarding: { status: "done", step: 5, answers: {} }, profile: { timezone: "UTC" } }));
    localStorage.setItem("ayra_journal_v1", JSON.stringify({ schemaVersion: 6, accounts: [{ id: "usd", name: "Main USD", type: "personal", currency: "USD", startBalance: 10000, platform: "manual", createdAt: "2026-01-01T00:00:00Z" }], trades: [], strategies: [], plans, weekPlans, noTrades: [], notes: [] }));
  }, { lang, plans, weekPlans });
}
const root = (page: Page) => page.getByTestId("trading-plan");
const status = (page: Page) => page.getByTestId("plan-save-status");
const stored = (page: Page) => page.evaluate((d) => JSON.parse(localStorage.getItem("ayra_journal_v1")!).plans.find((p: { date: string }) => p.date === d), day);
async function openPlan(page: Page, query = "") {
  await page.goto(`/journal?tab=plan${query}`);
  await expect(root(page).locator("fieldset").first()).toBeEnabled();
}

for (const [name, edit] of [
  ["an array risk unit", { limits: { maxRiskPerTrade: { type: ["percent"], value: 150 } } }],
  ["a loss unit with a broken toString", { limits: { maxDailyLoss: { type: { toString: null }, value: 2 } } }],
  ["a direction with a broken toString", { bias: [{ instrument: "EURUSD", direction: { toString: null } }] }],
  ["a false review", { review: false }],
  ["a non-object limits value", { limits: 0 }],
  // FIX-01: review fields that the review section renders or counts
  ["a review lesson with a broken toString", { review: { rating: 3, followedPlan: "yes", emotions: [], lesson: { toString: null } } }],
  ["an object completion time", { review: { rating: 3, followedPlan: "yes", emotions: [], completedAt: {} } }],
  ["a completion time that is not an ISO instant", { review: { rating: 3, followedPlan: "yes", emotions: [], completedAt: "garbage" } }],
] as const) {
  test(`a daily plan with ${name} opens protected without errors and is not rewritten`, async ({ page }) => {
    const broken = plan(edit);
    const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
    await seed(page, "ru", [broken]); await page.setViewportSize({ width: 390, height: 844 });
    for (let pass = 0; pass < 2; pass++) {
      await page.goto("/journal?tab=plan"); // the protected view renders no editor fieldset
      await expect(page.getByRole("alert").filter({ hasText: ru.journal.planWorkspace.invalidRecord })).toBeVisible();
      await expect(page.locator("#plan-limits")).toHaveCount(0);
    }
    expect(await stored(page)).toEqual(broken);
    expect(errors).toEqual([]);
  });
}

test("a damaged daily trade limit does not break the Add trade drawer", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await seed(page, "ru", [plan({ limits: { maxTrades: { toString: null } } })]); await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/journal?tab=trades");
  await page.getByRole("button", { name: "Добавить сделку" }).first().click();
  await expect(page.getByTestId("add-trade-drawer")).toBeVisible();
  expect(errors).toEqual([]);
});

test("an out-of-range daily limit names the field, is not saved with other edits and saves once fixed", async ({ page }) => {
  const over = plan({ limits: { maxRiskPerTrade: { type: "percent", value: 150 }, maxTrades: 2 } });
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await seed(page, "ru", [over]); await page.setViewportSize({ width: 390, height: 844 });
  await openPlan(page);
  const risk = page.getByLabel(ru.journal.tradingPlan.maxRiskPerTrade, { exact: true }).first();
  await expect(risk).toHaveValue("150");
  await expect(risk).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#plan-risk-hint")).toHaveText(ru.journal.planWorkspace.limitProblems.percentOver100);
  await expect(page.getByRole("alert").filter({ hasText: ru.journal.planWorkspace.invalidLimits })).toBeVisible();
  await expect(page.locator("#plan-trades-hint")).toHaveCount(0); // a valid field gets no hint
  await page.getByPlaceholder(ru.journal.tradingPlan.notePlaceholder).fill("Edited while invalid");
  await expect(status(page)).toHaveText(ru.journal.planWorkspace.error);
  expect(await stored(page)).toEqual(over); // never written with the invalid value
  await risk.fill("1");
  await expect(status(page)).toHaveText(ru.journal.planWorkspace.saved);
  await expect(page.locator("#plan-risk-hint")).toHaveCount(0);
  await expect(risk).not.toHaveAttribute("aria-invalid", "true");
  expect(await stored(page)).toMatchObject({ note: "Edited while invalid", limits: { maxRiskPerTrade: { type: "percent", value: 1 }, maxTrades: 2 } });
  expect(errors).toEqual([]);
});

test("daily limit hints are localized in English and describe a fractional trade count", async ({ page }) => {
  await seed(page, "en", [plan({ limits: { maxDailyLoss: { type: "r", value: -1 }, maxTrades: 1.5 } })]); await page.setViewportSize({ width: 1440, height: 900 });
  await openPlan(page);
  await expect(page.locator("#plan-loss-hint")).toHaveText(en.journal.planWorkspace.limitProblems.negative);
  await expect(page.locator("#plan-trades-hint")).toHaveText(en.journal.planWorkspace.limitProblems.wholeNumber);
  await expect(page.getByLabel(en.journal.tradingPlan.maxTrades, { exact: true }).first()).toHaveAttribute("aria-describedby", "plan-trades-hint");
});

test("day navigation stops at 9999-12-31 instead of producing a broken key", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await seed(page, "en", []); await page.setViewportSize({ width: 1440, height: 900 });
  await openPlan(page, "&date=9999-12-30");
  const next = root(page).getByRole("button", { name: en.journal.nextBtn, exact: true });
  await expect(next).toBeEnabled();
  await next.click();
  await expect(next).toBeDisabled();
  await expect(root(page).getByRole("button", { name: en.journal.prevBtn, exact: true })).toBeEnabled();
  expect(errors).toEqual([]);
});

// FIX-01: screens outside the plan editor never render a damaged review (it could throw or show a false completion).
test("the dashboard does not count a damaged completion time as a completed review", async ({ page }) => {
  const broken = plan({ checklist: [{ key: "bias_defined", done: true }], review: { rating: 3, followedPlan: "yes", emotions: [], completedAt: "garbage" } });
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await seed(page, "en", [broken]); await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/journal?tab=dashboard");
  const review = page.locator("dt", { hasText: "Daily Review" }).locator("xpath=following-sibling::dd[1]");
  await expect(review).toBeVisible();
  await expect(review).not.toHaveText("Completed");
  expect(await stored(page)).toEqual(broken);
  expect(errors).toEqual([]);
});


// FIX-03: from 1280px the limits card is half of the plan grid; R/% values must stay readable at every width, no sideways scroll.
for (const lang of ["ru", "en"] as const) {
  test(`limit values stay readable from 320 to 1920px without horizontal overflow (${lang})`, async ({ page }) => {
    const dict = lang === "ru" ? ru : en;
    const week = { weekStartDate: "2026-11-30", goals: [], limits: { maxLoss: { type: "percent", value: 12.5 }, maxTrades: 25, maxTradingDays: 5 }, createdAt: at, updatedAt: at };
    await seed(page, lang, [plan({ limits: { maxRiskPerTrade: { type: "percent", value: 0.75 }, maxDailyLoss: { type: "r", value: 12.5 }, maxTrades: 10 } })], [week]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await openPlan(page);
    const readable = async (selector: string, viewport: number) => {
      for (const field of await page.locator(selector).all()) {
        await expect(field).toBeVisible();
        const width = await field.evaluate((el) => el.clientWidth - parseFloat(getComputedStyle(el).paddingLeft) - parseFloat(getComputedStyle(el).paddingRight));
        expect(width, `${selector} at ${viewport}px`).toBeGreaterThanOrEqual(80); // was 33px at 1440, 6px at 1280
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    };
    const widths = [320, 390, 768, 1024, 1280, 1440, 1920];
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await readable("#plan-limits input[type=number]", width);
    }
    await page.getByRole("radio", { name: dict.journal.tradingPlan.weekTab }).click();
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await readable("#week-max-loss, #week-max-trades, #week-max-days", width);
    }
  });
}

// TASK 02: plan dates follow the civil-date contract of the date picker and the plan facts (0001-01-01 … 9999-12-31).
test("day navigation stops at 0001-01-01 and a year-0000 address opens today instead", async ({ page }) => {
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await seed(page, "en", []); await page.setViewportSize({ width: 1440, height: 900 });
  await openPlan(page, "&date=0001-01-02");
  const prev = root(page).getByRole("button", { name: en.journal.prevBtn, exact: true });
  await expect(prev).toBeEnabled();
  await prev.click();
  await expect(page.getByTestId("plan-date")).toHaveAttribute("data-value", "0001-01-01");
  await expect(prev).toBeDisabled();
  await expect(root(page).getByRole("button", { name: en.journal.nextBtn, exact: true })).toBeEnabled();
  // an address outside the contract is ignored, as any invalid date: the editor opens today
  await openPlan(page, "&date=0000-01-01");
  await expect(page.getByTestId("plan-date")).toHaveAttribute("data-value", day);
  await expect(prev).toBeEnabled();
  expect(errors).toEqual([]);
});

// Atomic state: the dashboard «Today» checklist reads, re-checks and writes the plan inside the plan lock. A record that
// becomes damaged (or another day / account) while the click waits for the lock is not written and no success is shown.
const holdPlanLock = (page: Page) => page.evaluate(async () => {
  await new Promise<void>((ready) => { void navigator.locks.request("ayra:journal-plan:guest", () => new Promise<void>((release) => { (window as Window & { psUnlock?: () => void }).psUnlock = release; ready(); })); });
});
const releasePlanLock = (page: Page) => page.evaluate(() => (window as Window & { psUnlock?: () => void }).psUnlock?.());
const waitingWriters = (page: Page) => page.evaluate(async () => (await navigator.locks.query()).pending?.filter((lock) => lock.name === "ayra:journal-plan:guest").length ?? 0);
const todayBox = (page: Page) => page.getByTestId("today-panel").getByRole("checkbox").first();
const editStored = (page: Page, edit: string) => page.evaluate(({ d, edit }) => {
  const raw = JSON.parse(localStorage.getItem("ayra_journal_v1")!); const p = raw.plans.find((x: { date: string }) => x.date === d);
  if (edit === "lesson") p.review = { rating: 3, followedPlan: "yes", emotions: [], lesson: { toString: null } };
  if (edit === "limit") p.limits = { maxTrades: 1.5 };
  localStorage.setItem("ayra_journal_v1", JSON.stringify(raw));
}, { d: day, edit });

for (const edit of ["lesson", "limit"] as const) {
  test(`dashboard checklist: a plan made ${edit === "lesson" ? "damaged" : "invalid"} while the click waits for the lock is not written`, async ({ page }) => {
    const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
    await seed(page, "en", [plan({ checklist: [{ key: "bias_defined", done: false }, { key: "events_checked", done: false }], firstSavedAt: at, planRevision: "rev-before" })]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/journal?tab=dashboard");
    await expect(todayBox(page)).toBeEnabled();
    await holdPlanLock(page);                                   // 1. hold the Web Lock
    await todayBox(page).click();                               // 2. click the checkbox
    await expect.poll(() => waitingWriters(page)).toBe(1);
    await editStored(page, edit);                               // 3. damage the stored plan, checklist unchanged (4.)
    const damaged = await stored(page);
    await releasePlanLock(page);                                // 5. release
    await expect(page.getByTestId("today-panel").getByRole("alert")).toHaveText(en.journal.planWorkspace.error);
    expect(await stored(page)).toEqual(damaged);                // 6. no write: revision, updatedAt and checklist as they were
    expect((await stored(page)).planRevision).toBe("rev-before");
    expect(errors).toEqual([]);
  });
}

test("dashboard checklist: a click that waited past midnight does not write into the new day", async ({ page }) => {
  await seed(page, "en", [plan({ checklist: [{ key: "bias_defined", done: false }], firstSavedAt: at, planRevision: "rev-before" })]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/journal?tab=dashboard");
  await expect(todayBox(page)).toBeEnabled();
  const before = await stored(page);
  await holdPlanLock(page);
  await todayBox(page).click();
  await expect.poll(() => waitingWriters(page)).toBe(1);
  await page.clock.setFixedTime(new Date(`2026-12-02T00:05:00Z`));  // the account day changes while waiting
  await releasePlanLock(page);
  await expect(page.getByTestId("today-panel").getByRole("alert")).toHaveText(en.journal.planWorkspace.error);
  expect(await stored(page)).toEqual(before);
});

test("dashboard checklist: a click that waited for the lock still saves when nothing changed", async ({ page }) => {
  await seed(page, "en", [plan({ checklist: [{ key: "bias_defined", done: false }], firstSavedAt: at, planRevision: "rev-before" })]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/journal?tab=dashboard");
  await expect(todayBox(page)).toBeEnabled();
  await holdPlanLock(page);
  await todayBox(page).click();
  await expect.poll(() => waitingWriters(page)).toBe(1);
  await releasePlanLock(page);
  await expect.poll(async () => (await stored(page)).checklist[0].done).toBe(true);
  expect((await stored(page)).planRevision).not.toBe("rev-before");
  await expect(page.getByTestId("today-panel").getByRole("alert")).toHaveCount(0);
});

// FIX-01: the click is checked against the profile time zone saved now (any tab can change it), not the one it was
// shown in. Codex: 23:50 UTC on Dec 1, a second tab switches to Asia/Tbilisi (already Dec 2 there) while the click waits.
for (const [name, clock, zone] of [
  ["Asia/Tbilisi (the day moves forward)", `${day}T23:50:00Z`, "Asia/Tbilisi"],
  ["America/New_York (the day moves back)", `${day}T00:30:00Z`, "America/New_York"],
] as const) {
  test(`dashboard checklist: a time zone changed in another tab to ${name} while the click waits writes nothing`, async ({ page, context }) => {
    const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
    await seed(page, "en", [plan({ checklist: [{ key: "bias_defined", done: false }], firstSavedAt: at, planRevision: "rev-before" })]);
    await page.clock.setFixedTime(new Date(clock));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/journal?tab=dashboard");
    await expect(todayBox(page)).toBeEnabled();
    const before = await stored(page);
    await holdPlanLock(page);
    await todayBox(page).click();
    await expect.poll(() => waitingWriters(page)).toBe(1);
    const other = await context.newPage();
    await other.clock.setFixedTime(new Date(clock));
    await other.goto("/legal/terms");
    await other.evaluate((zone) => {
      const game = JSON.parse(localStorage.getItem("ayra_demo_v1")!);
      localStorage.setItem("ayra_demo_v1", JSON.stringify({ ...game, profile: { ...game.profile, timezone: zone } }));
    }, zone);
    await releasePlanLock(page);
    await expect(page.getByTestId("today-panel").getByRole("alert")).toHaveText(en.journal.planWorkspace.error);
    expect(await stored(page)).toEqual(before);
    expect(errors).toEqual([]);
  });
}


// DATA INTEGRITY FIX-01: a zone damaged in another tab while the click waits is refused, never normalized into «UTC» (the
// zone the click was shown in) as a permission to write.
for (const [name, profile] of [
  ["a numeric zone", { timezone: 0 }],
  ["a null zone", { timezone: null }],
  ["an empty zone", { timezone: "" }],
  ["an array zone", { timezone: ["UTC"] }],
  ["an unknown zone", { timezone: "Mars/Olympus_Mons" }],
  ["a damaged profile", "UTC"],
] as const) {
  test(`dashboard checklist: ${name} saved in another tab while the click waits writes nothing`, async ({ page, context }) => {
    const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
    await seed(page, "en", [plan({ checklist: [{ key: "bias_defined", done: false }], firstSavedAt: at, planRevision: "rev-before" })]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/journal?tab=dashboard");
    await expect(todayBox(page)).toBeEnabled();
    const before = await stored(page);
    await holdPlanLock(page);
    await todayBox(page).click();
    await expect.poll(() => waitingWriters(page)).toBe(1);
    const other = await context.newPage();
    await other.clock.setFixedTime(new Date(`${day}T12:00:00Z`));
    await other.goto("/legal/terms");
    await other.evaluate((profile) => {
      const game = JSON.parse(localStorage.getItem("ayra_demo_v1")!);
      localStorage.setItem("ayra_demo_v1", JSON.stringify({ ...game, profile: typeof profile === "string" ? profile : { ...game.profile, ...profile } }));
    }, profile);
    await releasePlanLock(page);
    await expect(page.getByTestId("today-panel").getByRole("alert")).toHaveText(en.journal.planWorkspace.error);
    expect(await stored(page)).toEqual(before);
    expect(errors).toEqual([]);
  });
}
