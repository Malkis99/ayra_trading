import { test, expect, type Page } from "@playwright/test";

// AC-2 Academy Knowledge Foundation: the twelve published materials — reading, contents, expandable notes, sources,
// moving between topics, RU/EN at 360 and 1440. Guest data only, no network beyond the app.

async function visitor(page: Page, lang: "ru" | "en") {
  await page.addInitScript((language) => {
    (window as unknown as { __AYRA_E2E_AUTH_MOCK__: boolean }).__AYRA_E2E_AUTH_MOCK__ = true;
    if (sessionStorage.getItem("e2e_seeded")) return;
    sessionStorage.setItem("e2e_seeded", "1");
    localStorage.setItem("ayra_guest_dismissed", "1");
    localStorage.setItem("ayra_lang", language);
  }, lang);
}
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const shots = process.env.ACADEMY_SHOTS;

const PUBLISHED = [
  "/academy/basics/market-participants", "/academy/basics/order-types",
  "/academy/technical/trend-and-range", "/academy/technical/liquidity-and-price-behavior",
  "/academy/fundamental/gdp-inflation-employment", "/academy/fundamental/policy-rate",
  "/academy/psychology/confirmation-anchoring-survivorship", "/academy/psychology/fomo-and-impulse",
  "/academy/risk/risk-in-money-and-percent", "/academy/risk/drawdown-and-recovery",
  "/academy/discipline/trading-plan", "/academy/discipline/trade-journal",
];

test("RU 1440: from the map to a published material, its contents, examples, sources and the next topic", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  await page.goto("/academy");
  const risk = page.getByTestId("academy-directions").getByRole("link", { name: /Управление рисками/ });
  await expect(risk).toContainText("2 с материалом");
  await risk.click();
  const row = page.getByTestId("academy-topic-row").filter({ hasText: "Риск на сделку, размер позиции" });
  await expect(row.locator("[data-state]")).toHaveAttribute("data-state", "published");
  await expect(page.getByTestId("academy-topic-row").filter({ hasText: "Размер позиции от стопа" }).locator("[data-state]")).toHaveAttribute("data-state", "planned");
  await row.click();

  const topic = page.getByTestId("academy-topic");
  await expect(topic).toHaveAttribute("data-state", "published");
  await expect(topic.getByRole("heading", { level: 1 })).toHaveText("Риск на сделку, размер позиции и соотношение риска к прибыли");
  await expect(topic.getByTestId("academy-material-meta")).toContainText("Версия 1.2 · редакционная проверка 03.12.2026");
  await expect(topic.getByTestId("academy-planned")).toHaveCount(0);
  await expect(topic.getByRole("heading", { name: "Вы научитесь" })).toBeVisible();

  // contents on the side: every section and the three closing parts; a click lands on the section
  const toc = page.getByTestId("academy-toc");
  await expect(toc.getByRole("link")).toHaveText(["Плановый риск: сумма до стопа", "Размер позиции", "Соотношение риска к прибыли", "Математическое ожидание", "Типичные ошибки", "Главное", "Источники"]);
  await toc.getByRole("link", { name: "Типичные ошибки" }).click();
  await expect(page).toHaveURL(/#mistakes$/);
  await expect(page.locator("#mistakes")).toBeInViewport();

  // the worked example and the claim kinds are there; the figure is described for screen readers
  await expect(topic).toContainText("100 ÷ 300 = 0,333… → вниз до шага 0,01 = 0,33 лота.");
  await expect(topic.locator("[data-claim=method]").first()).toContainText("Методика");
  await expect(topic.getByRole("img", { name: /При 1R нужно 50% прибыльных/ })).toBeVisible();
  // the planned risk is not a guaranteed loss: the stop-order fact is backed by the SEC bulletin
  await expect(topic.locator("[data-claim=fact]").first()).toContainText("не гарантирует его точный размер");
  await expect(topic).toContainText("35 × 10 × 0,33 = 115,50 $.");
  await expect(page.locator("#sources").getByRole("link")).toHaveAttribute("href", /^https:\/\/www\.investor\.gov\//);
  await expect(page.locator("#sources")).toContainText("проверено 03.12.2026");
  // the fact points at its own source: [1] leads to that entry of the list
  const ref = topic.locator("[data-claim=fact]").first().getByRole("link", { name: /^Источник 1: Investor Bulletin: Stop, Stop-Limit/ });
  await expect(ref).toHaveText("[1]");
  await ref.click();
  await expect(page).toHaveURL(/#source-secStopOrders$/);
  await expect(page.locator("#source-secStopOrders")).toBeInViewport();
  await expect(topic).toContainText("Не является финансовой рекомендацией");
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  if (shots) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: `${shots}/material-ru-1440.png` });
  }

  // reading on: the next topic of the direction is still in preparation and says so
  await topic.getByTestId("academy-next-prev").getByRole("link", { name: /Следующая тема/ }).click();
  await expect(page).toHaveURL(/\/academy\/risk\/position-size$/);
  await expect(page.getByTestId("academy-topic")).toHaveAttribute("data-state", "planned");
  await page.getByTestId("academy-next-prev").getByRole("link", { name: /Предыдущая тема/ }).click();
  await expect(page).toHaveURL(/\/academy\/risk\/risk-in-money-and-percent$/);
  await page.getByRole("link", { name: "Все темы направления «Управление рисками»" }).click();
  await expect(page).toHaveURL(/\/academy\/risk$/);
});

test("sources open the primary documents in a new tab, with the date they were checked", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  await page.goto("/academy/fundamental/policy-rate");
  const sources = page.locator("#sources");
  const links = sources.getByRole("link");
  await expect(links).toHaveCount(9);
  for (const link of await links.all()) {
    await expect(link).toHaveAttribute("href", /^https:\/\/www\.(federalreserve\.gov|newyorkfed\.org|ecb\.europa\.eu)\//);
    await expect(link).toHaveAttribute("target", "_blank");
    await expect(link).toHaveAttribute("rel", /noopener/);
  }
  await expect(sources).toContainText("проверено 03.12.2026");
  // facts point at a source kind label; the interpretations are marked as such
  await expect(page.locator("[data-claim=fact]").first()).toContainText("Факт");
  await expect(page.locator("[data-claim=interpretation]").first()).toContainText("Интерпретация");
  // every fact names the exact source behind it; the target range, the actual rate and the tool rates are separate
  const facts = page.locator("[data-claim=fact]");
  for (const fact of await facts.all()) await expect(fact.getByTestId("academy-claim-sources").getByRole("link").first()).toHaveAttribute("href", /^#source-/);
  await expect(page.locator("#which-rate")).toContainText("Эффективная ставка (EFFR)");
  await expect(facts.filter({ hasText: "медиана, взвешенная по объёму" }).getByRole("link", { name: /Effective Federal Funds Rate/ })).toHaveCount(1);
});

test("the AC-1 address of the trade journal topic still works: it redirects to the topic's new place", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  const response = await page.goto("/academy/basics/trade-journal");
  await expect(page).toHaveURL(/\/academy\/discipline\/trade-journal$/);
  expect(response?.request().redirectedFrom()?.url()).toMatch(/\/academy\/basics\/trade-journal$/);
  const topic = page.getByTestId("academy-topic");
  await expect(topic).toHaveAttribute("data-topic-id", "topic_journal");
  await expect(topic).toHaveAttribute("data-state", "published");
  await expect(topic.getByRole("heading", { level: 1 })).toHaveText("Ведение журнала и объективный разбор торговых решений");
  // the review table judges process and outcome separately, without calling a profit «earned»
  await expect(topic).not.toContainText("Заслуженный");
  await expect(topic).toContainText("Одна сделка не доказывает, что план хорош");
});

test("keyboard: an expandable note opens with Enter; the liquidity topic keeps ICT/SMC as an approach", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  await page.goto("/academy/basics/order-types");
  const summary = page.locator("details summary", { hasText: "Когда проскальзывание особенно вероятно" });
  await expect(page.getByText("Открытие рынка после выходных (гэп).")).toBeHidden();
  await summary.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Открытие рынка после выходных (гэп).")).toBeVisible();
  await expect(page.getByRole("img", { name: /покупка 4 лотов забирает 2 лота по 1,1002/ })).toBeVisible();

  await page.goto("/academy/technical/liquidity-and-price-behavior");
  const approach = page.locator("[data-claim=approach]");
  await expect(approach).toContainText("Торговый подход");
  await expect(approach).toContainText("ICT и Smart Money (SMC)");
  await expect(page.getByText("Ни одна торговая школа — ICT, SMC, классический Price Action — не гарантирует прибыли.", { exact: false })).toBeVisible();
  await expect(page.locator("[data-claim=fact]").filter({ hasText: "ценовым каскадам" }).getByRole("link", { name: /Stop-Loss Orders and Price Cascades/ })).toHaveCount(1);
  await expect(page.locator("[data-claim=fact]").filter({ hasText: /ICT|SMC/ })).toHaveCount(0);
});

test("EN 360: a material reads on a phone — folded contents, no Russian, no sideways page scroll", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await visitor(page, "en");
  await page.goto("/academy/risk/drawdown-and-recovery");
  const topic = page.getByTestId("academy-topic");
  await expect(topic.getByRole("heading", { level: 1 })).toHaveText("Losing streaks, drawdown and risk of ruin");
  await expect(page.getByTestId("academy-toc")).toBeHidden();
  const contents = page.getByTestId("academy-toc-mobile");
  await contents.getByText("Contents").click();
  await contents.getByRole("link", { name: "Risk of ruin" }).click();
  await expect(page).toHaveURL(/#ruin$/);
  await expect(page.locator("#ruin")).toBeInViewport();
  await page.locator("summary", { hasText: "How the numbers were calculated" }).click();
  await expect(topic).toContainText("Every sequence of wins and losses over 200 trades");
  await expect(topic).toContainText("5% risk — 10.7%");
  expect(await topic.innerText()).not.toMatch(/[А-Яа-яЁё]/);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  if (shots) { await page.evaluate(() => window.scrollTo(0, 0)); await page.screenshot({ path: `${shots}/material-en-360.png` }); }
});

// every label of every figure stays inside its view box (the page not overflowing does not prove that)
const clippedFigureText = (page: Page) => page.locator("[data-testid=academy-material] svg").evaluateAll((svgs) => svgs.flatMap((svg) => {
  const box = (svg as SVGSVGElement).viewBox.baseVal;
  return [...svg.querySelectorAll("text")].map((t) => ({ text: t.textContent, b: (t as SVGTextElement).getBBox() }))
    .filter(({ b }) => b.x < box.x - 0.5 || b.y < box.y - 0.5 || b.x + b.width > box.x + box.width + 0.5 || b.y + b.height > box.y + box.height + 0.5)
    .map(({ text }) => text);
}));

for (const [lang, width] of [["ru", 360], ["en", 360], ["ru", 1440], ["en", 1440]] as const) {
  test(`${lang.toUpperCase()} ${width}: all twelve published materials open, fit the screen, keep figure labels whole and are in one language`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
    await visitor(page, lang);
    for (const url of PUBLISHED) {
      await page.goto(url);
      const topic = page.getByTestId("academy-topic");
      await expect(topic, url).toHaveAttribute("data-state", "published");
      await expect(page.getByTestId("academy-material").locator("section").first(), url).toBeVisible();
      expect(await overflow(page), url).toBeLessThanOrEqual(0);
      expect(await clippedFigureText(page), url).toEqual([]);
      // sources keep their original (English) titles; everything else must be in the reader's language
      const text = (await page.locator("[data-testid=academy-material] section:not(#sources)").allInnerTexts()).join("\n");
      if (lang === "en") expect(text, url).not.toMatch(/[А-Яа-яЁё]/);
      else expect(text, url).not.toMatch(/\b(the|and|with|you)\b/);
      if (shots && url.endsWith("trade-journal")) await page.screenshot({ path: `${shots}/journal-${lang}-${width}.png` });
    }
  });
}
