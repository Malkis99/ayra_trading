import { expect, test } from "@playwright/test";
import { en } from "../lib/i18n/dictionaries/en";
import { ru } from "../lib/i18n/dictionaries/ru";
import { seedJournalV2 } from "./helpers/journal-v2";

for (const [lang, width] of [["ru", 320], ["en", 768], ["ru", 1440]] as const) {
  test(`account cards, edit and balance precision: ${lang} ${width}`, async ({ page }) => {
    const d = lang === "ru" ? ru : en;
    const labels = d.journal.accountsTab;
    await seedJournalV2(page, lang);
    await page.setViewportSize({ width, height: width === 320 ? 520 : 900 });
    await page.goto("/journal?tab=accounts");
    await expect(page.getByRole("heading", { name: labels.title, exact: true })).toHaveCount(1);
    const card = page.getByTestId("account-card").filter({ hasText: "Main USD" });
    await expect(card.getByText(`${labels.typePersonal} · USD`, { exact: true })).toBeVisible();
    await card.getByRole("button", { name: labels.editBtn }).click();
    const dialog = page.getByRole("dialog");
    const name = "LongAccount".repeat(6);
    await dialog.getByLabel(d.journal.accountNameLabel).fill(name);
    await dialog.locator("#account-start-balance").fill("1234567.89");
    await dialog.getByRole("button", { name: d.journal.save, exact: true }).click();
    const edited = page.getByTestId("account-card").filter({ has: page.getByRole("heading", { name }) });
    const amount = new Intl.NumberFormat(lang).format(1234567.89);
    await expect(edited.getByText(`${amount} USD`, { exact: true })).toBeVisible();
    expect(await edited.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test("settled empty account list keeps the create action available", async ({ page }) => {
  await seedJournalV2(page, "en");
  await page.goto("/journal?tab=accounts");
  await expect(page.getByTestId("account-card")).toHaveCount(2);
  await page.evaluate(() => {
    const snapshot = JSON.parse(localStorage.getItem("ayra_journal_v1")!);
    localStorage.setItem("ayra_journal_v1", JSON.stringify({ ...snapshot, accounts: [], trades: [] }));
  });
  await page.reload();
  await expect(page.getByText(en.journal.accountsTab.empty, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: en.journal.accountsTab.addAccountBtn }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
});
