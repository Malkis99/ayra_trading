import { test, expect, type Page } from "@playwright/test";
import { ru } from "../lib/i18n/dictionaries/ru";
import { en } from "../lib/i18n/dictionaries/en";

// PERF-02: the four global modals of the Shell (search, «Add», trade, note) are loaded the first time they open.
// Each opens and closes on any page, keeps working after it was closed, and no chunk fails to load.

async function seed(page: Page, lang: "ru" | "en") {
  await page.addInitScript((l) => {
    if (sessionStorage.getItem("e2e_seeded")) return;
    sessionStorage.setItem("e2e_seeded", "1");
    localStorage.clear();
    localStorage.setItem("ayra_guest_dismissed", "1");
    localStorage.setItem("ayra_lang", l);
    localStorage.setItem("ayra_demo_v1", JSON.stringify({ name: "TraderOne", onboarding: { status: "done", step: 5, answers: { nickname: "TraderOne" } } }));
    localStorage.setItem("ayra_journal_v1", JSON.stringify({
      schemaVersion: 5,
      accounts: [{ id: "acc_main", name: "Main", type: "personal", currency: "USD", platform: "manual", createdAt: "2026-01-01T00:00:00.000Z" }],
      trades: [],
    }));
  }, lang);
}

/** Page errors and failed script requests (a lazy chunk that does not arrive) of the whole test. */
function watchLoading(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
  page.on("requestfailed", (r) => { if (r.url().includes("/_next/static/")) problems.push(`failed: ${r.url()}`); });
  page.on("response", (r) => { if (r.url().includes("/_next/static/") && r.status() >= 400) problems.push(`${r.status()}: ${r.url()}`); });
  return problems;
}

for (const lang of ["ru", "en"] as const) {
  const d = lang === "ru" ? ru : en;
  test.describe(`global modals (${lang})`, () => {
    test.use({ reducedMotion: "reduce" });

    test(`desktop: search, «Add» → note and → trade open and close, twice (${lang})`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      const problems = watchLoading(page);
      await seed(page, lang);
      await page.goto("/help");
      const header = page.locator("header");

      // search: the button and Ctrl+K; Escape and the close button
      for (let i = 0; i < 2; i++) {
        await header.getByRole("button", { name: d.topbar.search }).click();
        await expect(page.getByPlaceholder(d.search.placeholder)).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByPlaceholder(d.search.placeholder)).toBeHidden();
      }
      await page.keyboard.press("Control+k");
      await expect(page.getByPlaceholder(d.search.placeholder)).toBeFocused();
      await page.getByRole("button", { name: d.addModal.close }).click();
      await expect(page.getByPlaceholder(d.search.placeholder)).toBeHidden();

      // «Add»: opens and closes with Escape, then the note form from it (closed by its close button and by Escape)
      await header.getByRole("button", { name: d.topbar.add }).click();
      await expect(page.getByText(d.addModal.title)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByText(d.addModal.title)).toBeHidden();
      // the action buttons sit next to the subtitle of the «Add» window (it has no dialog role of its own)
      const addDialog = page.getByText(d.addModal.subtitle).locator("..");
      for (const close of ["button", "Escape"] as const) {
        await header.getByRole("button", { name: d.topbar.add }).click();
        await addDialog.getByRole("button", { name: d.addModal.actions.note, exact: true }).click();
        const note = page.getByTestId("note-modal");
        await expect(note).toBeVisible();
        await expect(note).toContainText(d.journal.notes.createNoteTitle);
        if (close === "button") await note.getByRole("button", { name: d.journal.addTradeModal.closeLabel }).first().click();
        else await page.keyboard.press("Escape");
        await expect(note).toBeHidden();
      }

      // «Add» → trade: the trade form opens on a page that is not the journal, and closes with Escape
      await header.getByRole("button", { name: d.topbar.add }).click();
      await addDialog.getByRole("button", { name: d.addModal.actions.trade, exact: true }).click();
      const drawer = page.getByTestId("add-trade-drawer");
      await expect(drawer).toBeVisible();
      await expect(page.getByTestId("instrument-input")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(drawer).toBeHidden();
      expect(problems).toEqual([]);
    });
  });
}

test.describe("global modals on a phone", () => {
  test.use({ reducedMotion: "reduce" });

  test("390 px: the trade form keeps its draft through close and reopen; search opens and closes", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const problems = watchLoading(page);
    await seed(page, "ru");
    await page.goto("/");
    const header = page.locator("header");

    await header.getByRole("button", { name: ru.topbar.add }).click();
    await page.getByRole("button", { name: ru.addModal.actions.trade }).click();
    const drawer = page.getByTestId("add-trade-drawer");
    await expect(drawer).toBeVisible();
    const box = (await drawer.boundingBox())!;
    expect(box.width).toBeLessThanOrEqual(390);
    await page.getByTestId("instrument-input").fill("ger40");
    // the draft is saved after a short pause in typing: wait until it is in storage, then close
    await expect.poll(() => page.evaluate(() => localStorage.getItem("ayra_trade_draft") ?? "")).toContain("GER40");
    await page.keyboard.press("Escape"); // closes the suggestion list first
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();

    await header.getByRole("button", { name: ru.topbar.add }).click();
    await page.getByRole("button", { name: ru.addModal.actions.trade }).click();
    await expect(drawer).toBeVisible();
    await expect(page.getByTestId("instrument-input")).toHaveValue("GER40");
    await expect(page.getByText(ru.journal.addTradeModal.draftRestored)).toBeVisible();
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();

    await header.getByRole("button", { name: ru.topbar.search }).click();
    await expect(page.getByPlaceholder(ru.search.placeholder)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByPlaceholder(ru.search.placeholder)).toBeHidden();
    expect(problems).toEqual([]);
  });
});
