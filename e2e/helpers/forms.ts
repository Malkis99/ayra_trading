import type { Page } from "@playwright/test";

/** Picks an option in a custom <Select> (components/ui/forms) by its trigger test id. */
export async function pickOption(page: Page, testId: string, label: string | RegExp) {
  await page.getByTestId(testId).click();
  // A string matches the start of the option name (options may add a description), e.g. "USD" but not "USDT".
  const escaped = typeof label === "string" ? label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : "";
  const name = typeof label === "string" ? new RegExp(`^${escaped}(\\s|$)`) : label;
  await page.getByRole("listbox").getByRole("option", { name }).click();
}

/** Opens a collapsed section of the add-trade drawer. */
export async function openTradeSection(page: Page, title: string) {
  const btn = page.getByTestId("add-trade-drawer").getByRole("button", { name: new RegExp(`^${title}`) });
  if ((await btn.getAttribute("aria-expanded")) !== "true") await btn.click();
}

/** Opens a Journal tab (all tabs are visible in one row). */
export async function openJournalTab(page: Page, name: string) {
  await page
    .getByRole("tablist", { name: /^(Журнал|Journal)$/ })
    .getByRole("tab", { name, exact: true })
    .click();
}

/** Prop metrics require a confirmed close timestamp. Never rely on a fabricated openedAt fallback. */
export async function confirmTradeClosedNow(page: Page, lang: "ru" | "en" = "ru") {
  await openTradeSection(page, lang === "ru" ? "Время и цены" : "Time and prices");
  await page.getByTestId("closed-at").click();
  const panel = page.getByTestId("trade-date-panel");
  await panel.getByRole("button", { name: lang === "ru" ? "Сейчас" : "Now", exact: true }).click();
  await panel.getByRole("button", { name: lang === "ru" ? "Готово" : "Done", exact: true }).click();
}
