import { test, expect, type Page, type APIRequestContext, type BrowserContext, type Route } from "@playwright/test";
import { completeOnboarding } from "../e2e/helpers/onboarding";
import { signIn } from "../e2e/helpers/auth";

const FAKE_SUPABASE = "http://127.0.0.1:54329";

// JOURNAL-03: the story of JOURNAL-01 in two browsers. B has read the cloud and is about to send; A's change of the same trade
// is acknowledged first; then B's request arrives. With server revisions (0034) nothing is overwritten: B asks the person.

type Row = { table: string; id: string; data: Record<string, unknown> };
const cloudTrade = async (request: APIRequestContext, email: string) =>
  ((await (await request.get(`${FAKE_SUPABASE}/__test/cloud-rows?email=${encodeURIComponent(email)}`)).json()) as Row[]).find((r) => r.table === "journal_trades")!;
const firstSyncDone = (page: Page, userId: string) =>
  page.evaluate((id) => localStorage.setItem(`ayra:${id}:ayra_sync_state`, JSON.stringify({ initialSyncAt: new Date().toISOString() })), userId);

async function editInstrument(page: Page, from: string, to: string) {
  await page.click(`tr:has-text('${from}')`);
  await page.click("button:has-text('Редактировать')");
  await expect(page.getByTestId("instrument-input")).toHaveValue(from);
  await page.getByTestId("instrument-input").fill(to.toLowerCase());
  await page.click("button:has-text('Сохранить сделку')");
  await expect(page.getByTestId("trades-table")).toContainText(to);
}

test.describe("Cloud journal: a change made from an old version (server revisions)", () => {
  test.use({ reducedMotion: "reduce" });
  test.setTimeout(150_000);

  for (const mode of ["on", "required"] as const) {
    test(`A's acknowledged change is not overwritten by B's late request; the person chooses (0034 ${mode})`, async ({ browser, request }) => {
      const email = `Rev_${mode}_${Date.now()}@example.com`;
      const open = async () => {
        const context: BrowserContext = await browser.newContext();
        const page = await context.newPage();
        await page.setViewportSize({ width: 1440, height: 900 });
        await signIn(page, email);
        return { context, page };
      };
      const A = await open();
      await completeOnboarding(A.page, `Rev${Date.now() % 100000}`);
      const userId = ((await (await request.get(`${FAKE_SUPABASE}/__test/profile?email=${encodeURIComponent(email)}`)).json()).id) as string;
      await request.get(`${FAKE_SUPABASE}/__test/cloud-flag?email=${encodeURIComponent(email)}&on=1`);
      expect((await request.get(`${FAKE_SUPABASE}/__test/journal-revisions?email=${encodeURIComponent(email)}&mode=${mode}`)).ok()).toBe(true);
      await firstSyncDone(A.page, userId);
      await A.page.goto("/journal?tab=trades");
      await A.page.getByRole("button", { name: "Добавить сделку" }).first().click();
      const drawer = A.page.getByTestId("add-trade-drawer");
      await drawer.getByPlaceholder("Название счёта").fill("Main");
      await drawer.getByRole("button", { name: "Создать счёт" }).click();
      await A.page.getByTestId("instrument-input").fill("nas100");
      await A.page.fill("input[placeholder='150 / -50']", "40");
      await A.page.getByTestId("instrument-input").press("Control+Enter");
      await expect(drawer).toBeHidden();
      await expect.poll(async () => (await cloudTrade(request, email))?.data.instrument, { timeout: 15000 }).toBe("NAS100");

      const B = await open();
      await B.page.waitForURL((url) => url.pathname === "/", { timeout: 10000 });
      await firstSyncDone(B.page, userId);
      await B.page.goto("/journal?tab=trades");
      await expect(B.page.getByTestId("trades-table")).toContainText("NAS100", { timeout: 15000 });

      // B's request with the trade is held on its way: B has already read the cloud
      let held: Route | null = null;
      await B.page.route("**/rest/v1/journal_trades*", async (route) => {
        if (route.request().method() === "POST" && !held) held = route;
        else await route.continue();
      });
      // A changes the trade first (the earlier time), but its request leaves only when B's is already on the way
      let gateA!: () => void;
      const gate = new Promise<void>((r) => (gateA = r));
      await A.page.goto("/journal?tab=trades");
      await A.page.route("**/rest/v1/journal_trades*", async (route) => {
        if (route.request().method() === "POST") await gate;
        await route.continue();
      });
      await editInstrument(A.page, "NAS100", "XAUUSD");
      await editInstrument(B.page, "NAS100", "GER40");
      await expect.poll(() => held !== null, { timeout: 15000 }).toBe(true);
      gateA();
      await expect.poll(async () => (await cloudTrade(request, email)).data.instrument, { timeout: 15000 }).toBe("XAUUSD"); // acknowledged
      await held!.continue();

      const dialog = B.page.getByTestId("sync-conflict-dialog");
      await expect(dialog).toBeVisible({ timeout: 15000 });
      await expect(dialog.getByTestId("conflict-device")).toContainText("GER40");
      await expect(dialog.getByTestId("conflict-cloud")).toContainText("XAUUSD");
      expect((await cloudTrade(request, email)).data.instrument).toBe("XAUUSD"); // B's request changed nothing

      await dialog.getByTestId("conflict-keep").click();
      await expect(dialog).toBeHidden();
      await expect.poll(async () => (await cloudTrade(request, email)).data.instrument, { timeout: 15000 }).toBe("GER40"); // now on purpose
      await A.page.reload();
      await expect(A.page.getByTestId("trades-table")).toContainText("GER40", { timeout: 15000 });
      await expect(A.page.getByTestId("sync-conflict-dialog")).toBeHidden();
      await A.context.close();
      await B.context.close();
    });
  }
});
