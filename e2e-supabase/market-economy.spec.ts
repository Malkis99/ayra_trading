import { expect, test } from "@playwright/test";
import { marketGuest } from "../e2e/helpers/market";

const mock = "http://127.0.0.1:54329";
const starts = "2026-10-29T12:30:00Z";
const verified = {
  id: "bea:us_gdp:2026-10-29", code: "us_gdp", country: "us", source: "bea", kind: "release",
  status: "released", hidden: false, time_tbd: false, starts_at: starts, reference_period: "2026-Q3",
  release_stage: "advance", actual: "+3.4%", previous: "+2.2%",
  result_meta: { period: "2026-Q3", series: "us_gdp", unit: "percent", adjustment: "official-release", source_updated: starts },
};
const payrolls = {
  ...verified, id: "bls:us_nfp:2026-11-06", code: "us_nfp", source: "bls",
  starts_at: "2026-11-06T13:30:00Z", reference_period: "2026-10", release_stage: "regular",
  actual: "+165K · 4.1%", previous: "+60K",
  result_meta: { period: "2026-10", series: "us_nfp", unit: "thousand-change-and-percent", adjustment: "SA" },
};
const claims = {
  ...verified, id: "dol:us_jobless_claims:2026-11-12", code: "us_jobless_claims", source: "dol",
  starts_at: "2026-11-12T13:30:00Z", reference_period: "2026-11-07", release_stage: "regular",
  actual: "200K", previous: "191K",
  result_meta: { period: "2026-11-07", series: "initial-claims", unit: "thousand", adjustment: "SA", source_updated: "2026-11-12T13:30:00Z" },
};

for (const width of [390, 1440]) {
  test(`economy reads released facts and keeps partial data at ${width}px`, async ({ browser, request }) => {
    const seed = await request.post(mock + "/__test/market-events", { data: [verified] });
    expect(seed.ok()).toBeTruthy();
    await request.get(mock + "/__test/market-events-fail?on=0");
    const { page } = await marketGuest(browser, width);
    // Keep an independent card in error so the regression never depends on the live Treasury response.
    await page.route("**/api/market-economy/monetary?series=yields&range=latest", route =>
      route.fulfill({ status: 503, json: { status: "error", points: [] } }));
    // Public finances own a status + Retry of their own inside the same section; their failure must never be mistaken for the calendar's.
    await page.route("**/api/market-economy/treasury?*", route =>
      route.fulfill({ status: 503, json: { status: "error", points: [] } }));
    const locale = width === 390 ? "ru" : "en";
    await page.addInitScript(lang => {
      localStorage.setItem("ayra_guest_dismissed", "1");
      localStorage.setItem("ayra_lang", lang);
    }, locale);
    await page.clock.setFixedTime(new Date("2026-11-16T10:00:00Z"));
    try {
      await page.goto("/market?tab=economy");
      const gdp = page.getByTestId("economy-us_gdp");
      const fact = gdp.getByText(locale === "ru" ? "+3,4%" : "+3.4%", { exact: true });
      await expect(fact).toBeVisible();
      await expect(gdp.getByText(locale === "ru" ? "+2,2%" : "+2.2%", { exact: true })).toBeVisible();
      await expect(gdp.getByText(/Forecast|Прогноз/)).toHaveCount(0);
      await expect(gdp.getByText(/Not enough data to chart|Недостаточно данных для графика/)).toBeHidden();
      await expect(gdp.locator("summary").filter({ hasText: /История|History/ })).toHaveCount(0);
      await expect(page.getByTestId("economy-us_nfp").getByText(/No verified data|Нет подтверждённых данных/)).toBeVisible();
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      await page.locator("#market-tab-calendar").click();
      await expect(page.getByTestId("market-panel-calendar")).toBeVisible();
      await page.locator("#market-tab-economy").click();
      await expect(fact).toBeVisible();
      await page.reload();
      await expect(fact).toBeVisible();
      await request.post(mock + "/__test/market-events", { data: [verified, payrolls, claims] });
      await page.reload();
      await expect(page.getByTestId("economy-us_nfp").getByText("+165", { exact: true })).toBeVisible();
      await expect(page.getByTestId("economy-us_jobless_claims").getByText("200", { exact: true })).toBeVisible();
      if (process.env.AYRA_ECO_SCREENSHOT_DIR) {
        await page.screenshot({ path: `${process.env.AYRA_ECO_SCREENSHOT_DIR}/economy-${width}.png`, fullPage: true });
      }
      if (width === 390) {
        const yieldsError = page.getByTestId("monetary-yields").getByRole("status");
        await expect(yieldsError).toHaveText("Не удалось обновить данные");
        // The calendar-derived status owns Retry; monetary card statuses have their own sibling buttons.
        // Public finances render their own status + Retry inside the same section, so that subtree is excluded.
        const refreshError = page.locator(
          '//*[@data-testid="market-economy"]//*[@role="status"][not(ancestor::*[@data-testid="market-public-finances"])]',
        ).filter({ has: page.getByRole("button", { name: "Повторить", exact: true }) });
        await expect(page.getByTestId("market-public-finances").getByRole("button", { name: "Повторить", exact: true })).toBeVisible();
        expect((await request.get(mock + "/__test/market-events-fail?on=1")).ok()).toBeTruthy();
        // Refresh the mounted component: reload would discard the cache whose preservation we need to test.
        await page.evaluate(() => window.dispatchEvent(new Event("focus")));
        await expect(refreshError).toContainText("Не удалось обновить данные");
        await expect(fact).toBeVisible();
        await expect(gdp.getByText("+2,2%", { exact: true })).toBeVisible();
        await expect(page.getByTestId("economy-us_nfp").getByText("+165", { exact: true })).toBeVisible();
        await expect(page.getByTestId("economy-us_jobless_claims").getByText("200", { exact: true })).toBeVisible();
        await expect(gdp.getByText(/Подтверждено/)).toHaveCount(0);

        expect((await request.get(mock + "/__test/market-events-fail?on=0")).ok()).toBeTruthy();
        const refreshed = page.waitForResponse(response => {
          const url = new URL(response.url());
          return url.origin === mock && url.pathname === "/rest/v1/market_events"
            && url.searchParams.get("kind") === "eq.release";
        });
        await refreshError.getByRole("button", { name: "Повторить", exact: true }).click();
        const response = await refreshed;
        expect(response.ok()).toBeTruthy();
        expect(await response.json()).toEqual(expect.arrayContaining([verified, payrolls, claims]));
        await expect(refreshError).toHaveCount(0);
        await expect(gdp.getByText(/Подтверждено/)).toBeVisible();
        await expect(fact).toBeVisible();
        await expect(gdp.getByText("+2,2%", { exact: true })).toBeVisible();
        await expect(page.getByTestId("economy-us_nfp").getByText("+165", { exact: true })).toBeVisible();
        await expect(page.getByTestId("economy-us_jobless_claims").getByText("200", { exact: true })).toBeVisible();
        await expect(yieldsError).toHaveText("Не удалось обновить данные");
      }
    } finally {
      await request.get(mock + "/__test/market-events-fail?on=0");
      await page.context().close();
    }
  });
}
