import { test, expect } from "@playwright/test";
import { signIn } from "../e2e/helpers/auth";
import { completeOnboarding } from "../e2e/helpers/onboarding";
import { auditProp, auditTrades, AUDIT_NOW } from "../lib/journal/__fixtures__/dashboard-audit";
import { ru } from "../lib/i18n/dictionaries/ru";
const fake = `http://127.0.0.1:${process.env.FAKE_SUPABASE_PORT || "54329"}`;

test("Reports uses the synced financial records on two devices, stays readable offline and never rewrites them", async ({
  browser,
  request,
}) => {
  const a = await browser.newContext(),
    b = await browser.newContext(),
    p = await a.newPage(),
    q = await b.newPage(),
    email = `reports_${Date.now()}@example.com`,
    t = ru.journal.reports2;
  try {
    await signIn(p, email);
    await completeOnboarding(p, `Report${Date.now() % 1000000}`);
    await expect
      .poll(
        async () =>
          (
            await (
              await request.get(`${fake}/__test/profile?email=${encodeURIComponent(email)}`)
            ).json()
          )?.id
      )
      .toBeTruthy();
    const { id } = await (
      await request.get(`${fake}/__test/profile?email=${encodeURIComponent(email)}`)
    ).json();
    await request.get(`${fake}/__test/cloud-flag?email=${encodeURIComponent(email)}&on=1`);
    await p.evaluate(
      (id) =>
        localStorage.setItem(
          `ayra:${id}:ayra_sync_state`,
          JSON.stringify({ initialSyncAt: new Date().toISOString() })
        ),
      id
    );
    for (const [table, data] of [
      ["journal_accounts", auditProp],
      ...auditTrades().map((trade) => ["journal_trades", trade]),
    ] as const) {
      expect(
        (
          await request.post(
            `${fake}/__test/cloud-put?email=${encodeURIComponent(email)}&table=${table}`,
            { data }
          )
        ).ok()
      ).toBe(true);
    }
    const stored = async () =>
      (
        (await (
          await request.get(`${fake}/__test/cloud-rows?email=${encodeURIComponent(email)}`)
        ).json()) as { table: string; data: { id: string } }[]
      )
        .filter((row) => row.table === "journal_trades")
        .map((row) => row.data)
        .sort((a, b) => a.id.localeCompare(b.id));
    const before = await stored();
    await p.clock.setFixedTime(new Date(AUDIT_NOW));
    await p.goto("/journal?tab=reports");
    const check = async (page: typeof p) => {
      await expect(page.getByTestId("reports-filters")).toBeVisible();
      await page.getByLabel(t.period, { exact: true }).selectOption("all");
      await page.getByLabel(t.unit, { exact: true }).selectOption("money");
      await expect(page.getByTestId("reports-metric-net")).toContainText("1 000");
    };
    await check(p);
    await a.setOffline(true);
    await p.getByTestId("reports-section-risk").click();
    await expect(p.getByTestId("reports-table")).toBeVisible();
    await expect(p.getByText(t.incomplete, { exact: true })).toBeVisible();
    await a.setOffline(false);
    await signIn(q, email);
    await q.waitForURL((url) => !url.pathname.startsWith("/login"));
    await q.clock.setFixedTime(new Date(AUDIT_NOW));
    await q.goto("/journal?tab=reports");
    await check(q);
    expect(await stored()).toEqual(before);
    await p.reload();
    await check(p);
    expect(await stored()).toEqual(before);
  } finally {
    await a.close();
    await b.close();
  }
});
