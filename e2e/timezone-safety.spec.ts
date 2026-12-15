import { test, expect, type BrowserContext, type ConsoleMessage, type Page } from "@playwright/test";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";

/**
 * TIMEZONE-SAFETY (#306): a profile zone this browser does not know (damaged data, an old save, a newer IANA id) never
 * breaks a page. Dates are shown in the device zone, the saved zone is never rewritten, a known zone is used unchanged,
 * and only the settings' zone picker says the saved zone is not supported.
 */
const DEVICE = "Europe/London"; // the browser's own zone: the display fallback
test.use({ timezoneId: DEVICE, reducedMotion: "reduce" });

const today = "2026-12-10";
const iso = (d: string, hm: string) => `${d}T${hm}:00.000Z`;
const prev = "2026-12-08";
const UNKNOWN = "Mars/Olympus_Mons";

function game(profileZone: unknown, over: Record<string, unknown> = {}) {
  const profile: Record<string, unknown> = { appearance: { skinTone: "skin_fair", hairstyle: "hair_buzz", hairColor: "hair_black", outfit: "outfit_obsidian" }, minorMode: false };
  if (profileZone !== OMIT) profile.timezone = profileZone;
  return {
    name: "ZoneTester", level: 3, xp: 50, coins: 40, createdAt: "2026-10-01", lastQuestDate: today,
    onboarding: { status: "done", step: 5, subStep: 0, answers: {} }, profile,
    completedQuestsToday: { q_riskcheck: { source: "self", at: iso(today, "09:00"), xp: 30, coins: 0 } },
    history: [
      { questId: "q_riskcheck", questTitle: "Risk", category: "Mental", xp: 30, coins: 0, completedAt: prev, at: iso(prev, "09:00") },
      { questId: "q_riskcheck", questTitle: "Risk", category: "Mental", xp: 30, coins: 0, completedAt: today, at: iso(today, "09:00") },
    ],
    questDays: [{ v: 1, day: prev, mode: "trading", catalogVersion: 2, core: ["q_riskcheck"], bonus: [], offered: ["q_riskcheck"], done: { q_riskcheck: { source: "self", at: iso(prev, "09:00"), xp: 30, coins: 0 } }, passed: [], replaced: [], modeChanges: [{ to: "study", at: iso(prev, "07:00") }], restDay: false, shieldUsed: false, totals: { xp: 30, coins: 0, selfXp: 30, quests: 1 }, recordedAt: iso(today, "05:00") }],
    personalRuns: [{ id: "pq_zone_1", questId: "pqq_zone", category: "habits", verification: "self", title: "Zone run", goal: "g", dailyAction: "a", startState: "s", expectedResult: "e", startDay: "2026-12-05", createdAt: iso("2026-12-05", "08:00"), status: "active", marks: [{ day: "2026-12-06", savedOn: "2026-12-06", at: iso("2026-12-06", "10:00"), source: "self" }] }],
    ...over,
  };
}
const OMIT = Symbol("no zone field");
const trade = (id: string, openedAt: string) => ({ id, accountId: "usd", instrument: "EURUSD", direction: "long", openedAt, closedAt: openedAt, entryPrice: 1.1, exitPrice: 1.11, size: 1, pnl: 100, status: "closed", createdAt: openedAt, updatedAt: openedAt });
function journal(trades = [trade("t1", iso(today, "08:00"))]) {
  return {
    schemaVersion: 6,
    accounts: [{ id: "usd", name: "Main USD", type: "personal", currency: "USD", startBalance: 10000, platform: "manual", createdAt: "2026-01-01T00:00:00Z" }],
    trades, strategies: [], noTrades: [], weekPlans: [],
    plans: [{ date: today, bias: [], levels: [], events: [], checklist: [{ key: "bias_defined", done: false }], prepConfirmedAt: iso(today, "07:00"), firstSavedAt: iso(prev, "20:00"), createdAt: iso(prev, "20:00"), updatedAt: iso(today, "07:00") }],
    notes: [{ id: "n1", body: "note", tags: [], pinned: false, createdAt: iso(today, "10:00"), updatedAt: iso(today, "10:00") }],
  };
}

/** Seeds once for the whole context: every new tab reads what the first one saved. */
async function seed(ctx: BrowserContext, savedGame: Record<string, unknown>, lang: "ru" | "en" = "ru", savedJournal = journal()) {
  await ctx.addInitScript(({ g, j, lang }) => {
    if (localStorage.getItem("tz306-seeded")) return;
    localStorage.clear();
    localStorage.setItem("tz306-seeded", "1");
    localStorage.setItem("ayra_guest_dismissed", "1"); localStorage.setItem("ayra_lang", lang);
    localStorage.setItem("ayra_demo_v1", JSON.stringify(g));
    localStorage.setItem("ayra_journal_v1", JSON.stringify(j));
  }, { g: savedGame, j: savedJournal, lang });
}

/** Errors a page reports: uncaught ones and render errors React logs (a crashed tree emits no pageerror). */
function watch(page: Page) {
  const errors: string[] = [];
  // WebKit reports the cancelled RSC prefetches of a navigation as errors: noise, not the app (PR #303 audit)
  const noise = (text: string) => /due to access control checks|Failed to load resource/.test(text);
  page.on("pageerror", (e) => { if (!noise(e.message)) errors.push(`pageerror: ${e.message}`); });
  page.on("console", (m: ConsoleMessage) => { if (m.type() === "error" && !noise(m.text())) errors.push(`console: ${m.text().slice(0, 300)}`); });
  return errors;
}
async function open(page: Page, url: string) {
  await page.goto(url);
  // the server markup is visible before hydration; a render crash comes with the client: wait for it to settle
  await page.waitForLoadState("networkidle");
  await expect(page.locator("main").first()).toBeVisible();
  await expect(page.getByText(/Application error|client-side exception/i)).toHaveCount(0);
}
const savedZone = (page: Page) => page.evaluate(() => {
  const g = JSON.parse(localStorage.getItem("ayra_demo_v1") || "{}");
  return { has: !!g.profile && "timezone" in g.profile, zone: g.profile?.timezone ?? null };
});
const savedPlans = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1") || "{}").plans);
const fmt = (zone: string, at: string, lang = "ru") => new Intl.DateTimeFormat(lang === "ru" ? "ru-RU" : "en-US", { hour: "2-digit", minute: "2-digit", timeZone: zone }).format(new Date(at));

const ALL_PAGES = [
  "/", "/journal?tab=dashboard", "/journal?tab=trades", "/journal?tab=plan", "/journal?tab=notes", "/journal?tab=reports",
  "/quests?tab=today", "/quests?tab=week", "/quests?tab=history", "/quests?tab=path",
  "/market", "/profile", "/profile?tab=stats", "/settings/journal",
];
const KEY_PAGES = ["/journal?tab=dashboard", "/journal?tab=trades", "/quests?tab=today", "/quests?tab=history", "/market", "/settings/journal"];

test.describe("a saved profile zone this browser does not know", () => {
  for (const lang of ["ru", "en"] as const) {
    test(`every page opens without errors (${lang}); the saved zone stays as saved`, async ({ context, page }) => {
      test.setTimeout(180_000);
      await page.clock.setFixedTime(new Date(iso(today, "12:00")));
      await seed(context, game(UNKNOWN), lang);
      const errors = watch(page);
      for (const url of ALL_PAGES) await open(page, url);
      expect(errors).toEqual([]);
      expect(await savedZone(page)).toEqual({ has: true, zone: UNKNOWN });
    });
  }

  for (const [name, zone] of [["a number", 42], ["an object", { id: "UTC" }], ["a padded id", " UTC"], ["an array", ["UTC"]]] as const) {
    test(`a damaged zone (${name}) opens the key pages without errors, warns in the settings and is kept verbatim`, async ({ context, page }) => {
      await page.clock.setFixedTime(new Date(iso(today, "12:00")));
      await seed(context, game(zone));
      const errors = watch(page);
      for (const url of KEY_PAGES) await open(page, url);
      await expect(page.getByTestId("journal-settings-timezone-unsupported")).toBeVisible();
      expect(errors).toEqual([]);
      expect(await savedZone(page)).toEqual({ has: true, zone });
    });
  }

  // migrateState reads "" and null as «not chosen» and takes the device zone (the picker's documented contract): the
  // saved value is either still the same or that default once the game is saved — never anything else
  for (const [name, zone] of [["an empty string", ""], ["null", null]] as const) {
    test(`an unset zone (${name}) opens the key pages without errors; only the documented device default may replace it`, async ({ context, page }) => {
      await page.clock.setFixedTime(new Date(iso(today, "12:00")));
      await seed(context, game(zone));
      const errors = watch(page);
      for (const url of KEY_PAGES) await open(page, url);
      expect(errors).toEqual([]);
      expect([zone, DEVICE]).toContainEqual((await savedZone(page)).zone);
      await expect(page.getByTestId("journal-settings-timezone-unsupported")).toHaveCount(0);
    });
  }

  test("an old profile without a zone field (legacy top-level zone; no zone at all) opens without errors", async ({ browser }) => {
    for (const saved of [{ ...game(OMIT), timezone: "Asia/Tbilisi" }, { ...game(OMIT), timezone: UNKNOWN }, game(OMIT)]) {
      const context = await browser.newContext({ timezoneId: DEVICE });
      const page = await context.newPage();
      await page.clock.setFixedTime(new Date(iso(today, "12:00")));
      await seed(context, saved);
      const errors = watch(page);
      for (const url of KEY_PAGES) await open(page, url);
      expect(errors).toEqual([]);
      await context.close();
    }
  });

  test("dates are shown in the device zone; the dashboard checklist still refuses to write", async ({ context, page }) => {
    await page.clock.setFixedTime(new Date(iso(today, "12:00")));
    await seed(context, game(UNKNOWN));
    const errors = watch(page);
    await open(page, "/journal?tab=trades");
    await expect(page.getByTestId("trades-table")).toContainText(fmt(DEVICE, iso(today, "08:00")));
    await open(page, `/quests?tab=history&day=${prev}`);
    await expect(page.getByTestId("day-panel").getByTestId("day-quest-q_riskcheck")).toContainText(fmt(DEVICE, iso(prev, "09:00")));
    await open(page, "/journal?tab=dashboard");
    const plansBefore = await savedPlans(page);
    const box = page.getByTestId("today-panel").getByRole("checkbox").first();
    await box.click();
    await expect(page.getByTestId("today-panel").getByRole("alert")).toHaveText(ru.journal.planWorkspace.error);
    expect(await savedPlans(page)).toEqual(plansBefore);
    expect(errors).toEqual([]);
  });
});

test.describe("known zones are used unchanged", () => {
  for (const [zone, label] of [["UTC", "UTC"], ["Asia/Tbilisi", "Tbilisi"], ["America/New_York", "New York"]] as const) {
    test(`${label}: trade and quest times in the profile zone, no warning anywhere`, async ({ context, page }) => {
      await page.clock.setFixedTime(new Date(iso(today, "12:00")));
      await seed(context, game(zone));
      const errors = watch(page);
      await open(page, "/journal?tab=trades");
      await expect(page.getByTestId("trades-table")).toContainText(fmt(zone, iso(today, "08:00")));
      await open(page, `/quests?tab=history&day=${prev}`);
      await expect(page.getByTestId("day-panel").getByTestId("day-quest-q_riskcheck")).toContainText(fmt(zone, iso(prev, "09:00")));
      await open(page, "/settings/journal");
      await expect(page.getByTestId("journal-settings-timezone-unsupported")).toHaveCount(0);
      expect(errors).toEqual([]);
      expect(await savedZone(page)).toEqual({ has: true, zone });
    });
  }

  test("America/New_York across the DST changes (2026-03-08, 2026-11-01): wall-clock times are right", async ({ context, page }) => {
    await page.clock.setFixedTime(new Date("2026-11-01T18:00:00Z"));
    const trades = [trade("dst_spring_a", "2026-03-08T06:30:00Z"), trade("dst_spring_b", "2026-03-08T07:30:00Z"), trade("dst_fall_a", "2026-11-01T05:30:00Z"), trade("dst_fall_b", "2026-11-01T06:30:00Z")];
    await seed(context, game("America/New_York", { lastQuestDate: "2026-11-01" }), "ru", journal(trades));
    const errors = watch(page);
    await open(page, "/journal?tab=trades");
    const table = page.getByTestId("trades-table");
    // the fall-back day: 01:30 EDT then 01:30 EST; the spring day: 01:30 EST then 03:30 EDT (02:30 never exists)
    await expect(table).toContainText("01:30");
    await expect(table).toContainText("03:30");
    await expect(table).not.toContainText("02:30");
    expect(trades.map((t) => fmt("America/New_York", t.openedAt))).toEqual(["01:30", "03:30", "01:30", "01:30"]);
    expect(errors).toEqual([]);
  });
});

test.describe("the settings' zone picker", () => {
  for (const [lang, dict] of [["ru", ru], ["en", en]] as const) {
    test(`says the saved zone is not supported and offers to pick again (${lang}); choosing a zone clears it`, async ({ context, page }) => {
      await page.clock.setFixedTime(new Date(iso(today, "12:00")));
      await seed(context, game(UNKNOWN), lang);
      const errors = watch(page);
      // no warning outside the settings
      for (const url of ["/journal?tab=dashboard", "/quests?tab=today", "/market"]) {
        await open(page, url);
        await expect(page.getByText(dict.journalSettings.timezoneUnsupported.split("{zone}")[0].trim())).toHaveCount(0);
      }
      await open(page, "/settings/journal");
      const warning = page.getByTestId("journal-settings-timezone-unsupported");
      await expect(warning).toHaveText(dict.journalSettings.timezoneUnsupported.replace("{zone}", UNKNOWN));
      // the picker shows the saved id as it is, not a made-up «UTC»
      await expect(page.getByTestId("journal-settings-timezone").getByTestId("timezone-select")).toContainText(UNKNOWN);
      expect(await savedZone(page)).toEqual({ has: true, zone: UNKNOWN });
      // the user picks a zone: saved, the warning goes
      const select = page.getByTestId("journal-settings-timezone").getByTestId("timezone-select");
      await select.click();
      await expect(page.getByRole("listbox")).toBeVisible();
  await page.getByRole("searchbox").or(page.getByPlaceholder(/Поиск|Search/)).first().fill("Tbilisi");
      await page.getByRole("listbox").getByRole("option", { name: /Tbilisi|Тбилиси|Georgia|Грузия/ }).first().click();
      await expect(warning).toHaveCount(0);
      await expect.poll(async () => (await savedZone(page)).zone).toBe("Asia/Tbilisi");
      expect(errors).toEqual([]);
    });
  }
});

test("another tab fixes the zone: this tab follows without a reload and without errors", async ({ context, page }) => {
  await page.clock.setFixedTime(new Date(iso(today, "12:00")));
  await seed(context, game(UNKNOWN));
  const errors = watch(page);
  await open(page, "/journal?tab=trades");
  const table = page.getByTestId("trades-table");
  await expect(table).toContainText(fmt(DEVICE, iso(today, "08:00")));
  const other = await context.newPage();
  await other.clock.setFixedTime(new Date(iso(today, "12:00")));
  const otherErrors = watch(other);
  await open(other, "/settings/journal");
  await other.getByTestId("journal-settings-timezone").getByTestId("timezone-select").click();
  await expect(other.getByRole("listbox")).toBeVisible();
  await other.getByRole("searchbox").or(other.getByPlaceholder(/Поиск|Search/)).first().fill("Tbilisi");
  await other.getByRole("listbox").getByRole("option", { name: /Tbilisi|Тбилиси|Georgia|Грузия/ }).first().click();
  await expect.poll(async () => (await savedZone(other)).zone).toBe("Asia/Tbilisi");
  await expect(table).toContainText(fmt("Asia/Tbilisi", iso(today, "08:00")));
  // and back to a damaged value written by another version: this tab keeps working
  await other.evaluate((zone) => {
    const g = JSON.parse(localStorage.getItem("ayra_demo_v1")!);
    g.profile.timezone = zone; g.rev = (g.rev ?? 0) + 1000;
    localStorage.setItem("ayra_demo_v1", JSON.stringify(g));
  }, UNKNOWN);
  await page.reload();
  await expect(page.getByTestId("trades-table")).toContainText(fmt(DEVICE, iso(today, "08:00")));
  expect([...errors, ...otherErrors]).toEqual([]);
});

test("midnight: the dashboard date moves to the next day in the profile zone and, for an unknown zone, in the device zone", async ({ browser }) => {
  for (const [zone, before, after] of [
    ["Asia/Tbilisi", "2026-12-10T19:59:00Z", "2026-12-10T20:01:00Z"], // 23:59 → 00:01 in Tbilisi (UTC+4)
    [UNKNOWN, "2026-12-10T23:59:00Z", "2026-12-11T00:01:00Z"], // device zone London (UTC+0 in December)
  ] as const) await test.step(zone, async () => {
    const context = await browser.newContext({ timezoneId: DEVICE });
    const page = await context.newPage();
    await seed(context, game(zone));
    const errors = watch(page);
    const date = (at: string) => new Intl.DateTimeFormat("ru", { timeZone: zone === UNKNOWN ? DEVICE : zone, weekday: "long", day: "numeric", month: "long" }).format(new Date(at));
    await page.clock.setFixedTime(new Date(before));
    await open(page, "/journal?tab=dashboard");
    await expect(page.getByTestId("today-panel").locator("header time")).toHaveText(date(before));
    await page.clock.setFixedTime(new Date(after));
    await page.reload();
    await expect(page.getByTestId("today-panel").locator("header time")).toHaveText(date(after));
    expect(date(before)).not.toBe(date(after));
    expect(errors).toEqual([]);
    await context.close();
  });
});

test.describe("layouts with an unknown zone", () => {
  for (const width of [320, 360, 390, 768, 1440, 1920]) {
    for (const lang of ["ru", "en"] as const) {
      test(`${width}px ${lang}: dashboard, quests and the settings warning without errors or horizontal scroll`, async ({ context, page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.clock.setFixedTime(new Date(iso(today, "12:00")));
        await seed(context, game(UNKNOWN), lang);
        const errors = watch(page);
        for (const url of ["/journal?tab=dashboard", "/quests?tab=today", "/settings/journal"]) {
          await open(page, url);
          expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
        }
        await expect(page.getByTestId("journal-settings-timezone-unsupported")).toBeVisible();
        expect(errors).toEqual([]);
      });
    }
  }
});
