import { test, expect } from "@playwright/test";
import { signIn } from "../e2e/helpers/auth";
import { completeOnboarding } from "../e2e/helpers/onboarding";

test("control endpoint: verified account, no caller UID and safe missing-server contract", async ({ page }) => {
  const read = (query = "protocol=1&schema=2") => page.request.get(`/api/sync/control?${query}`);
  expect((await read()).status()).toBe(401);
  expect((await read("protocol=2&schema=2")).status()).toBe(426);
  expect((await read("protocol=1&schema=1")).status()).toBe(426);
  expect((await read("protocol=1&schema=2&user_id=foreign")).status()).toBe(400);
  await signIn(page, `sync_control_${Date.now()}@example.com`);
  await completeOnboarding(page, `Sc${Date.now()}`);
  // Fake Supabase intentionally has no SYNC-02 SQL. The route must not initialize, grant or fabricate a control.
  const result = await read();
  expect(result.status()).toBe(503);
  expect(await result.json()).toEqual({ error: "sync_unavailable" });
  expect(result.headers()["cache-control"]).toBe("no-store");
  await expect(page.getByRole("button", { name: "Выйти", exact: true })).toBeVisible();
});
