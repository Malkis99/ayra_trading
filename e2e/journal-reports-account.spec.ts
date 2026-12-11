import { test, expect } from "@playwright/test";
import { seedJournalV2 } from "./helpers/journal-v2";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";
import { mkdirSync } from "node:fs";
for (const [lang, width] of [
  ["ru", 390],
  ["en", 1440],
] as const)
  test(`Account lifecycle ${lang}: Guest, restored local space and no accounts`, async ({
    page,
    browser,
  }, info) => {
    const t = (lang === "ru" ? ru : en).journal.reports2,
      exceptions: string[] = [],
      crashes: string[] = [],
      consoleErrors: string[] = [],
      chunks: string[] = [];
    page.on("pageerror", (e) => exceptions.push(e.stack || e.message));
    page.on("crash", () => crashes.push("renderer crash"));
    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(m.text());
    });
    page.on("requestfailed", (r) => {
      if (r.url().includes("/_next/static/")) chunks.push(r.url());
    });
    page.on("response", (r) => {
      if (r.url().includes("/_next/static/") && r.status() >= 400)
        chunks.push(r.status() + " " + r.url());
    });
    await seedJournalV2(page, lang);
    await page.clock.setFixedTime(new Date("2026-12-01T12:00:00Z"));
    await page.setViewportSize({ width, height: 1000 });
    await page.goto("/journal?tab=reports");
    const cycles: { scenario: string; count: number }[] = [];
    try {
      for (const scenario of ["guest-populated", "restored-guest", "guest-empty"]) {
        if (scenario === "restored-guest") await page.reload();
        if (scenario === "guest-empty") {
          await page.evaluate(() => {
            const raw = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
            raw.accounts = [];
            raw.trades = [];
            localStorage.setItem("ayra_journal_v1", JSON.stringify(raw));
          });
          await page.reload();
        }
        for (let i = 0; i < 8; i++) {
          const account = page.getByTestId("reports-account-picker"),
            trigger = account.locator("[data-report-control]"),
            period = page.getByLabel(t.period, { exact: true });
          await trigger.focus();
          await page.keyboard.press("Tab");
          await page.keyboard.press("Shift+Tab");
          await expect(trigger).toHaveCSS("outline-width", "2px");
          await expect(trigger).toHaveCSS("outline-color", "rgb(163, 138, 209)");
          const outline = await trigger.evaluate((el) => getComputedStyle(el).outline);
          await period.focus();
          await expect(period).toHaveCSS("outline", outline);
          await trigger.focus();
          await trigger.press("Enter");
          await expect(account.locator("[data-report-control]")).toHaveAttribute(
            "aria-expanded",
            "true"
          );
          await expect(account.locator("legend")).toHaveClass("sr-only");
          await expect(account.locator("fieldset")).toHaveAccessibleName(t.account);
          await account.getByRole("button", { name: t.allAccounts, exact: true }).click();
          if (scenario === "guest-empty") {
            await expect(account.getByRole("status")).toHaveText(t.noAccounts);
            await expect(account.getByRole("checkbox")).toHaveCount(0);
            await account.getByText(t.noAccounts, { exact: true }).click();
          } else {
            const check = account.getByRole("checkbox", { name: "Main USD · USD", exact: true });
            await check.focus();
            await page.keyboard.press("Space");
            await expect(check).toBeChecked();
            await account.getByRole("button", { name: t.allAccounts, exact: true }).click();
            await expect(check).not.toBeChecked();
          }
          await trigger.focus();
          await page.keyboard.press("Escape");
          await expect(account.locator("[data-report-control]")).toHaveAttribute(
            "aria-expanded",
            "false"
          );
          await expect(trigger).toBeFocused();
          const tab = page.getByTestId("reports-section-" + (i % 2 ? "overview" : "symbols"));
          await tab.focus();
          await tab.press("Enter");
          await expect(tab).toHaveAttribute("aria-selected", "true");
          if (i === 7 && process.env.AYRA_REPORTS_SCREENS) {
            await trigger.click();
            mkdirSync(process.env.AYRA_REPORTS_SCREENS, { recursive: true });
            await page.screenshot({
              path: `${process.env.AYRA_REPORTS_SCREENS}/${info.project.name}-${lang}-${width}-${scenario}.png`,
            });
            await trigger.press("Escape");
          }
        }
        cycles.push({ scenario, count: 8 });
      }
    } finally {
      await info.attach("account-browser-diagnostics", {
        body: Buffer.from(
          JSON.stringify(
            {
              browser: browser.version(),
              project: info.project.name,
              cycles,
              exceptions,
              crashes,
              consoleErrors,
              chunks,
            },
            null,
            2
          )
        ),
        contentType: "application/json",
      });
    }
    expect(exceptions).toEqual([]);
    expect(crashes).toEqual([]);
    expect(consoleErrors).toEqual([]);
    expect(chunks).toEqual([]);
  });
