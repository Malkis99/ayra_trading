import { test, expect, type Page, type Route } from "@playwright/test";
import { signIn } from "../e2e/helpers/auth";
import { completeOnboarding } from "../e2e/helpers/onboarding";
import { produceUpcoming, type NotificationRow, type UpcomingDb, type UpcomingEvent } from "../lib/notifications/market-upcoming";

// NOTIF-02A: what the server producer writes is what the bell shows. The rows come from the real producer
// (lib/notifications/market-upcoming.ts) run on a calendar event; the inbox REST calls are intercepted locally, as in
// notifications.spec.ts (grants, RLS and concurrent inserts are covered by the SQL tests and scripts/test-concurrency.sh).

const FAKE_SUPABASE = "http://127.0.0.1:54329";
test.use({ reducedMotion: "reduce", timezoneId: "Asia/Tbilisi" });

type Stored = NotificationRow & { id: string; created_at: string; read_at: string | null };

/** The producer, run against one account and one CPI release 25 minutes ahead; twice, as two collector runs would. */
async function produced(userIds: string[]): Promise<Stored[]> {
  const now = Date.now();
  const event: UpcomingEvent = { id: "bls:us_cpi:2026-12-10", source: "bls", code: "us_cpi", title: "Consumer Price Index",
    starts_at: new Date(Math.ceil((now + 25 * 60_000) / 60_000) * 60_000).toISOString(), importance: 3, status: "scheduled", time_tbd: false, hidden: false };
  const rows: Stored[] = [];
  const db: UpcomingDb = {
    upcomingEvents: async () => [event],
    recipients: async () => userIds.map((user_id) => ({ user_id, settings: null, preferences: [] })),
    insertNew: async (batch) => {
      const fresh = batch.filter((r) => !rows.some((s) => s.user_id === r.user_id && s.event_key === r.event_key));
      fresh.forEach((r, i) => rows.push({ ...r, id: `00000000-0000-0000-0000-${String(rows.length + i + 1).padStart(12, "0")}`, created_at: new Date(now).toISOString(), read_at: null }));
      return fresh.length;
    },
  };
  await produceUpcoming(db, now);
  await produceUpcoming(db, now + 60_000);
  return rows;
}

/** The inbox of each account as RLS would give it: only `user_id=eq.<own id>` rows; read state kept across devices. */
async function inbox(page: Page, rows: Stored[], saved: { prefs?: unknown }) {
  const pattern = /\/rest\/v1\/(notifications|notification_settings|notification_preferences|rpc\/save_notification_settings)(\?|$)/;
  const handler = async (route: Route) => {
    const req = route.request(); const url = new URL(req.url()); const path = url.pathname;
    if (path.endsWith("/save_notification_settings")) { saved.prefs = req.postDataJSON().p_preferences; return route.fulfill({ status: 204 }); }
    if (path.endsWith("/notification_settings")) return route.fulfill({ json: null });
    if (path.endsWith("/notification_preferences")) return route.fulfill({ json: [] });
    const owner = url.searchParams.get("user_id")?.slice(3);
    let selected = rows.filter((r) => r.user_id === owner && (!url.searchParams.has("read_at") || !r.read_at));
    if (url.searchParams.has("type_code")) selected = selected.filter((r) => r.type_code === url.searchParams.get("type_code")?.slice(3));
    if (url.searchParams.has("id")) selected = selected.filter((r) => r.id === url.searchParams.get("id")?.slice(3));
    if (req.method() === "PATCH") { selected.forEach((r) => { r.read_at = new Date().toISOString(); }); return route.fulfill({ status: 204 }); }
    if (req.method() === "HEAD") return route.fulfill({ status: 200, headers: { "content-range": `0-0/${selected.length}`, "access-control-expose-headers": "content-range" } });
    return route.fulfill({ json: selected.map(({ id, type_code, payload, href, created_at, read_at }) => ({ id, type_code, payload, href, created_at, read_at })) });
  };
  await page.route(pattern, handler);
}

async function account(page: Page, prefix: string) {
  const email = `${prefix}_${Date.now()}_${Math.round(Math.random() * 1e4)}@example.com`;
  await signIn(page, email);
  await completeOnboarding(page, `${prefix.slice(0, 6)}${Date.now() % 100000}`, { after: "left" });
  return (await (await page.request.get(`${FAKE_SUPABASE}/__test/profile?email=${encodeURIComponent(email)}`)).json()).id as string;
}
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test("the server's upcoming-event notification: one per account, local time, read state across devices, RU/EN, 360/390/1440", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const rows: Stored[] = [];
  const saved: { prefs?: unknown } = {};
  await inbox(page, rows, saved);
  const userA = await account(page, "UpcA");
  rows.push(...await produced([userA]));
  expect(rows).toHaveLength(1); // two collector runs, one notification

  const startsAt = new Date(rows[0].payload.starts_at);
  const localRu = startsAt.toLocaleString("ru-RU", { timeZone: "Asia/Tbilisi", hour: "2-digit", minute: "2-digit" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/market");
  await page.getByRole("button", { name: "Уведомления", exact: true }).click();
  const center = page.getByTestId("notification-center");
  const item = center.getByTestId("notification-item");
  await expect(item).toHaveCount(1);
  await expect(item).toContainText("Скоро важное событие");
  await expect(item).toContainText("CPI, м/м");
  await expect(item).toContainText(`Начало:`);
  await expect(item.locator("time").first()).toContainText(localRu);
  await expect(item).toContainText("BLS");
  await expect(item).toContainText("Не является финансовой рекомендацией");
  await expect(item).not.toContainText("Consumer Price Index");
  expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  const shots = process.env.SHOT_DIR;
  if (shots) await page.screenshot({ path: `${shots}/upcoming-ru-1440.png` });

  // the second device of the same account sees the same notification; reading it there reads it here
  const second = await page.context().browser()!.newContext({ storageState: await page.context().storageState(), timezoneId: "Asia/Tbilisi", reducedMotion: "reduce" });
  const other = await second.newPage();
  await inbox(other, rows, saved);
  await other.setViewportSize({ width: 390, height: 844 });
  await other.goto("/notifications");
  const otherItem = other.getByTestId("notification-center").getByTestId("notification-item");
  await expect(otherItem).toHaveCount(1);
  await otherItem.getByRole("button", { name: "Прочитано", exact: true }).click();
  await expect.poll(() => rows[0].read_at).not.toBeNull();
  expect(await noOverflow(other)).toBeLessThanOrEqual(0);
  if (shots) await other.screenshot({ path: `${shots}/upcoming-ru-390-read.png` });
  await second.close();

  await page.reload();
  await page.getByRole("button", { name: "Уведомления", exact: true }).click();
  await expect(item).toHaveCount(1);
  await expect(item.getByRole("button", { name: "Прочитано", exact: true })).toHaveCount(0);
  await center.getByRole("button", { name: "Непрочитанные", exact: true }).click();
  await expect(item).toHaveCount(0);
  await center.getByRole("button", { name: "Все", exact: true }).click();
  // «Open» leads to the official calendar of the Market
  await item.getByRole("link", { name: "Открыть" }).click();
  await page.waitForURL("**/market?tab=calendar");
  await expect(page.locator("#market-tab-calendar")).toHaveAttribute("aria-selected", "true");

  // the settings: the type is a real switch now, with what it promises (and nothing more)
  await page.goto("/settings/notifications");
  const sw = page.getByRole("switch", { name: "Скоро важное событие: На сайте" });
  await expect(sw).toBeEnabled();
  await expect(sw).toBeChecked();
  await expect(page.getByTestId("notification-matrix")).toContainText("точное время доставки не гарантируется");
  await sw.click();
  await page.getByRole("button", { name: "Сохранить", exact: true }).click();
  await expect.poll(() => saved.prefs).toContainEqual({ type_code: "market_upcoming", channel_code: "site", enabled: false });
  for (const width of [360, 1440]) {
    await page.setViewportSize({ width, height: 1600 });
    expect(await noOverflow(page)).toBeLessThanOrEqual(0);
    expect(await page.getByTestId("notification-matrix").evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  }

  // English, on a phone
  await page.goto("/settings/interface");
  await page.getByRole("button", { name: "English", exact: true }).click();
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/notifications");
  const en = page.getByTestId("notification-center").getByTestId("notification-item");
  await expect(en).toHaveCount(1);
  await expect(en).toContainText("Key event soon");
  await expect(en).toContainText("CPI, m/m");
  await expect(en).toContainText("Starts:");
  await expect(en).toContainText("Not financial advice");
  expect(await en.innerText()).not.toMatch(/[А-Яа-яЁё]/);
  expect(await noOverflow(page)).toBeLessThanOrEqual(0);
  if (shots) await page.screenshot({ path: `${shots}/upcoming-en-360.png` });
  await page.goto("/settings/notifications");
  await expect(page.getByRole("switch", { name: "Key event soon: On site" })).toBeVisible();
  if (shots) { await page.setViewportSize({ width: 1440, height: 1500 }); await page.screenshot({ path: `${shots}/upcoming-settings-en-1440.png` }); }
  expect(await page.getByTestId("notification-settings").innerText()).not.toMatch(/[А-Яа-яЁё]/);

  // another account sees nothing of A's
  const third = await browser.newContext({ timezoneId: "Asia/Tbilisi", reducedMotion: "reduce" });
  const b = await third.newPage();
  await inbox(b, rows, saved);
  await account(b, "UpcB");
  await b.goto("/notifications");
  await expect(b.getByTestId("notification-center").getByText("Пока нет уведомлений", { exact: true })).toBeVisible();
  await third.close();
});

test("a guest has no inbox: no notification request, a sign-in prompt", async ({ page }) => {
  const asked: string[] = [];
  await page.route(/\/rest\/v1\/notification/, (route) => { asked.push(route.request().url()); return route.fulfill({ json: [] }); });
  await page.addInitScript(() => { localStorage.setItem("ayra_guest_dismissed", "1"); localStorage.setItem("ayra_lang", "ru"); });
  await page.goto("/notifications");
  await expect(page.getByText("Войдите в аккаунт, чтобы управлять уведомлениями.").first()).toBeVisible();
  expect(asked).toEqual([]);
});
