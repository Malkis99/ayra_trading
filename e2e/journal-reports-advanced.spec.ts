import { test, expect, type Page } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";
import { mkdirSync, readFileSync } from "node:fs";

async function seed(page: Page, lang = "ru") {
  await seedJournalV2(page, lang);
  await page.clock.setFixedTime(new Date("2026-12-01T12:00:00Z"));
  await page.addInitScript(() => {
    if (sessionStorage.getItem("reports-seeded")) return;
    sessionStorage.setItem("reports-seeded", "1");
    const raw = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
    raw.trades.forEach((t: Record<string, unknown>, i: number) => {
      t.riskPercent = [0.25, 1, undefined, 2.01][i];
      t.session = ["london", "newyork", "other", "asia"][i];
      if (i < 2) {
        t.strategyId = "strategy";
        t.strategyVersion = i + 1;
      }
      t.openedAt = new Date(Date.parse(t.closedAt as string) - 3600000).toISOString();
    });
    raw.notes = [
      {
        id: "backtest",
        title: "Synthetic EURUSD study",
        body: "Synthetic historical study, with manual observations rather than any live trading signal.",
        templateKey: "backtest",
        tags: [],
        pinned: false,
        createdAt: "2026-11-28T12:00:00Z",
        updatedAt: "2026-11-28T12:00:00Z",
        backtest: {
          instrument: "EURUSD",
          timeframe: "H1",
          setup: "Synthetic setup",
          periodFrom: "2026-11-10",
          periodTo: "2026-11-27",
          setups: 10,
          wins: 6,
          losses: 3,
          breakeven: 1,
          avgWinR: 2,
          avgLossR: -1,
        },
      },
    ];
    localStorage.setItem("ayra_journal_v1", JSON.stringify(raw));
  });
}
for (const lang of ["ru", "en"] as const)
  for (const width of [360, 390, 768, 1024, 1440])
    test(`Reports ${lang} ${width}: every section is functional, read-only and responsive`, async ({
      page,
    }) => {
      const d = lang === "ru" ? ru : en,
        t = d.journal.reports2,
        errors: string[] = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await seed(page, lang);
      await page.setViewportSize({ width, height: 1000 });
      await page.goto("/journal?tab=reports");
      await expect(page.getByTestId("reports-metric-net")).toContainText("+3.25 R");
      await expect(page.getByRole("heading", { name: t.title, exact: true })).toHaveCount(0);
      await expect(page.getByTestId("reports-freshness")).toBeHidden();
      await expect(page.getByText(t.sample, { exact: true })).toBeHidden();
      await expect(page.getByLabel(t.period, { exact: true })).toBeVisible();
      await page.getByTestId("reports-more-filters").locator("[data-report-control]").click();
      for (const name of [t.instrument, t.strategy, t.direction, t.session]) {
        await expect(page.getByLabel(name, { exact: true })).toBeVisible();
      }
      await expect(
        page.getByTestId("reports-account-picker").locator("[data-report-control]")
      ).toBeVisible();
      await expect(
        page.getByTestId("reports-export").getByRole("button", { name: t.exportShort, exact: true })
      ).toHaveText(t.exportShort);
      const controls = page.getByTestId("reports-filters");
      const accountControl = page
        .getByTestId("reports-account-picker")
        .locator("[data-report-control]");
      const periodControl = controls.getByLabel(t.period, { exact: true });
      expect((await accountControl.boundingBox())!.height).toBe(
        (await periodControl.boundingBox())!.height
      );
      expect(await accountControl.evaluate((el) => getComputedStyle(el).fontSize)).toBe(
        await periodControl.evaluate((el) => getComputedStyle(el).fontSize)
      );
      const arrow = await accountControl.evaluate((el) => {
        const s = getComputedStyle(el);
        return { image: s.backgroundImage, size: s.backgroundSize, position: s.backgroundPosition };
      });
      expect(arrow.image).toContain("data:image/svg+xml");
      for (const select of await controls.locator("select").all()) {
        expect(
          await select.evaluate((el) => {
            const s = getComputedStyle(el);
            return {
              image: s.backgroundImage,
              size: s.backgroundSize,
              position: s.backgroundPosition,
            };
          })
        ).toEqual(arrow);
        expect(await select.evaluate((el) => getComputedStyle(el).appearance)).toBe("none");
      }
      await accountControl.hover();
      expect(await accountControl.evaluate((el) => getComputedStyle(el).backgroundImage)).toBe(
        arrow.image
      );
      const unitSelect = page.getByLabel(t.unit, { exact: true });
      await unitSelect.hover();
      await unitSelect.focus();
      expect(await unitSelect.evaluate((el) => getComputedStyle(el).backgroundImage)).toBe(
        arrow.image
      );
      await unitSelect.evaluate((el) => ((el as HTMLSelectElement).disabled = true));
      expect(await unitSelect.evaluate((el) => getComputedStyle(el).backgroundImage)).toBe(
        arrow.image
      );
      await expect(unitSelect).toHaveCSS("opacity", "0.45");
      await unitSelect.evaluate((el) => ((el as HTMLSelectElement).disabled = false));
      await page.getByTestId("reports-methodology").locator("summary").click();
      await expect(page.getByTestId("reports-freshness")).toContainText(t.profileTimezone);
      await expect(page.getByTestId("reports-freshness")).toContainText("UTC+4");
      await expect(page.getByTestId("reports-advanced")).not.toContainText("Asia/Tbilisi");
      if (process.env.AYRA_REPORTS_SCREENS) {
        mkdirSync(process.env.AYRA_REPORTS_SCREENS, { recursive: true });
        await page.getByTestId("reports-methodology").screenshot({
          path: `${process.env.AYRA_REPORTS_SCREENS}/${lang}-${width}-methodology.png`,
        });
        await controls.screenshot({
          path: `${process.env.AYRA_REPORTS_SCREENS}/${lang}-${width}-filters.png`,
        });
      }
      await page.getByTestId("reports-methodology").locator("summary").click();
      const before = await page.evaluate(() =>
        JSON.parse(localStorage.getItem("ayra_journal_v1")!)
      );
      for (const id of [
        "overview",
        "time",
        "symbols",
        "risk",
        "strategies",
        "comparison",
        "backtests",
        "process",
      ]) {
        await page.getByTestId("reports-section-" + id).click();
        if (id === "time")
          await expect(page.getByRole("heading", { name: t.heatmap })).toBeVisible();
        if (id === "backtests")
          await expect(
            page.getByRole("cell", { name: "Synthetic setup", exact: true })
          ).toBeVisible();
        if (id === "backtests") {
          const block = page.getByTestId("reports-backtests");
          await expect(block).toContainText(t.backtestIntro);
          await expect(block.getByRole("link", { name: t.academy, exact: true })).toHaveAttribute(
            "href",
            "/academy?tab=backtests"
          );
          await expect(
            page
              .getByTestId("reports-export")
              .getByRole("button", { name: t.exportShort, exact: true })
          ).toBeEnabled();
          await page
            .getByTestId("reports-export")
            .getByRole("button", { name: t.exportShort, exact: true })
            .click();
          await expect(
            page.getByRole("button", { name: t.exportBacktests, exact: true })
          ).toBeEnabled();
          await page.keyboard.press("Escape");
          await page.getByTestId("reports-backtest-note").locator("summary").click();
          await expect(block.getByText(t.backtestLimit, { exact: true })).toBeVisible();
          if (process.env.AYRA_REPORTS_SCREENS)
            await block.screenshot({
              path: `${process.env.AYRA_REPORTS_SCREENS}/${lang}-${width}-backtests.png`,
            });
        }
        if (id === "process") await expect(page.getByTestId("process-matrix")).toBeVisible();
        if (id === "comparison") {
          await page.getByLabel(t.compareKind, { exact: true }).selectOption("direction");
          await page.getByRole("checkbox", { name: t.long, exact: true }).check();
          await page.getByRole("checkbox", { name: t.short, exact: true }).check();
          await expect(page.getByTestId("reports-table")).toBeVisible();
        }
        if (["symbols", "risk", "strategies"].includes(id))
          await expect(page.getByTestId("reports-table")).toBeVisible();
        for (const control of await page.getByTestId("reports-advanced").locator("select").all())
          expect(await control.evaluate((el) => getComputedStyle(el).backgroundImage)).toBe(
            arrow.image
          );
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true
        );
        if (
          process.env.AYRA_REPORTS_SCREENS &&
          [
            "overview",
            "time",
            "symbols",
            "risk",
            "strategies",
            "comparison",
            "backtests",
            "process",
          ].includes(id) &&
          ((lang === "ru" && width === 390) ||
            (lang === "en" && width === 1440) ||
            (id === "overview" && (width === 390 || width === 1440)))
        ) {
          mkdirSync(process.env.AYRA_REPORTS_SCREENS, { recursive: true });
          await page.screenshot({
            path: `${process.env.AYRA_REPORTS_SCREENS}/${lang}-${width}-${id}.png`,
            fullPage: true,
          });
          const exportTrigger = page
            .getByTestId("reports-export")
            .getByRole("button", { name: t.exportShort, exact: true });
          await exportTrigger.scrollIntoViewIfNeeded();
          await exportTrigger.click();
          await page.screenshot({
            path: `${process.env.AYRA_REPORTS_SCREENS}/${lang}-${width}-${id}-export.png`,
          });
          await page.keyboard.press("Escape");
          if (id === "overview") {
            await page.screenshot({
              path: `${process.env.AYRA_REPORTS_SCREENS}/${lang}-${width}-toolbar.png`,
            });
            await page
              .getByRole("heading", { name: t.daily, exact: true })
              .scrollIntoViewIfNeeded();
            await page.screenshot({
              path: `${process.env.AYRA_REPORTS_SCREENS}/${lang}-${width}-curves.png`,
            });
            await page.getByTestId("reports-advanced").scrollIntoViewIfNeeded();
          }
        }
      }
      expect(
        await page.evaluate(() => JSON.parse(localStorage.getItem("ayra_journal_v1")!))
      ).toEqual(before);
      expect(errors).toEqual([]);
    });

test("Reports: intersection, comparable units, recovery after reload, drill-down and raw CSV", async ({
  page,
  context,
}) => {
  await seed(page);
  await page.goto("/journal?tab=reports");
  const t = ru.journal.reports2;
  await expect(page.getByTestId("reports-metric-net")).toContainText("+3.25 R");
  await expect(page.getByTestId("reports-filters")).toBeVisible();
  await page.getByLabel(t.unit, { exact: true }).selectOption("money");
  await expect(page.getByTestId("reports-metric-net")).toContainText("—");
  await page.getByTestId("reports-account-picker").locator("[data-report-control]").click();
  await page.getByRole("checkbox", { name: "Main USD · USD", exact: true }).check();
  await page.getByTestId("reports-account-picker").locator("[data-report-control]").click();
  await page.getByTestId("reports-more-filters").locator("[data-report-control]").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel(t.search, { exact: true })).toBeVisible();
  await expect(page.getByTestId("reports-metric-net")).toContainText("250");
  await page.getByLabel(t.search, { exact: true }).fill("EURUSD");
  await page.getByLabel(t.session, { exact: true }).selectOption("london");
  await expect(page.getByTestId("reports-metric-net")).toContainText("200");
  await page.getByTestId("reports-more-filters").locator("[data-report-control]").focus();
  await page.keyboard.press("Escape");
  await expect(page.getByLabel(t.search, { exact: true })).toBeHidden();
  await page.getByTestId("reports-section-symbols").click();
  await expect(page.getByTestId("reports-table")).toContainText("EURUSD");
  await expect(page.getByLabel(t.search, { exact: true })).toHaveValue("EURUSD");
  await page.getByTestId("reports-more-filters").locator("[data-report-control]").click();
  await page.getByLabel(t.source, { exact: true }).selectOption("import");
  await expect(
    page.getByTestId("reports-empty").getByText(t.symbols, { exact: true })
  ).toBeVisible();
  await page.getByLabel(t.source, { exact: true }).selectOption("manual");
  const dl = page.waitForEvent("download");
  await page
    .getByTestId("reports-export")
    .getByRole("button", { name: t.exportShort, exact: true })
    .click();
  await page.getByRole("button", { name: t.exportTrades, exact: true }).click();
  const download = await dl,
    csv = readFileSync((await download.path())!, "utf8");
  expect(csv).toContain("EURUSD");
  expect(csv).not.toContain("XAUUSD");
  expect(csv).toContain('"200"');
  await page.getByTestId("reports-section-overview").click();
  await page.getByTestId("reports-metric-net").click();
  const drill = page.getByTestId("reports-drilldown");
  await expect(drill).toBeVisible();
  await drill
    .getByRole("row")
    .filter({ has: page.getByRole("cell", { name: "EURUSD", exact: true }) })
    .getByRole("button", { name: t.open, exact: true })
    .click();
  await expect(page.getByTestId("trade-quick-view")).toBeVisible();
  await expect(drill).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("trade-quick-view")).toHaveCount(0);
  await expect(page.getByLabel(t.search, { exact: true })).toHaveValue("EURUSD");
  await expect(page.getByTestId("reports-metric-net")).toBeFocused();
  await page.getByRole("button", { name: t.reset, exact: true }).click();
  await context.setOffline(true);
  await page.getByTestId("reports-section-risk").click();
  await expect(page.getByTestId("reports-table")).toBeVisible();
  await context.setOffline(false);
  await page.reload();
  await expect(page.getByTestId("reports-metric-net")).toContainText("+3.25 R");
});

test("Reports: time views, heatmap observations, strategy revisions and comparison", async ({
  page,
}) => {
  await seed(page, "en");
  await page.goto("/journal?tab=reports");
  const t = en.journal.reports2;
  await page.getByTestId("reports-section-time").click();
  for (const title of [t.weekday, t.months, t.hours, t.duration, t.sessions]) {
    await page.getByRole("button", { name: title, exact: true }).click();
    await expect(page.getByTestId("reports-table")).toBeVisible();
  }
  await page.getByLabel(t.heatmap, { exact: true }).selectOption("count");
  const cell = page.getByRole("button", { name: /Saturday 02:00 · 2$/ });
  await expect(cell).toBeEnabled();
  await cell.click();
  await expect(page.getByTestId("reports-drilldown")).toContainText("EURUSD");
  await page.keyboard.press("Escape");
  await page.getByTestId("reports-section-strategies").click();
  await expect(page.getByTestId("reports-table")).toContainText("Version 1");
  await expect(page.getByTestId("reports-table")).toContainText("Version 2");
  await page.getByTestId("reports-section-comparison").click();
  await page.getByLabel(t.compareKind, { exact: true }).selectOption("direction");
  await page.getByRole("checkbox", { name: "Long", exact: true }).check();
  await page.getByRole("checkbox", { name: "Short", exact: true }).check();
  await expect(page.getByTestId("reports-table")).toBeVisible();
  const dl = page.waitForEvent("download");
  await page
    .getByTestId("reports-export")
    .getByRole("button", { name: t.exportShort, exact: true })
    .click();
  await page.getByRole("button", { name: t.exportTable, exact: true }).click();
  const csv = readFileSync((await (await dl).path())!, "utf8");
  expect(csv).toContain("Long");
  expect(csv).toContain("Short");
});

for (const count of [1, 4, 12, 20])
  test(`Reports rankings: ${count} trades, coverage, currencies and empty state`, async ({
    page,
  }) => {
    await seed(page);
    await page.goto("/journal?tab=reports");
    const t = ru.journal.reports2;
    const install = async (kind: "complete" | "partial" | "unknown" | "mixed" | "empty") => {
      await page.evaluate(
        ({ count, kind }) => {
          const raw = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
          const base = raw.trades[0];
          raw.trades =
            kind === "empty"
              ? []
              : Array.from({ length: count }, (_, i) => ({
                  ...base,
                  id: `ranking-${i}`,
                  instrument: "AAA",
                  accountId: "usd",
                  pnlMoney: 100,
                  rMultiple: 1,
                  result: "win",
                }));
          if (kind === "partial") {
            delete raw.trades[count - 1].pnlMoney;
            delete raw.trades[count - 1].rMultiple;
          }
          if (kind === "unknown") {
            delete raw.trades[count - 1].result;
          }
          if (kind === "mixed")
            raw.trades.push({
              ...base,
              id: "ranking-eur",
              instrument: "BBB",
              accountId: "eur",
              pnlMoney: 200,
              rMultiple: 2,
              result: "win",
            });
          localStorage.setItem("ayra_journal_v1", JSON.stringify(raw));
        },
        { count, kind }
      );
      await page.reload();
      await page.getByTestId("reports-section-symbols").click();
      await page.getByLabel(t.unit, { exact: true }).selectOption("money");
    };
    const rank = (id: string) => page.getByTestId(`reports-ranking-${id}`);
    await install("complete");
    for (const id of ["best", "worst", "active", "winRate"]) {
      await expect(rank(id)).toBeEnabled();
      await expect(rank(id)).toContainText("AAA");
      await expect(rank(id)).toContainText(
        `${count} ${count === 1 ? t.tradeOne : count === 4 ? t.tradeFew : t.tradeMany}`
      );
    }
    await expect(rank("best")).toContainText(`${t.coverage}: ${count}/${count}`);
    await expect(rank("winRate")).toContainText(
      new Intl.NumberFormat("ru", { style: "percent", maximumFractionDigits: 1 }).format(1)
    );
    await install("partial");
    await expect(rank("best")).toBeDisabled();
    await expect(rank("worst")).toBeDisabled();
    await expect(rank("best")).toContainText(t.unknown);
    await expect(rank("active")).toBeEnabled();
    await expect(rank("winRate")).toBeEnabled();
    await install("unknown");
    await expect(rank("best")).toBeEnabled();
    await expect(rank("winRate")).toBeDisabled();
    await expect(rank("winRate")).toContainText(t.unknown);
    await install("mixed");
    await expect(rank("best")).toBeDisabled();
    await expect(rank("worst")).toBeDisabled();
    await expect(rank("active")).toBeEnabled();
    await expect(rank("winRate")).toContainText("AAA");
    await page.getByLabel(t.unit, { exact: true }).selectOption("R");
    await expect(rank("best")).toBeEnabled();
    await expect(rank("worst")).toBeEnabled();
    await expect(rank("best")).toContainText(count === 1 ? "BBB" : "AAA");
    await install("empty");
    await expect(page.getByTestId("reports-rankings")).toHaveCount(0);
    await expect(
      page.getByTestId("reports-empty").getByText(t.symbols, { exact: true })
    ).toBeVisible();
  });

for (const [lang, width] of [
  ["ru", 390],
  ["en", 1440],
] as const)
  test(`Reports Backtests empty layout ${lang} ${width}`, async ({ page }) => {
    const t = (lang === "ru" ? ru : en).journal.reports2;
    await seed(page, lang);
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/journal?tab=reports");
    await page.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
      raw.notes = [];
      localStorage.setItem("ayra_journal_v1", JSON.stringify(raw));
    });
    await page.reload();
    await page.getByTestId("reports-section-backtests").click();
    const block = page.getByTestId("reports-backtests");
    await expect(
      page.getByTestId("reports-export").getByRole("button", { name: t.exportShort, exact: true })
    ).toBeDisabled();
    await expect(
      block.getByTestId("reports-empty").getByText(t.backtests, { exact: true })
    ).toBeVisible();
    await expect(block.getByRole("link", { name: t.academy, exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true
    );
    if (process.env.AYRA_REPORTS_SCREENS)
      await block.screenshot({
        path: `${process.env.AYRA_REPORTS_SCREENS}/${lang}-${width}-backtests-empty.png`,
      });
  });

for (const [lang, width] of [
  ["ru", 390],
  ["en", 1440],
] as const)
  test(`Reports consistency: keyboard, CSV types and eight empty sections ${lang}`, async ({
    page,
  }) => {
    const t = (lang === "ru" ? ru : en).journal.reports2;
    await seed(page, lang);
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/journal?tab=reports");
    const controls = page.getByTestId("reports-filters"),
      account = page.getByTestId("reports-account-picker"),
      summary = account.locator("[data-report-control]"),
      period = page.getByLabel(t.period, { exact: true });
    await period.focus();
    expect(await period.evaluate((el) => getComputedStyle(el).boxShadow)).toBe("none");
    await expect(period).toHaveCSS("outline-width", "2px");
    if (process.env.AYRA_REPORTS_SCREENS)
      await controls.screenshot({
        path: `${process.env.AYRA_REPORTS_SCREENS}/${lang}-${width}-filters-focus.png`,
      });
    await period.click();
    if (process.env.AYRA_REPORTS_SCREENS)
      await page.screenshot({
        path: `${process.env.AYRA_REPORTS_SCREENS}/${lang}-${width}-period-open-native.png`,
      });
    await page.keyboard.press("Escape");
    await summary.focus();
    await page.keyboard.press("Enter");
    await expect(account.locator("[data-report-control]")).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Tab");
    await expect(account.getByRole("button", { name: t.allAccounts, exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    const usd = account.getByRole("checkbox", { name: "Main USD · USD", exact: true });
    await expect(usd).toBeFocused();
    await page.keyboard.press("Space");
    await expect(usd).toBeChecked();
    if (process.env.AYRA_REPORTS_SCREENS)
      await page.screenshot({
        path: `${process.env.AYRA_REPORTS_SCREENS}/${lang}-${width}-account-open.png`,
      });
    await page.keyboard.press("Escape");
    await expect(account.locator("[data-report-control]")).toHaveAttribute(
      "aria-expanded",
      "false"
    );
    await expect(summary).toBeFocused();
    await summary.press("Enter");
    await expect(usd).toBeChecked();
    await page.keyboard.press("Escape");
    const more = page.getByTestId("reports-more-filters");
    await more.locator("[data-report-control]").focus();
    await page.keyboard.press("Enter");
    await expect(page.getByLabel(t.search, { exact: true })).toBeVisible();
    await page.getByLabel(t.search, { exact: true }).focus();
    await page.keyboard.press("Escape");
    await expect(more.locator("[data-report-control]")).toBeFocused();
    await period.selectOption("custom");
    await page.getByLabel(t.from, { exact: true }).fill("2026-11-01");
    await page.getByLabel(t.to, { exact: true }).fill("2026-12-01");
    await expect(page.getByTestId("reports-metric-net")).toContainText("+2.50 R");
    const exp = page
      .getByTestId("reports-export")
      .getByRole("button", { name: t.exportShort, exact: true });
    await exp.focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: t.exportTrades, exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(exp).toBeFocused();
    await page.getByRole("button", { name: t.reset, exact: true }).click();
    await page.getByTestId("reports-section-backtests").click();
    const download = page.waitForEvent("download");
    await exp.click();
    await page.getByRole("button", { name: t.exportBacktests, exact: true }).click();
    const csv = readFileSync((await (await download).path())!, "utf8");
    expect(csv).toContain('"EURUSD"');
    expect(csv).toContain('"10"');
    expect(csv).toContain('"0.9"');
    await page.evaluate(() => {
      const raw = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
      raw.trades = [];
      raw.notes = [];
      localStorage.setItem("ayra_journal_v1", JSON.stringify(raw));
    });
    await page.reload();
    for (const section of [
      "overview",
      "time",
      "symbols",
      "risk",
      "strategies",
      "comparison",
      "backtests",
      "process",
    ]) {
      await page.getByTestId("reports-section-" + section).click();
      if (section === "process") {
        await expect(page.getByTestId("reports-plan-actual")).toHaveAttribute("data-state", "local");
        await expect(page.getByTestId("reports-plan-actual")).toContainText((lang === "ru" ? ru : en).journal.planActual.empty);
      } else {
        await expect(page.getByTestId("reports-empty")).toHaveCount(1);
        await expect(page.getByTestId("reports-empty")).toContainText(t[section as keyof typeof t]);
      }
      await expect(
        page.getByTestId("reports-export").getByRole("button", { name: t.exportShort, exact: true })
      ).toBeDisabled();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      );
      if (process.env.AYRA_REPORTS_SCREENS)
        await page.screenshot({
          path: `${process.env.AYRA_REPORTS_SCREENS}/${lang}-${width}-${section}-empty.png`,
        });
    }
  });
