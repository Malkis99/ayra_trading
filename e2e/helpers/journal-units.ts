import { expect, type Page } from "@playwright/test";
import type { JournalUnit } from "../../lib/journal/types";

/** The old shared unit switch is gone. Check the real account-scoped setting and its consumer. */
export async function expectStoredJournalUnit(page: Page, userId: string, unit: JournalUnit | undefined) {
  await expect.poll(() => page.evaluate(id => JSON.parse(localStorage.getItem(`ayra:${id}:ayra_journal_v1`) || "{}").preferences?.defaultUnit, userId)).toBe(unit);
}
export async function expectJournalUnitSetting(page: Page, label: "R" | "$" | "%") {
  await page.goto("/settings/journal");
  await expect(page.getByTestId("journal-settings-unit").getByRole("radio", { name: label, exact: true })).toHaveAttribute("aria-checked", "true");
}
export async function expectJournalResult(page: Page, expected: string | RegExp) {
  await page.goto("/journal?tab=dashboard");
  const dashboard = page.getByRole("tabpanel", { name: "Дешборд", exact: true });
  await dashboard.getByRole("button", { name: /^Период:/ }).click();
  await page.getByRole("listbox").getByRole("option", { name: "Всё время", exact: true }).click();
  await expect(dashboard.locator('[data-metric="result"] dd.tabular-nums')).toHaveText(expected);
}
