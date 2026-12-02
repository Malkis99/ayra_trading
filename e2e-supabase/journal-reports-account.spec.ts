import { test, expect } from "@playwright/test";
import { signIn } from "../e2e/helpers/auth";
import { completeOnboarding } from "../e2e/helpers/onboarding";
import { auditProp, auditTrades } from "../lib/journal/__fixtures__/dashboard-audit";
import { ru } from "../lib/i18n/dictionaries/ru";
const fake = `http://127.0.0.1:${process.env.FAKE_SUPABASE_PORT || "54329"}`;

test("Account picker: authenticated, restored session and repeated Reports navigation", async ({
  page: p,
  request,
  browser,
}, info) => {
  const email = `reports_account_${Date.now()}@example.com`,
    t = ru.journal.reports2;
  const errors: string[] = [];
  const transportErrors: { text: string; url: string }[] = [];
  p.on("pageerror", (e) => errors.push(e.stack || e.message));
  p.on("crash", () => errors.push("renderer crash"));
  p.on("console", (m) => {
    if (m.type() !== "error") return;
    const url = m.location().url;
    // These existing local stand-ins intentionally lack the game-day/Inbox
    // producers. Only their exact HTTP errors are classified as transport;
    // JS exceptions, other console errors and chunk errors remain failures.
    const path = url ? new URL(url).pathname : "";
    if (
      (path === "/api/game/day/status" &&
        m.text() ===
          "Failed to load resource: the server responded with a status of 503 (Service Unavailable)") ||
      (path === "/rest/v1/notifications" &&
        m.text() ===
          "Failed to load resource: the server responded with a status of 404 (Not Found)")
    ) {
      transportErrors.push({ text: m.text(), url });
    } else errors.push(m.text());
  });
  p.on("requestfailed", (r) => {
    if (r.url().includes("/_next/static/")) errors.push(r.url());
  });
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
  const checkAccount = async (page: typeof p) => {
    for (let cycle = 0; cycle < 6; cycle++) {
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

  await p.goto("/journal?tab=reports");
  await checkAccount(p);
  await p.reload();
  await checkAccount(p);
  await p
    .getByRole("tablist", { name: "Журнал", exact: true })
    .getByRole("tab", { name: "Сделки", exact: true })
    .click();
  await p
    .getByRole("tablist", { name: "Журнал", exact: true })
    .getByRole("tab", { name: "Отчёты", exact: true })
    .click();
  await checkAccount(p);
  expect(errors).toEqual([]);
  await info.attach("authenticated-account-cycles", {
    body: Buffer.from(
      JSON.stringify({ browser: browser.version(), cycles: 18, errors, transportErrors })
    ),
    contentType: "application/json",
  });
});
