import { test, expect } from "@playwright/test";
import { signIn } from "../e2e/helpers/auth";
import { completeOnboarding } from "../e2e/helpers/onboarding";
import { auditProp, auditTrades, AUDIT_NOW } from "../lib/journal/__fixtures__/dashboard-audit";
import { ru } from "../lib/i18n/dictionaries/ru";
const fake = `http://127.0.0.1:${process.env.FAKE_SUPABASE_PORT || "54329"}`;

test("Reports uses the synced financial records on two devices, stays readable offline and never rewrites them", async ({
  browser,
  request,
}, info) => {
  const a = await browser.newContext(),
    b = await browser.newContext(),
    p = await a.newPage(),
    q = await b.newPage(),
    email = `reports_${Date.now()}@example.com`,
    t = ru.journal.reports2;
  const fatal: string[] = [],
    consoleErrors: string[] = [];
  for (const [name, page] of [
    ["A", p],
    ["restored-device", q],
  ] as const) {
    page.on("pageerror", (e) => fatal.push(name + " pageerror " + (e.stack || e.message)));
    page.on("crash", () => fatal.push(name + " renderer crash"));
    page.on("requestfailed", (r) => {
      if (r.url().includes("/_next/static/")) fatal.push(name + " chunk " + r.url());
    });
    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(name + " " + m.text());
    });
  }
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
      await page.getByTestId("reports-section-process").click();
      const evidence = page.getByTestId("reports-plan-actual");
      await expect(evidence).toHaveAttribute("data-state", "cloud_confirmed");
      await evidence.getByLabel(ru.journal.planActual.day).selectOption("2026-11-02");
      const day = evidence.getByTestId("evidence-day-2026-11-02");
      await day.getByText(ru.journal.planActual.details, { exact: true }).click();
      for (const group of ["plan", "review", "risk"])
        await day.getByTestId(`evidence-group-${group}`).locator(":scope > summary").click();
      await expect(day.getByTestId("evidence-opens").locator("dd").first()).toHaveText("2");
      await expect(day.getByTestId("evidence-score").locator("dd").first()).toHaveText("0");
      await expect(day.getByTestId("evidence-risk").locator("dd").first()).toHaveText(ru.journal.planActual.unknown);
      await page.getByTestId("reports-section-overview").click();
    };
    const checkAccount = async (page: typeof p) => {
      for (let cycle = 0; cycle < 1; cycle++) {
        const picker = page.getByTestId("reports-account-picker"),
          trigger = picker.locator("[data-report-control]");
        await trigger.click();
        await expect(picker.locator("legend")).toHaveClass("sr-only");
        await expect(picker.locator("fieldset")).toHaveAccessibleName(t.account);
        await expect(picker.getByRole("checkbox")).toHaveCount(1);
        const checkbox = picker.getByRole("checkbox");
        await checkbox.focus();
        await page.keyboard.press("Space");
        await expect(checkbox).toBeChecked();
        await picker.getByRole("button", { name: t.allAccounts, exact: true }).click();
        await expect(checkbox).not.toBeChecked();
        await trigger.press("Escape");
        await expect(picker.locator("[data-report-control]")).toHaveAttribute(
          "aria-expanded",
          "false"
        );
      }
    };
    await check(p);
    await checkAccount(p);
    await a.setOffline(true);
    await p.getByTestId("reports-section-process").click();
    const partialEvidence = p.getByTestId("reports-plan-actual");
    await expect(partialEvidence).toHaveAttribute("data-state", "partial");
    await partialEvidence.getByLabel(ru.journal.planActual.day).selectOption("2026-11-02");
    await partialEvidence.getByTestId("evidence-day-2026-11-02").getByText(ru.journal.planActual.details, { exact: true }).click();
    await partialEvidence.getByTestId("evidence-group-plan").locator(":scope > summary").click();
    await expect(partialEvidence.getByTestId("evidence-day-2026-11-02").getByTestId("evidence-owner").locator("dd")).toHaveText(ru.journal.planActual.unknown);
    await p.getByTestId("reports-section-risk").click();
    await expect(p.getByTestId("reports-table")).toBeVisible();
    await expect(p.getByText(t.incomplete, { exact: true })).toBeVisible();
    await a.setOffline(false);
    await signIn(q, email);
    await q.waitForURL((url) => !url.pathname.startsWith("/login"));
    await q.clock.setFixedTime(new Date(AUDIT_NOW));
    await q.goto("/journal?tab=reports");
    await check(q);
    await checkAccount(q);
    expect(await stored()).toEqual(before);
    await p.reload();
    await check(p);
    await checkAccount(p);
    expect(await stored()).toEqual(before);
    expect(fatal).toEqual([]);
  } finally {
    await info.attach("authenticated-account-diagnostics", {
      body: Buffer.from(
        JSON.stringify(
          { browser: browser.version(), accountCycles: 3, fatal, consoleErrors },
          null,
          2
        )
      ),
      contentType: "application/json",
    });
    await a.close();
    await b.close();
  }
});
