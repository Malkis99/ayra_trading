import { expect, type Page } from "@playwright/test";

/** Follow the current Statistics UI; export stays inside the advanced-progress disclosure. */
export async function downloadProfileJSON(page: Page, name: string) {
  const progress = page.getByTestId("statistics-progress");
  await expect(progress).toBeVisible();
  if (await progress.getAttribute("open") === null) await progress.locator("summary").click();
  await expect(progress).toHaveAttribute("open", "");
  const button = progress.getByRole("button", { name, exact: true });
  await expect(button).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), button.click()]);
  return download;
}
