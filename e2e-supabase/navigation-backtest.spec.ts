import { expect, test } from "@playwright/test";
import { marketGuest } from "../e2e/helpers/market";

for (const width of [360, 390, 1440]) for (const lang of ["ru", "en"] as const) {
  test(`Backtest has one home in Academy ${width} ${lang}`, async ({ browser }) => {
    const { page } = await marketGuest(browser, width);
    // AC-1 (owner decision В1, 2026-12-03): Knowledge · Practice · Progress · Backtest
    const labels = lang === "ru" ? ["Знания", "Практика", "Прогресс", "Бэктест"] : ["Knowledge", "Practice", "Progress", "Backtest"];
    const backtestLabel = labels[3];
    try {
      await page.addInitScript(language => { localStorage.setItem("ayra_guest_dismissed", "1"); localStorage.setItem("ayra_lang", language); }, lang);
      await page.goto("/market");
      const marketTabs = page.getByRole("tablist", { name: lang === "ru" ? "Разделы рынка" : "Market sections", exact: true }).getByRole("tab");
      await expect(marketTabs).toHaveText(lang === "ru"
        ? ["Обзор", "График", "Календарь", "Новости", "Экономика", "Список наблюдения"]
        : ["Overview", "Chart", "Calendar", "News", "Economy", "Watchlist"]);
      // Overview categories are a separate tablist, not additional Market destinations.
      await expect(page.getByRole("tablist", { name: lang === "ru" ? "Категории" : "Categories", exact: true }).getByRole("tab")).toHaveText(lang === "ru"
        ? ["Валюты", "Индексы", "Крипта", "Сырьё и металлы", "Облигации и доходности"]
        : ["Forex", "Indices", "Crypto", "Commodities and metals", "Bonds and yields"]);
      await expect(page.getByRole("tab", { name: /Бэктест|Backtest/ })).toHaveCount(0);
      if (process.env.AYRA_BACKTEST_SCREENSHOTS && width !== 390)
        await page.screenshot({ path: `${process.env.AYRA_BACKTEST_SCREENSHOTS}/market-${width}-${lang}.png` });
      await page.goto("/market?tab=backtest");
      await expect(page).toHaveURL(/\/academy\?tab=backtests$/);
      const backtests = page.getByRole("tab", { name: backtestLabel, exact: true });
      await expect(backtests).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("tab")).toHaveText(labels);
      await expect(page.getByRole("tabpanel")).toContainText(backtestLabel);
      await expect(page.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", "academy-tab-backtests");
      await page.reload();
      await expect(backtests).toHaveAttribute("aria-selected", "true");
      await page.goBack();
      await expect(page).toHaveURL(/\/market$/);
      await page.goForward();
      await expect(backtests).toHaveAttribute("aria-selected", "true");
      // A real Next Link to the same pathname clears the query-selected tab; Back restores it.
      await page.getByRole("link", { name: lang === "ru" ? "Академия" : "Academy", exact: true }).first().click();
      await expect(page).toHaveURL(/\/academy$/);
      await expect(page.getByRole("tab", { name: labels[0], exact: true })).toHaveAttribute("aria-selected", "true");
      await page.goBack(); await expect(backtests).toHaveAttribute("aria-selected", "true");

      await page.getByRole("tab", { name: labels[0], exact: true }).click();
      await expect(page).toHaveURL(/tab=knowledge$/);
      await expect(page.getByRole("tabpanel").getByRole("searchbox")).toBeVisible();
      await page.getByRole("tab", { name: labels[2], exact: true }).click();
      await expect(page).toHaveURL(/tab=progress$/);
      await expect(page.getByRole("tabpanel")).toContainText(labels[2]);
      await page.goBack(); await expect(page.getByRole("tab", { name: labels[0], exact: true })).toHaveAttribute("aria-selected", "true");
      await page.goBack(); await expect(backtests).toHaveAttribute("aria-selected", "true");
      await page.goForward(); await expect(page.getByRole("tab", { name: labels[0], exact: true })).toHaveAttribute("aria-selected", "true");

      await backtests.focus(); await page.keyboard.press("ArrowLeft");
      await expect(page.getByRole("tab", { name: labels[2], exact: true })).toBeFocused();
      await expect(page).toHaveURL(/tab=progress$/);
      await page.keyboard.press("Home"); await expect(page).toHaveURL(/tab=knowledge$/);
      await page.keyboard.press("End"); await expect(backtests).toBeFocused();
      await expect(page).toHaveURL(/tab=backtests$/);
      await page.keyboard.press("ArrowRight"); await expect(page).toHaveURL(/tab=knowledge$/);
      await page.keyboard.press("ArrowLeft"); await expect(backtests).toBeFocused();
      await expect(page).toHaveURL(/tab=backtests$/);
      await page.keyboard.press("Tab"); await expect(page.getByRole("tabpanel")).toBeFocused();
      // Locale is independent of the URL-selected Academy section.
      await page.getByRole("button", { name: lang === "ru" ? "EN" : "RU", exact: true }).click();
      await expect(page.locator("#academy-tab-backtests")).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("tabpanel")).toContainText(lang === "ru" ? "Backtest" : "Бэктест");
      await page.getByRole("button", { name: lang.toUpperCase(), exact: true }).click();
      await expect(page.getByRole("tabpanel")).toContainText(backtestLabel);
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      if (process.env.AYRA_BACKTEST_SCREENSHOTS && width !== 390)
        await page.screenshot({ path: `${process.env.AYRA_BACKTEST_SCREENSHOTS}/academy-${width}-${lang}.png` });
    } finally { await page.context().close(); }
  });
}

test("legacy Backtest URL redirects on the server without JavaScript and keeps a fixed destination", async ({ request }) => {
  const response = await request.get("/market?tab=backtest", { maxRedirects: 0 });
  expect(response.status()).toBe(308);
  expect(new URL(response.headers().location, "http://localhost:3001").pathname).toBe("/academy");
  expect(new URL(response.headers().location, "http://localhost:3001").searchParams.get("tab")).toBe("backtests");
  const extra = await request.get("/market?tab=backtest&returnTo=https%3A%2F%2Fexample.org", { maxRedirects: 0 });
  const destination = new URL(extra.headers().location, "http://localhost:3001");
  expect(extra.status()).toBe(308);
  expect(destination.origin).toBe("http://localhost:3001");
  expect(destination.pathname).toBe("/academy");
  expect(destination.searchParams.get("tab")).toBe("backtests");
  expect((await request.get("/market?tab=chart", { maxRedirects: 0 })).status()).toBe(200);
});

test("Academy direct links open their sections, old ?tab=courses opens Knowledge, unknown tabs default safely", async ({ browser }) => {
  const { page } = await marketGuest(browser, 390);
  try {
    await page.addInitScript(() => { localStorage.setItem("ayra_guest_dismissed", "1"); localStorage.setItem("ayra_lang", "en"); });
    // Practice holds the AC-3 exercise sets; its intro says nothing is saved
    for (const [tab, text] of [["practice", "Exercises on the published materials"], ["progress", "Progress is not tracked yet"], ["backtests", "Section under development (T13)."]]) {
      await page.goto(`/academy?tab=${tab}`);
      await expect(page.locator(`#academy-tab-${tab}`)).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("tabpanel")).toContainText(text);
    }
    for (const url of ["/academy", "/academy?tab=courses", "/academy?tab=knowledge", "/academy?tab=unknown"]) {
      await page.goto(url);
      await expect(page.locator("#academy-tab-knowledge")).toHaveAttribute("aria-selected", "true");
      await expect(page.getByRole("tabpanel").getByRole("searchbox")).toBeVisible();
      await expect(page.getByRole("tab")).toHaveCount(4);
    }
  } finally { await page.context().close(); }
});
