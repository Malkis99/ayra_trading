import { test, expect, type Page } from "@playwright/test";

// AC-1 Academy Foundation: the map of six directions, search and filters, honest «in preparation» topics, Home's
// «Topic of the day», the 16–17 note (owner decision В10) and empty Practice/Progress. Guest data only, no network.

async function visitor(page: Page, lang: "ru" | "en", opts: { minor?: boolean } = {}) {
  await page.addInitScript(({ language, minor }) => {
    (window as unknown as { __AYRA_E2E_AUTH_MOCK__: boolean }).__AYRA_E2E_AUTH_MOCK__ = true;
    if (sessionStorage.getItem("e2e_seeded")) return;
    sessionStorage.setItem("e2e_seeded", "1");
    localStorage.setItem("ayra_guest_dismissed", "1");
    localStorage.setItem("ayra_lang", language);
    if (minor) localStorage.setItem("ayra_demo_v1", JSON.stringify({
      name: "YoungTrader", level: 1, xp: 0, createdAt: "2026-12-01", completedQuestsToday: {}, lastQuestDate: "2026-12-01",
      onboarding: { status: "done", step: 5, subStep: 0, answers: {} },
      profile: { appearance: { skinTone: "skin_fair", hairstyle: "hair_buzz", hairColor: "hair_black", outfit: "outfit_obsidian" }, minorMode: true, timezone: "UTC" },
    }));
  }, { language: lang, minor: !!opts.minor });
}

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const shots = process.env.ACADEMY_SHOTS;

test("RU 1440: six directions, search with filters that survive Back, an honest topic page and its links", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  await page.goto("/academy");
  await expect(page.locator("#academy-tab-knowledge")).toHaveAttribute("aria-selected", "true");
  const directions = page.getByTestId("academy-directions").getByRole("link");
  await expect(directions).toHaveCount(6);
  await expect(directions.first()).toContainText("Основы трейдинга");
  await expect(directions.first()).toContainText("14 тем");
  await expect(directions.nth(3)).toContainText("11 тем");
  await expect(page.locator("main").getByText(/курс/i)).toHaveCount(0);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  if (shots) await page.screenshot({ path: `${shots}/academy-ru-1440.png`, fullPage: true });

  // search: every word must match; RU and EN titles and keywords both work
  const search = page.getByRole("searchbox", { name: "Поиск по темам" });
  await search.fill("размер позиции");
  await expect(page.getByTestId("academy-found")).toHaveText("Найдено: 2");
  await search.fill("CPI");
  await expect(page.getByTestId("academy-topic-row")).toHaveText([/Макроэкономические показатели и ожидания рынка/]);
  await search.fill("несуществующее слово");
  await expect(page.getByText("Ничего не нашлось")).toBeVisible();
  await page.getByRole("button", { name: "Очистить поиск" }).click();
  await expect(directions).toHaveCount(6);

  // filters: direction + level, then reset
  await page.getByLabel("Направление").selectOption({ label: "Управление рисками" });
  await page.getByRole("group", { name: "Уровень" }).getByRole("button", { name: "Продвинутый" }).click();
  await expect(page).toHaveURL(/dir=risk/);
  await expect(page).toHaveURL(/level=3/);
  await expect(page.getByTestId("academy-topic-row")).toHaveText([/Корреляция открытых позиций/, /Риск разорения/]);
  await page.getByRole("button", { name: "Сбросить" }).click();
  await expect(directions).toHaveCount(6);
  await expect(page).not.toHaveURL(/dir=|level=/);

  // a topic from the results; Back returns to the same results
  await search.fill("стоп");
  await expect(page.getByTestId("academy-found")).toHaveText("Найдено: 3");
  await page.getByRole("link", { name: /Размер позиции от стопа/ }).click();
  await expect(page).toHaveURL(/\/academy\/risk\/position-size$/);
  const topic = page.getByTestId("academy-topic");
  await expect(topic.getByRole("heading", { level: 1 })).toHaveText("Размер позиции от стопа");
  await expect(topic.getByTestId("academy-planned")).toContainText("Материал ещё не опубликован");
  await expect(topic).toContainText("Базовый");
  await expect(topic.getByTestId("academy-prerequisites").getByRole("link")).toHaveText([/Риск на сделку, размер позиции/, /Стоимость пункта и размер контракта/]);
  await expect(topic.getByTestId("academy-dependents")).toContainText("Где ставить стоп");
  await expect(topic.getByTestId("academy-minor-note")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Путь" }).getByRole("link")).toHaveText(["Академия", "Управление рисками"]);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  if (shots) await page.screenshot({ path: `${shots}/topic-ru-1440.png`, fullPage: true });
  await page.goBack();
  await expect(page.getByRole("searchbox", { name: "Поиск по темам" })).toHaveValue("стоп");
  await expect(page.getByTestId("academy-found")).toHaveText("Найдено: 3");

  // a prerequisite in another direction, then the direction page with its own switcher and level filter
  await page.goForward();
  await topic.getByRole("link", { name: /Стоимость пункта/ }).click();
  await expect(page).toHaveURL(/\/academy\/basics\/pip-value$/);
  await page.getByRole("navigation", { name: "Путь" }).getByRole("link", { name: "Основы трейдинга" }).click();
  const direction = page.getByTestId("academy-direction");
  await expect(direction.getByRole("heading", { level: 1 })).toHaveText("Основы трейдинга");
  await expect(direction.getByRole("heading", { level: 2 })).toHaveText([/Как устроен рынок/, /Инструменты/, /Счёт и расчёты/, /Торговый процесс/]);
  await expect(direction.getByTestId("academy-topic-row")).toHaveCount(14);
  await direction.getByRole("group", { name: "Уровень" }).getByRole("button", { name: /Средний/ }).click();
  await expect(direction.getByTestId("academy-topic-row")).toHaveCount(5);
  await page.getByRole("navigation", { name: "Направление" }).getByRole("link", { name: "Психология трейдера" }).click();
  await expect(page).toHaveURL(/\/academy\/psychology$/);
  await expect(page.getByRole("link", { name: "Психология трейдера" })).toHaveAttribute("aria-current", "page");
});

test("keyboard only: search, open a result, Practice and Progress are honestly empty", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  await page.goto("/academy");
  await page.getByRole("searchbox", { name: "Поиск по темам" }).focus();
  await page.keyboard.type("просадка");
  await expect(page.getByTestId("academy-topic-row")).toHaveCount(2);
  // the direction select, the level group, reset, then the first result
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press("Tab");
    if (await page.evaluate(() => document.activeElement?.getAttribute("data-testid") === "academy-topic-row")) break;
  }
  await expect(page.locator(":focus")).toContainText("Серия убытков, просадка и риск разорения");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/academy\/risk\/drawdown-and-recovery$/);

  // Practice is a real section since AC-3 (e2e/academy-practice.spec.ts); Progress (AC-4a) starts empty and invents nothing
  await page.goto("/academy?tab=progress");
  const panel = page.getByRole("tabpanel");
  await expect(panel).toContainText("Прогресса пока нет");
  await expect(panel).not.toContainText(/\d/); // no invented counts, scores or percentages
  await panel.getByRole("button", { name: "К карте тем" }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/tab=knowledge$/);
  await expect(page.getByTestId("academy-directions").getByRole("link")).toHaveCount(6);
  await page.goto("/academy?tab=practice");
  await expect(page.getByRole("tabpanel").getByTestId("academy-practice-row")).toHaveCount(12);
});

test("Home's «Topic of the day» opens its topic; backtest topics lead to the one Backtest address; unknown addresses say so", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  await page.goto("/");
  const card = page.locator("main .card", { has: page.getByText("Тема дня") }).first();
  const title = (await card.locator(".text-sm.font-semibold").innerText()).trim();
  await card.getByRole("link", { name: "Открыть тему" }).click();
  await expect(page).toHaveURL(/\/academy\/[a-z]+\/[a-z-]+$/);
  await expect(page.getByTestId("academy-topic").getByRole("heading", { level: 1 })).toHaveText(title);
  expect(["topic_journal", "topic_market_structure", "topic_price_action", "topic_risk_mgmt", "topic_basics", "topic_psychology", "topic_discipline"])
    .toContain(await page.getByTestId("academy-topic").getAttribute("data-topic-id"));

  await page.goto("/academy/discipline/backtest-as-a-rule-check");
  await page.getByRole("link", { name: "Открыть Бэктест" }).click();
  await expect(page).toHaveURL(/\/academy\?tab=backtests$/);
  await expect(page.locator("#academy-tab-backtests")).toHaveAttribute("aria-selected", "true");

  // addresses outside the map: a clear «no such topic» with the way back (no invented topic page)
  for (const url of ["/academy/risk/no-such-topic", "/academy/no-such-direction", "/academy/risk/order-types"]) {
    await page.goto(url);
    await expect(page.getByTestId("academy-not-found"), url).toContainText("Такой темы нет");
    await expect(page.getByTestId("academy-topic")).toHaveCount(0);
  }
  await page.getByRole("link", { name: "К карте тем" }).click();
  await expect(page.getByTestId("academy-directions").getByRole("link")).toHaveCount(6);
});

test("16–17 mode: the explanation stays, a note says leverage practice will be limited; other topics carry no note", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await visitor(page, "ru", { minor: true });
  await page.goto("/academy/risk/leverage-as-risk");
  await expect(page.getByTestId("academy-minor-note")).toContainText("В режиме 16–17 практика с плечом");
  await expect(page.getByTestId("academy-planned")).toBeVisible();
  await page.goto("/academy/risk/position-size");
  await expect(page.getByTestId("academy-planned")).toBeVisible();
  await expect(page.getByTestId("academy-minor-note")).toHaveCount(0);
});

for (const lang of ["ru", "en"] as const) {
  test(`${lang.toUpperCase()} 360: home, direction and topic fit the phone; nothing of the other language`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await visitor(page, lang);
    const foreign = lang === "en" ? /[А-Яа-яЁё]/ : /\b(Knowledge|Practice|Progress|topics?)\b/;
    for (const url of ["/academy", "/academy/technical", "/academy/fundamental/reading-a-release"]) {
      await page.goto(url);
      await expect(page.locator("main")).toBeVisible();
      await expect(page.getByTestId(url === "/academy" ? "academy-knowledge" : url.split("/").length === 3 ? "academy-direction" : "academy-topic")).toBeVisible();
      expect(await overflow(page), url).toBeLessThanOrEqual(0);
      const text = await page.locator("main [data-testid^='academy-']").first().innerText();
      expect(text, url).not.toMatch(foreign);
      if (shots) await page.screenshot({ path: `${shots}/${url === "/academy" ? "academy" : url.split("/").length === 3 ? "direction" : "topic"}-${lang}-360.png`, fullPage: true });
    }
    if (lang === "en") {
      await page.goto("/academy");
      await expect(page.getByRole("tab")).toHaveText(["Knowledge", "Practice", "Progress", "Backtest"]);
      await page.getByRole("searchbox", { name: "Search topics" }).fill("стоп");
      await expect(page.getByTestId("academy-topic-row").first()).toContainText("Order types, execution, spread and slippage");
    }
  });
}
test("unknown tab redirects to knowledge map", async ({ page }) => {
  await visitor(page, "ru");
  await page.goto("/academy");
  // The dictionary really is RU here, so a silent language switch cannot hide behind id-only checks.
  await expect(page.getByRole("tab")).toHaveText(["Знания", "Практика", "Прогресс", "Бэктест"]);
  // Every Object.prototype member is included: a plain-object lookup would resolve inherited names.
  const unknownTabs = [...new Set([...Object.getOwnPropertyNames(Object.prototype), "unknown"])];
  await expect(unknownTabs).toContain("constructor");
  await expect(unknownTabs).toContain("hasOwnProperty");
  await expect(unknownTabs).toContain("unknown");
  for (const tab of unknownTabs) {
    await page.goto(`/academy?tab=${tab}`);
    await page.waitForURL(/tab=knowledge/);
    const url = new URL(page.url());
    expect(url.searchParams.get("tab"), tab).toBe("knowledge");
    // Exactly one tab is selected, and it is Knowledge.
    const selected = page.locator('[role="tab"][aria-selected="true"]');
    await expect(selected, tab).toHaveCount(1);
    await expect(page.getByRole("tab", { selected: true }), tab).toHaveCount(1);
    await expect(page.getByRole("tab", { selected: true }), tab).toHaveText("Знания");
    await expect(page.locator("#academy-tab-knowledge"), tab).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#academy-tab-knowledge"), tab).toHaveAttribute("aria-controls", "academy-panel-knowledge");
    for (const id of ["knowledge", "practice", "progress", "backtests"]) {
      await expect(page.locator(`#academy-tab-${id}`), `${tab} ${id}`).toHaveAttribute("aria-selected", id === "knowledge" ? "true" : "false");
      await expect(page.locator(`#academy-tab-${id}`), `${tab} ${id}`).toHaveAttribute("aria-controls", `academy-panel-${id}`);
    }
    // The Knowledge map is actually rendered with its six directions.
    await expect(page.locator("#academy-panel-knowledge"), tab).toBeVisible();
    await expect(page.locator("#academy-panel-knowledge"), tab).toHaveAttribute("aria-labelledby", "academy-tab-knowledge");
    await expect(page.getByRole("tabpanel"), tab).toHaveCount(1);
    await expect(page.getByTestId("academy-knowledge"), tab).toBeVisible();
    await expect(page.getByTestId("academy-directions").getByRole("link"), tab).toHaveCount(6);
    await expect(page.getByRole("searchbox", { name: "Поиск по темам" }), tab).toBeVisible();
    await expect(page.getByRole("tab"), tab).toHaveCount(4);
    // No other section's panel is rendered.
    for (const id of ["knowledge", "practice", "progress", "backtests"]) {
      await expect(page.locator(`#academy-panel-${id}`), `${tab} ${id}`).toHaveCount(id === "knowledge" ? 1 : 0);
    }
  }
});

test("addresses from the task open the knowledge map (or stay) with the correct selected tab", async ({ page }) => {
  await visitor(page, "ru");
  // The six addresses from the task: unknown ones open Knowledge, legacy/known ones stay as-is.
  const cases: Array<{ query: string | null; active: string; urlContains: RegExp; label: string }> = [
    { query: null, active: "knowledge", urlContains: /tab=knowledge$/, label: "Знания" },
    { query: "courses", active: "knowledge", urlContains: /tab=courses$/, label: "Знания" },
    { query: "constructor", active: "knowledge", urlContains: /tab=knowledge$/, label: "Знания" },
    { query: "__proto__", active: "knowledge", urlContains: /tab=knowledge$/, label: "Знания" },
    { query: "toString", active: "knowledge", urlContains: /tab=knowledge$/, label: "Знания" },
    { query: "unknown", active: "knowledge", urlContains: /tab=knowledge$/, label: "Знания" },
    { query: "knowledge", active: "knowledge", urlContains: /tab=knowledge$/, label: "Знания" },
    { query: "practice", active: "practice", urlContains: /tab=practice$/, label: "Практика" },
    { query: "progress", active: "progress", urlContains: /tab=progress$/, label: "Прогресс" },
    { query: "backtests", active: "backtests", urlContains: /tab=backtests$/, label: "Бэктест" },
  ];
  expect(cases.map((c) => c.query)).toEqual([null, "courses", "constructor", "__proto__", "toString", "unknown", "knowledge", "practice", "progress", "backtests"]);
  for (const { query, active, urlContains, label } of cases) {
    const url = query === null ? "/academy" : `/academy?tab=${query}`;
    const name = query === null ? "/academy" : query;
    await page.goto(url);
    await expect(page).toHaveURL(urlContains);
    const selected = page.locator('[role="tab"][aria-selected="true"]');
    await expect(selected, name).toHaveCount(1);
    await expect(page.getByRole("tab", { selected: true }), name).toHaveText(label);
    await expect(page.locator("#academy-panel-" + active), name).toBeVisible();
    await expect(page.getByRole("tabpanel"), name).toHaveCount(1);
    await expect(page.getByRole("tab"), name).toHaveCount(4);
  }
});

test("known tabs stay in URL and show correct content", async ({ page }) => {
  await visitor(page, "ru");
  await page.goto("/academy");
  await expect(page.getByRole("tab")).toHaveText(["Знания", "Практика", "Прогресс", "Бэктест"]);
  const tabIds = ["knowledge", "practice", "progress", "backtests"] as const;
  const cases: Array<{ query: string; active: (typeof tabIds)[number]; label: string }> = [
    { query: "knowledge", active: "knowledge", label: "Знания" },
    { query: "practice", active: "practice", label: "Практика" },
    { query: "progress", active: "progress", label: "Прогресс" },
    { query: "backtests", active: "backtests", label: "Бэктест" },
    { query: "courses", active: "knowledge", label: "Знания" },
  ];
  expect(cases.map((c) => c.query)).toEqual(["knowledge", "practice", "progress", "backtests", "courses"]);
  for (const { query, active, label } of cases) {
    await page.goto(`/academy?tab=${query}`);
    await expect(page).toHaveURL(new RegExp(`[?&]tab=${query}$`));
    const selected = page.locator('[role="tab"][aria-selected="true"]');
    await expect(selected, query).toHaveCount(1);
    await expect(page.getByRole("tab", { selected: true }), query).toHaveCount(1);
    await expect(page.getByRole("tab", { selected: true }), query).toHaveText(label);
    for (const id of tabIds) {
      await expect(page.locator(`#academy-tab-${id}`), `${query} ${id}`).toHaveAttribute("aria-selected", id === active ? "true" : "false");
      await expect(page.locator(`#academy-tab-${id}`), `${query} ${id}`).toHaveAttribute("aria-controls", `academy-panel-${id}`);
    }
    const panel = page.getByRole("tabpanel");
    await expect(panel, query).toHaveCount(1);
    await expect(panel, query).toHaveAttribute("id", `academy-panel-${active}`);
    await expect(panel, query).toHaveAttribute("aria-labelledby", `academy-tab-${active}`);
    await expect(page.locator(`#academy-panel-${active}`), query).toBeVisible();
    for (const id of tabIds) {
      await expect(page.locator(`#academy-panel-${id}`), `${query} ${id}`).toHaveCount(id === active ? 1 : 0);
    }
    if (active === "knowledge") {
      await expect(page.getByTestId("academy-knowledge"), query).toBeVisible();
      await expect(page.getByTestId("academy-directions").getByRole("link"), query).toHaveCount(6);
      await expect(page.getByRole("searchbox", { name: "Поиск по темам" }), query).toBeVisible();
    } else if (active === "practice") {
      await expect(page.getByTestId("academy-practice"), query).toBeVisible();
      await expect(page.getByRole("tabpanel").getByTestId("academy-practice-row"), query).toHaveCount(12);
    } else if (active === "progress") {
      await expect(page.getByTestId("academy-progress"), query).toBeVisible();
      await expect(panel, query).toContainText("Прогресса пока нет");
      await expect(panel, query).not.toContainText(/\d/);
    } else {
      await expect(panel, query).toContainText("в разработке");
    }
  }
});
