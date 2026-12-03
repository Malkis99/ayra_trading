import { test, expect, type Page } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";
import { mkdirSync } from "node:fs";
const sections = [
  "overview",
  "time",
  "symbols",
  "risk",
  "strategies",
  "comparison",
  "backtests",
  "process",
] as const;
type Section = (typeof sections)[number];
async function seed(page: Page, lang: string) {
  await seedJournalV2(page, lang);
  await page.clock.setFixedTime(new Date("2026-12-01T12:00:00Z"));
  await page.addInitScript(() => {
    if (sessionStorage.getItem("reports-nav")) return;
    sessionStorage.setItem("reports-nav", "1");
    const raw = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
    raw.notes = [
      {
        id: "navigation-study",
        title: "Synthetic historical study",
        body: "Synthetic manual observations",
        tags: [],
        pinned: false,
        templateKey: "backtest",
        createdAt: "2026-11-28T12:00:00Z",
        updatedAt: "2026-11-28T12:00:00Z",
        backtest: {
          instrument: "EURUSD",
          timeframe: "H1",
          setup: "Navigation study",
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
    test(`Reports navigation ${lang} ${width}: selected paint, real content, empty content and Notes without live trades`, async ({
      page,
    }) => {
      const t = (lang === "ru" ? ru : en).journal.reports2,
        errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await seed(page, lang);
      await page.setViewportSize({ width, height: 1000 });
      await page.goto("/journal?tab=reports");
      const root = page.getByTestId("reports-advanced"),
        tabs = root.getByRole("tablist", { name: t.title, exact: true }),
        panel = root.getByRole("tabpanel"),
        tab = (id: Section) => page.getByTestId("reports-section-" + id);
      const primary = await root.evaluate(() =>
        getComputedStyle(document.documentElement)
          .getPropertyValue("--c-pri")
          .trim()
          .split(/\s+/)
          .join(", ")
      );
      const assertSelected = async (id: Section) => {
        await expect(tabs.getByRole("tab")).toHaveCount(8);
        await expect(tabs.getByRole("tab", { selected: true })).toHaveCount(1);
        await expect(tab(id)).toHaveAttribute("aria-selected", "true");
        await expect(tab(id)).not.toHaveAttribute("aria-pressed");
        await expect(panel).toHaveAttribute("data-section", id);
        await expect(panel).toHaveAttribute("aria-labelledby", "reports-tab-" + id);
        await expect(tab(id)).toHaveAttribute(
          "aria-controls",
          (await panel.getAttribute("id")) as string
        );
        expect(await tab(id).evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(
          `rgb(${primary})`
        );
        expect(await tab(id).evaluate((el) => getComputedStyle(el).color)).toBe(
          "rgb(255, 255, 255)"
        );
        for (const other of sections.filter((x) => x !== id)) {
          await expect(tab(other)).toHaveAttribute("aria-selected", "false");
          expect(await tab(other).evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(
            `rgb(${primary})`
          );
        }
      };
      const capture = async (name: string) => {
        if ((lang === "ru" && width === 390) || (lang === "en" && width === 1440)) {
          const folder = "docs/screenshots/journal-reports/navigation-p1/after";
          mkdirSync(folder, { recursive: true });
          await page.screenshot({ path: folder + "/" + lang + "-" + width + "-" + name + ".png" });
        }
      };
      for (const id of sections) {
        await tab(id).click();
        await assertSelected(id);
        if (id === "overview")
          await expect(panel.getByTestId("reports-metric-net")).toContainText("+3.25 R");
        if (id === "time")
          await expect(panel.getByRole("heading", { name: t.heatmap, exact: true })).toBeVisible();
        if (id === "symbols")
          await expect(panel.getByTestId("reports-table")).toContainText("EURUSD");
        if (id === "risk")
          await expect(panel.getByText(t.averageRisk, { exact: true })).toBeVisible();
        if (id === "strategies")
          await expect(panel.getByTestId("reports-table")).toContainText("Test Strategy");
        if (id === "comparison")
          await expect(panel.getByText(t.compareSelect, { exact: true })).toBeVisible();
        if (id === "backtests")
          await expect(
            panel.getByRole("cell", { name: "Navigation study", exact: true })
          ).toBeVisible();
        if (id === "process") await expect(panel.getByTestId("process-matrix")).toBeVisible();
      }
      await tab("symbols").click();
      await capture("selected");
      const account = page.getByTestId("reports-account-picker"),
        trigger = account.locator("[data-report-control]"),
        period = page.getByLabel(t.period, { exact: true });
      const beforeBox = await trigger.boundingBox();
      const paint = async () =>
        trigger.evaluate((el) => {
          const css = getComputedStyle(el);
          return {
            image: css.backgroundImage,
            padding: css.padding,
            height: css.height,
            width: css.width,
            border: css.borderWidth,
            shadow: css.boxShadow,
          };
        });
      const beforePaint = await paint();
      await trigger.hover();
      expect(await paint()).toEqual(beforePaint);
      await trigger.focus();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Shift+Tab");
      expect(await trigger.evaluate((el) => getComputedStyle(el).outlineWidth)).toBe("1px");
      await trigger.press("Enter");
      expect(await paint()).toEqual(beforePaint);
      expect(await trigger.boundingBox()).toEqual(beforeBox);
      expect(await trigger.evaluate((el) => getComputedStyle(el).fontSize)).toBe(
        await period.evaluate((el) => getComputedStyle(el).fontSize)
      );
      expect((await trigger.boundingBox())!.height).toBe((await period.boundingBox())!.height);
      const all = account.getByRole("button", { name: t.allAccounts, exact: true });
      await expect(all).toHaveAttribute("aria-pressed", "true");
      await account.getByRole("checkbox", { name: "Main USD · USD", exact: true }).check();
      await expect(all).toHaveAttribute("aria-pressed", "false");
      await all.click();
      await expect(all).toHaveAttribute("aria-pressed", "true");
      await expect(
        account.getByRole("checkbox", { name: "Main USD · USD", exact: true })
      ).not.toBeChecked();
      await capture("account");
      await trigger.press("Escape");
      await expect(trigger).toBeFocused();
      await expect(account.locator("[data-report-control]")).toHaveAttribute(
        "aria-expanded",
        "false"
      );
      await trigger.click();
      // Click outside the menu in one action: the real target must activate, with no intercepted second click.
      await tab("process").click();
      await assertSelected("process");
      await expect(account.locator("[data-report-control]")).toHaveAttribute(
        "aria-expanded",
        "false"
      );
      const more = page.getByTestId("reports-more-filters");
      await more.locator("[data-report-control]").click();
      await page.getByLabel(t.search, { exact: true }).fill("EURUSD");
      await tab("symbols").focus();
      await page.keyboard.press("Enter");
      await assertSelected("symbols");
      await expect(more.locator("[data-report-control]")).toHaveAttribute("aria-expanded", "false");
      await expect(panel.getByTestId("reports-table")).toContainText("EURUSD");
      await page.getByRole("button", { name: t.reset, exact: true }).click();
      await page.evaluate(() => {
        const raw = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
        raw.trades = [];
        localStorage.setItem("ayra_journal_v1", JSON.stringify(raw));
      });
      await page.reload();
      for (const id of sections) {
        await tab(id).click();
        await assertSelected(id);
        if (id === "backtests") {
          await expect(panel.getByTestId("reports-empty")).toHaveCount(0);
          await expect(
            panel.getByRole("cell", { name: "Navigation study", exact: true })
          ).toBeVisible();
        } else if (id === "process") {
          await expect(panel.getByTestId("reports-plan-actual")).toContainText((lang === "ru" ? ru : en).journal.planActual.empty);
        } else {
          await expect(panel.getByTestId("reports-empty")).toContainText(
            t[(id + "Empty") as keyof typeof t]
          );
        }
      }
      await page.evaluate(() => {
        const raw = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
        raw.notes = [];
        localStorage.setItem("ayra_journal_v1", JSON.stringify(raw));
      });
      await page.reload();
      await tab("overview").focus();
      await page.keyboard.press("Home");
      const messages = new Set<string>();
      for (const [index, id] of sections.entries()) {
        if (index) await page.keyboard.press("ArrowRight");
        await assertSelected(id);
        await expect(tab(id)).toBeFocused();
        if (id === "process") {
          const evidence = panel.getByTestId("reports-plan-actual");
          await expect(evidence).toContainText((lang === "ru" ? ru : en).journal.planActual.empty);
          messages.add(await evidence.innerText());
          continue;
        }
        await expect(panel.getByTestId("reports-empty")).toHaveCount(1);
        await expect(panel.getByTestId("reports-empty")).toContainText(
          id === "backtests" ? t.emptyBacktests : t[(id + "Empty") as keyof typeof t]
        );
        messages.add(await panel.getByTestId("reports-empty").innerText());
      }
      expect(messages.size).toBe(8);
      await page.keyboard.press("ArrowRight");
      await assertSelected("overview");
      await page.keyboard.press("ArrowLeft");
      await assertSelected("process");
      await page.keyboard.press("Home");
      await assertSelected("overview");
      await page.keyboard.press("End");
      await assertSelected("process");
      await page.keyboard.press("Tab");
      await expect(panel).toBeFocused();
      await tab("symbols").click();
      await capture("empty");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true
      );
      const journal = page.getByRole("tablist", {
        name: lang === "ru" ? "Журнал" : "Journal",
        exact: true,
      });
      await journal
        .getByRole("tab", { name: lang === "ru" ? "Стратегии" : "Strategies", exact: true })
        .click();
      await expect(root).toHaveCount(0);
      await journal
        .getByRole("tab", { name: lang === "ru" ? "Отчёты" : "Reports", exact: true })
        .click();
      await assertSelected("overview");
      await expect(panel.getByTestId("reports-empty")).toContainText(t.overviewEmpty);
      expect(errors).toEqual([]);
    });
