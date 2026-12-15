import { test, expect, type Page } from "@playwright/test";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";
import { formatString } from "../lib/i18n";

/** PLAN2-W: week plan sections, legacy weeks, persistence, deletion by accessible names. Synthetic local data only. */
test.use({ timezoneId: "UTC", reducedMotion: "reduce" });
const at = "2026-12-01T08:00:00Z";
const legacy = { weekStartDate: "2026-11-30", goals: ["Legacy one", "Legacy two", "Legacy three"], focus: "Legacy focus", summary: "Legacy summary", customLegacy: { kept: true }, createdAt: at, updatedAt: at };

async function seed(page: Page, lang: "ru" | "en", weekPlans: unknown[] = [legacy]) {
  await page.clock.setFixedTime(new Date("2026-12-09T09:00:00Z"));
  await page.addInitScript(({ lang, weekPlans }) => {
    if (sessionStorage.getItem("w-seed")) return;
    sessionStorage.setItem("w-seed", "1");
    localStorage.clear(); localStorage.setItem("ayra_guest_dismissed", "1"); localStorage.setItem("ayra_lang", lang);
    localStorage.setItem("ayra_demo_v1", JSON.stringify({ name: "WeekTester", onboarding: { status: "done", step: 5, answers: {} }, profile: { timezone: "Asia/Tbilisi" } }));
    localStorage.setItem("ayra_journal_v1", JSON.stringify({ schemaVersion: 6, accounts: [{ id: "usd", name: "Main USD", type: "personal", currency: "USD", startBalance: 10000, platform: "manual", createdAt: "2026-01-01T00:00:00Z" }], trades: [], strategies: [], plans: [], weekPlans, noTrades: [], notes: [] }));
  }, { lang, weekPlans });
}
const root = (page: Page) => page.getByTestId("trading-plan");
const status = (page: Page) => page.getByTestId("plan-save-status");
const journal = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!));
const week = async (page: Page, key: string) => (await journal(page)).weekPlans.find((w: { weekStartDate: string }) => w.weekStartDate === key);
async function openWeek(page: Page, d: typeof ru) {
  await page.goto("/journal?tab=plan");
  await expect(root(page).locator("fieldset").first()).toBeEnabled();
  await root(page).getByRole("radio", { name: d.journal.tradingPlan.weekTab, exact: true }).click();
  await expect(page.getByTestId("week-plan")).toBeVisible();
}
/** Opens a collapsible week section if it starts closed (empty sections do). */
const open = async (page: Page, id: string) => {
  const section = page.getByTestId(id);
  if ((await section.getAttribute("open")) === null) await section.locator("summary").click();
  await expect(section).toHaveAttribute("open", "");
  return section;
};

test("a week saved before PLAN2-W opens unchanged and keeps its fields and unknown data after an edit", async ({ page }) => {
  const d = ru, t = d.journal.weekPlan;
  await seed(page, "ru"); await page.setViewportSize({ width: 390, height: 900 });
  await openWeek(page, d);
  await root(page).getByRole("button", { name: d.journal.prevBtn, exact: true }).click();
  await expect(page.getByLabel(formatString(t.goal, { n: 3 }), { exact: true })).toHaveValue("Legacy three");
  await expect(page.locator("#plan-week-focus")).toHaveValue("Legacy focus");
  await expect(page.locator("#plan-week-summary")).toHaveValue("Legacy summary");
  expect(await week(page, "2026-11-30")).toEqual(legacy);
  // More than three goals are now allowed.
  const goals = page.getByTestId("week-goals");
  await goals.getByRole("button", { name: t.addGoal }).click();
  await page.getByLabel(formatString(t.goal, { n: 4 }), { exact: true }).fill("Fourth goal");
  await expect(status(page)).toHaveText(d.journal.planWorkspace.saved);
  const saved = await week(page, "2026-11-30");
  expect(saved).toMatchObject({ goals: ["Legacy one", "Legacy two", "Legacy three", "Fourth goal"], focus: "Legacy focus", summary: "Legacy summary", customLegacy: { kept: true } });
  expect(saved.priorities ?? saved.tasks ?? saved.events).toBeUndefined();
});

test("every section is filled, saved, reloaded and removed by its accessible name; weeks stay separate", async ({ page }) => {
  const d = en, t = d.journal.weekPlan;
  await seed(page, "en"); await page.setViewportSize({ width: 1440, height: 900 });
  await openWeek(page, d);
  await page.getByLabel(formatString(t.goal, { n: 1 }), { exact: true }).fill("Follow the plan");
  const priorities = await open(page, "week-priorities");
  await priorities.getByRole("button", { name: t.addPriority }).click();
  await page.getByLabel(formatString(t.priority, { n: 1 }), { exact: true }).fill("Wait for confirmation");
  await open(page, "week-instruments");
  const instrument = page.getByLabel(t.instrumentInput, { exact: true });
  await instrument.fill("eur usd"); await instrument.press("Enter");
  await instrument.fill("EURUSD"); await page.getByRole("button", { name: t.addInstrument }).click();
  await instrument.fill("xauusd"); await instrument.press("Enter");
  await expect(page.getByTestId("week-instruments").getByRole("listitem")).toHaveText(["EURUSD", "XAUUSD"]);
  const events = await open(page, "week-events");
  await events.getByRole("button", { name: t.addEvent }).click();
  await page.getByLabel(`${t.eventDay} 1`, { exact: true }).selectOption("2026-12-10");
  await page.getByLabel(`${t.eventTime} 1`, { exact: true }).fill("16:30");
  await page.getByLabel(`${t.eventText} 1`, { exact: true }).fill("US CPI");
  await open(page, "week-limits");
  await page.locator("#week-max-loss").fill("3");
  await page.getByRole("radio", { name: "%" }).click();
  await page.getByLabel(t.maxTrades).fill("12");
  await page.getByLabel(t.maxTradingDays).fill("9");
  await page.getByLabel(t.limitNote).fill("Pause after two losing days");
  await open(page, "week-tasks");
  const task = page.getByPlaceholder(t.taskPlaceholder);
  await task.fill("Update watchlist"); await task.press("Enter");
  await task.fill("Review screenshots"); await page.getByRole("button", { name: t.addTask }).click();
  await page.getByLabel(formatString(t.taskDone, { task: formatString(t.task, { n: 1 }) })).check();
  await open(page, "week-review");
  await page.getByLabel(t.whatWorked).fill("Patience");
  await page.getByLabel(t.mistakes).fill("Early entry");
  await page.getByLabel(t.improve).fill("Smaller size");
  await expect(status(page)).toHaveText(d.journal.planWorkspace.saved);
  expect(await week(page, "2026-12-07")).toMatchObject({
    goals: ["Follow the plan"], priorities: ["Wait for confirmation"], instruments: ["EURUSD", "XAUUSD"],
    events: [{ date: "2026-12-10", time: "16:30", text: "US CPI" }],
    limits: { maxLoss: { type: "percent", value: 3 }, maxTrades: 12, maxTradingDays: 7, note: "Pause after two losing days" },
    tasks: [{ text: "Update watchlist", done: true }, { text: "Review screenshots", done: false }],
    review: { whatWorked: "Patience", mistakes: "Early entry", improve: "Smaller size" },
  });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.reload(); await openWeek(page, d);
  await expect(page.getByTestId("week-tasks")).toHaveAttribute("open", "");
  await expect(page.getByTestId("week-tasks").locator("summary")).toContainText(formatString(t.tasksDone, { done: 1, total: 2 }));
  // Deletion by accessible names.
  await page.getByRole("button", { name: formatString(t.removeInstrument, { name: "EURUSD" }) }).click();
  await page.getByRole("button", { name: formatString(t.removeEvent, { n: 1 }) }).click();
  await page.getByRole("button", { name: formatString(t.removeTask, { n: 2 }) }).click();
  await page.getByRole("button", { name: formatString(t.removePriority, { n: 1 }) }).click();
  await expect(status(page)).toHaveText(d.journal.planWorkspace.saved);
  expect(await week(page, "2026-12-07")).toMatchObject({ instruments: ["XAUUSD"], events: [], tasks: [{ text: "Update watchlist" }], priorities: [] });

  // The previous week is a separate record and is untouched.
  await root(page).getByRole("button", { name: d.journal.prevBtn, exact: true }).click();
  await expect(page.getByLabel(formatString(t.goal, { n: 1 }), { exact: true })).toHaveValue("Legacy one");
  // Untouched by the edits of another week; the existing repository only adds its sync marker on any journal write.
  expect(await week(page, "2026-11-30")).toEqual({ ...legacy, deletedAt: null });
  await root(page).getByRole("button", { name: d.journal.nextBtn, exact: true }).click();
  await expect(page.getByLabel(formatString(t.goal, { n: 1 }), { exact: true })).toHaveValue("Follow the plan");
});

test("two tabs editing different week sections keep both changes", async ({ page, context }) => {
  const d = en, t = d.journal.weekPlan;
  await seed(page, "en", [legacy, { weekStartDate: "2026-12-07", goals: ["Shared"], createdAt: at, updatedAt: at }]);
  await page.setViewportSize({ width: 1024, height: 900 });
  await openWeek(page, d);
  const other = await context.newPage(); await other.setViewportSize({ width: 1024, height: 900 });
  await openWeek(other, d);
  await open(page, "week-tasks");
  await page.getByPlaceholder(t.taskPlaceholder).fill("From tab A"); await page.getByPlaceholder(t.taskPlaceholder).press("Enter");
  await expect(status(page)).toHaveText(d.journal.planWorkspace.saved);
  await open(other, "week-review");
  await other.getByLabel(t.improve).fill("From tab B");
  await expect(status(other)).toHaveText(d.journal.planWorkspace.saved);
  expect(await week(page, "2026-12-07")).toMatchObject({ goals: ["Shared"], tasks: [{ text: "From tab A" }], review: { improve: "From tab B" } });
});

test("the weekly loss unit can be chosen before the value; nothing is saved until a value is entered", async ({ page }) => {
  const d = ru;
  await seed(page, "ru"); await page.setViewportSize({ width: 390, height: 900 });
  await openWeek(page, d);
  await open(page, "week-limits");
  const loss = page.locator("#week-max-loss"), percent = page.getByRole("radio", { name: "%" });
  await expect(loss).toHaveValue("");
  await percent.click();
  await expect(percent).toBeChecked();
  // Choosing the unit alone creates no limit and no week record.
  expect(await week(page, "2026-12-07")).toBeUndefined();
  await loss.fill("2.5");
  await expect(percent).toBeChecked();
  await expect(status(page)).toHaveText(d.journal.planWorkspace.saved);
  expect((await week(page, "2026-12-07")).limits).toEqual({ maxLoss: { type: "percent", value: 2.5 } });
  // Clearing the value removes the limit but keeps the chosen unit for the next value.
  await loss.fill("");
  await expect(status(page)).toHaveText(d.journal.planWorkspace.saved);
  expect((await week(page, "2026-12-07")).limits?.maxLoss).toBeUndefined();
  await expect(percent).toBeChecked();
  await loss.fill("3");
  await expect(status(page)).toHaveText(d.journal.planWorkspace.saved);

  await page.reload(); await openWeek(page, d);
  await expect(page.getByTestId("week-limits")).toHaveAttribute("open", "");
  await expect(loss).toHaveValue("3");
  await expect(percent).toBeChecked();
  expect((await week(page, "2026-12-07")).limits).toEqual({ maxLoss: { type: "percent", value: 3 } });
});

test("weeks with a damaged start date do not break the page and survive edits of another week", async ({ page }) => {
  const damaged = ["not-a-date", "2026-02-30", "2026-12-09"].map(weekStartDate => ({ weekStartDate, goals: ["Kept"], events: [{ id: "e", date: "2026-12-10", text: "x" }], createdAt: at, updatedAt: at }));
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await seed(page, "en", [legacy, ...damaged]); await page.setViewportSize({ width: 1440, height: 900 });
  await openWeek(page, en);
  await page.getByLabel(formatString(en.journal.weekPlan.goal, { n: 1 }), { exact: true }).fill("Valid week");
  await expect(status(page)).toHaveText(en.journal.planWorkspace.saved);
  const stored = (await journal(page)).weekPlans;
  for (const record of damaged) expect(stored.find((w: { weekStartDate: string }) => w.weekStartDate === record.weekStartDate)).toMatchObject(record);
  expect(errors).toEqual([]);
});

for (const [name, limits] of [
  ["an array unit", { maxLoss: { type: ["percent"], value: 150 } }],
  ["a unit with a broken toString", { maxLoss: { type: { toString: null }, value: 2 } }],
  ["a missing loss value", { maxLoss: { type: "percent", value: null } }],
  ["a trade limit with a broken toString", { maxTrades: { toString: null } }],
] as const) {
  test(`a week with ${name} opens protected without errors and is not rewritten`, async ({ page }) => {
    const broken = { weekStartDate: "2026-12-07", goals: ["Kept"], limits, createdAt: at, updatedAt: at };
    const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
    await seed(page, "ru", [broken]); await page.setViewportSize({ width: 390, height: 844 });
    for (let pass = 0; pass < 2; pass++) { // first open, then after a reload
      await page.goto("/journal?tab=plan");
      await expect(root(page).locator("fieldset").first()).toBeEnabled();
      await root(page).getByRole("radio", { name: ru.journal.tradingPlan.weekTab, exact: true }).click();
      await expect(page.getByRole("alert").filter({ hasText: ru.journal.planWorkspace.invalidRecord })).toBeVisible();
      await expect(page.getByTestId("week-plan")).toHaveCount(0);
    }
    expect(await week(page, "2026-12-07")).toEqual(broken);
    expect(errors).toEqual([]);
  });
}

test("an out-of-range percent limit stays editable, is not saved with other edits, and saves once corrected", async ({ page }) => {
  const over = { weekStartDate: "2026-12-07", goals: ["Kept"], limits: { maxLoss: { type: "percent", value: 150 } }, createdAt: at, updatedAt: at };
  const errors: string[] = []; page.on("pageerror", error => errors.push(error.message));
  await seed(page, "en", [over]); await page.setViewportSize({ width: 1440, height: 900 });
  await openWeek(page, en);
  await open(page, "week-limits");
  const loss = page.locator("#week-max-loss");
  await expect(loss).toHaveValue("150");
  await expect(page.getByRole("radio", { name: "%" })).toBeChecked();
  await expect(loss).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator("#week-max-loss-hint")).toHaveText(en.journal.planWorkspace.limitProblems.percentOver100);
  await page.getByLabel(formatString(en.journal.weekPlan.goal, { n: 1 }), { exact: true }).fill("Edited while invalid");
  await expect(status(page)).toHaveText(en.journal.planWorkspace.error);
  expect(await week(page, "2026-12-07")).toEqual(over); // never written with the invalid limit
  await loss.fill("50"); // the corrected value is saved together with the edit kept in the form
  await expect(status(page)).toHaveText(en.journal.planWorkspace.saved);
  await expect(page.locator("#week-max-loss-hint")).toHaveCount(0);
  expect(await week(page, "2026-12-07")).toMatchObject({ goals: ["Edited while invalid"], limits: { maxLoss: { type: "percent", value: 50 } } });
  expect(errors).toEqual([]);
});

test("a week with a malformed section shows the protected record message and is not overwritten", async ({ page }) => {
  const broken = { weekStartDate: "2026-12-07", goals: [], tasks: "not a list", createdAt: at, updatedAt: at };
  await seed(page, "ru", [broken]); await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/journal?tab=plan");
  await expect(root(page).locator("fieldset").first()).toBeEnabled();
  await root(page).getByRole("radio", { name: ru.journal.tradingPlan.weekTab, exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: ru.journal.planWorkspace.invalidRecord })).toBeVisible();
  expect(await week(page, "2026-12-07")).toEqual(broken);
});
