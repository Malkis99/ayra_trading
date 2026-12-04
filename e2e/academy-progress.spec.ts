import { test, expect, type Page } from "@playwright/test";
import { PRACTICE_SETS } from "../content/academy/practice";
import type { PracticeTask } from "../content/academy/types";

// AC-4a Academy Learning Progress on this device: an explicit «studied» mark, practice saved and continued after a reload,
// results and history, the Progress tab, separate progress per guest and account, several tabs, and refused writes.

const KEY = "ayra_academy_progress_v1";
const RISK = PRACTICE_SETS.find((s) => s.topic === "topic_risk_mgmt")!; // 1.2, six tasks
const MATERIAL = "/academy/risk/risk-in-money-and-percent";
const PRACTICE = `${MATERIAL}/practice`;
const shots = process.env.ACADEMY_SHOTS;
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/**
 * A visitor: the guest, or a mock account that already finished onboarding (a new account is sent to /awakening first).
 * The seed runs once per tab, so later reloads keep what the app stored.
 */
async function visitor(page: Page, lang: "ru" | "en", account?: string) {
  await page.addInitScript(({ language, id }) => {
    (window as unknown as { __AYRA_E2E_AUTH_MOCK__: boolean }).__AYRA_E2E_AUTH_MOCK__ = true;
    if (sessionStorage.getItem("e2e_seeded")) return;
    sessionStorage.setItem("e2e_seeded", "1");
    localStorage.setItem("ayra_guest_dismissed", "1");
    localStorage.setItem("ayra_lang", language);
    if (!id) return;
    const nickname = id.replace(/\W/g, "_").slice(0, 20);
    localStorage.setItem(`ayra:${id}:ayra_demo_v1`, JSON.stringify({ name: nickname, level: 1, xp: 0, onboarding: { status: "done", step: 5, answers: { nickname } } }));
    const profile = { id, nickname, locale: language, timezone: "UTC", age_group: null, minor_mode: false, consent_at: null, consent_version: null, created_at: "", updated_at: "" };
    localStorage.setItem("ayra_mock_auth_v1", JSON.stringify({ user: { id, email: `${id}@example.com`, created_at: "2026-12-01T00:00:00.000Z" }, profile }));
  }, { language: lang, id: account ?? null });
}

/** Signs this device into another onboarded mock account; the next navigation opens the app as that account. */
const signInAs = (page: Page, id: string) => page.evaluate((accountId) => {
  const nickname = accountId.replace(/\W/g, "_").slice(0, 20);
  if (!localStorage.getItem(`ayra:${accountId}:ayra_demo_v1`)) {
    localStorage.setItem(`ayra:${accountId}:ayra_demo_v1`, JSON.stringify({ name: nickname, level: 1, xp: 0, onboarding: { status: "done", step: 5, answers: { nickname } } }));
  }
  const profile = { id: accountId, nickname, locale: "ru", timezone: "UTC", age_group: null, minor_mode: false, consent_at: null, consent_version: null, created_at: "", updated_at: "" };
  localStorage.setItem("ayra_mock_auth_v1", JSON.stringify({ user: { id: accountId, email: `${accountId}@example.com`, created_at: "2026-12-01T00:00:00.000Z" }, profile }));
}, id);
const stored = (page: Page, key = KEY) => page.evaluate((k) => localStorage.getItem(k), key);

async function answer(page: Page, task: PracticeTask) {
  const card = page.getByTestId("academy-task");
  await expect(card).toHaveAttribute("data-task-id", task.id);
  if (task.kind === "numeric") await card.getByTestId("academy-number").fill(String(task.answer).replace(".", ","));
  else for (const id of task.correct) await card.locator(`[data-choice="${id}"] input`).check();
}
async function answerAndCheck(page: Page, task: PracticeTask) {
  await answer(page, task);
  await page.getByTestId("academy-check").click();
  await expect(page.getByTestId("academy-feedback")).toBeVisible();
}

test("RU 1440: opening records nothing; the «studied» mark is the person's own, survives a reload and can be removed", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  await page.goto(MATERIAL);
  await expect(page.getByTestId("academy-status")).toHaveAttribute("data-status", "notStarted");
  const mark = page.getByTestId("academy-study-mark");
  await expect(mark).toHaveAttribute("data-studied", "false");
  await expect(mark).toContainText("Открытие страницы изученным не считается.");
  // reading and scrolling to the end is not studying
  await page.mouse.wheel(0, 20000);
  await page.reload();
  await page.goto(PRACTICE);
  await expect(page.getByTestId("academy-task")).toBeVisible();
  expect(await stored(page)).toBeNull();

  await page.goto(MATERIAL);
  await page.getByTestId("academy-mark").click();
  await expect(mark).toHaveAttribute("data-studied", "true");
  await expect(page.getByTestId("academy-marked")).toContainText("Изучено");
  await expect(page.getByTestId("academy-status")).toHaveAttribute("data-status", "studied");
  await page.reload();
  await expect(page.getByTestId("academy-study-mark")).toHaveAttribute("data-studied", "true");

  await page.goto("/academy?tab=progress");
  await expect(page.getByTestId("academy-progress-materials")).toHaveAttribute("data-done", "1");
  await expect(page.getByTestId("academy-progress-materials")).toContainText("Изучено 1 из 12");
  await expect(page.getByTestId("academy-progress-materials")).toContainText("8%");
  await expect(page.getByTestId("academy-progress-practice")).toContainText("Завершено 0 из 12");
  await expect(page.getByTestId("academy-progress-denominator")).toContainText("опубликованные материалы (12) и наборы практики (12)");
  await expect(page.locator('[data-testid=academy-progress-topic][data-topic-id=topic_risk_mgmt] [data-testid=academy-status]')).toHaveAttribute("data-status", "studied");

  await page.goto(MATERIAL);
  await page.getByTestId("academy-unmark").click();
  await expect(page.getByTestId("academy-study-mark")).toHaveAttribute("data-studied", "false");
  await page.goto("/academy?tab=progress");
  await expect(page.getByRole("tabpanel")).toContainText("Прогресса пока нет");
});

test("RU 1440: an unfinished practice continues after a reload with its answers; a finished one is saved, shown and can be retried", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  await page.goto(PRACTICE);
  await answerAndCheck(page, RISK.tasks[0]);
  await page.getByTestId("academy-next").click();
  await answer(page, RISK.tasks[1]); // answered, not checked yet
  await page.reload();

  await expect(page.getByTestId("academy-resumed")).toContainText("Продолжаете незавершённую попытку");
  await expect(page.getByTestId("academy-progress")).toHaveText("Задание 2 из 6");
  const card = page.getByTestId("academy-task");
  await expect(card).toHaveAttribute("data-task-id", RISK.tasks[1].id);
  if (RISK.tasks[1].kind !== "numeric") for (const id of RISK.tasks[1].correct) await expect(card.locator(`[data-choice="${id}"] input`)).toBeChecked();
  if (shots) await page.screenshot({ path: `${shots}/progress-resumed-ru-1440.png`, fullPage: true });

  // the catalog and the topic page tell the same: unfinished, one of six answered
  await page.goto("/academy?tab=practice");
  const row = page.locator('[data-testid=academy-practice-row][href$="/risk/risk-in-money-and-percent/practice"]');
  await expect(row).toHaveAttribute("data-state", "draft");
  await expect(row).toContainText("Не завершено: отвечено 1 из 6");
  await expect(row).toContainText("Продолжить");
  await page.goto("/academy?tab=progress");
  await expect(page.getByTestId("academy-progress-continue")).toContainText("Риск на сделку");

  await page.goto(PRACTICE);
  await page.getByTestId("academy-check").click();
  for (const task of RISK.tasks.slice(2)) { await page.getByTestId("academy-next").click(); await answerAndCheck(page, task); }
  await page.getByTestId("academy-next").click();
  await expect(page.getByTestId("academy-score")).toHaveText("6 из 6 верно");
  await expect(page.getByTestId("academy-result-saved")).toBeVisible();

  await page.reload();
  // a finished attempt is not continued: a fresh one starts, and nothing was recorded by opening it
  await expect(page.getByTestId("academy-progress")).toHaveText("Задание 1 из 6");
  await expect(page.getByTestId("academy-resumed")).toHaveCount(0);
  await page.goto(MATERIAL);
  await expect(page.getByTestId("academy-practice-state")).toHaveText("Последний результат: 6 из 6");
  await expect(page.getByTestId("academy-status")).toHaveAttribute("data-status", "inProgress"); // practised, not marked studied

  await page.goto("/academy?tab=progress");
  await expect(page.getByTestId("academy-progress-practice")).toContainText("Завершено 1 из 12");
  await expect(page.getByTestId("academy-progress-answers")).toContainText("6 верно · 0 с ошибкой");
  await expect(page.getByTestId("academy-progress-continue")).toHaveCount(0);
  const action = page.locator('[data-testid=academy-progress-topic][data-topic-id=topic_risk_mgmt] [data-testid=academy-progress-action]');
  await expect(action).toHaveText("Повторить");
  await action.click();
  await expect(page).toHaveURL(new RegExp(`${PRACTICE}$`));
  await expect(page.getByTestId("academy-progress")).toHaveText("Задание 1 из 6");

  // a retry with one mistake: the history keeps both, the latest full round is the result shown
  await page.getByTestId("academy-number").fill("0,35");
  await page.getByTestId("academy-check").click();
  for (const task of RISK.tasks.slice(1)) { await page.getByTestId("academy-next").click(); await answerAndCheck(page, task); }
  await page.getByTestId("academy-next").click();
  await expect(page.getByTestId("academy-score")).toHaveText("5 из 6 верно");
  const record = JSON.parse((await stored(page))!);
  expect(record.topics.topic_risk_mgmt.results.map((r: { correct: number }) => r.correct)).toEqual([6, 5]);
  await page.getByTestId("academy-retry-mistakes").click();
  await answerAndCheck(page, RISK.tasks[0]);
  await page.getByTestId("academy-next").click();
  await page.goto("/academy?tab=progress");
  // the round of mistakes is history only: the result shown stays the latest full round
  await expect(page.getByTestId("academy-progress-answers")).toContainText("5 верно · 1 с ошибкой");
});

test("RU 1440: «Start over» drops the unfinished attempt", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  await page.goto(PRACTICE);
  await answerAndCheck(page, RISK.tasks[0]);
  await page.reload();
  await page.getByTestId("academy-restart").click();
  await expect(page.getByTestId("academy-progress")).toHaveText("Задание 1 из 6");
  await expect(page.getByTestId("academy-number")).toHaveValue("");
  await page.reload();
  await expect(page.getByTestId("academy-resumed")).toHaveCount(0);
  expect(JSON.parse((await stored(page))!).topics).toEqual({});
});

test("guest, account A and account B never see each other's progress; signing out in another tab switches this one live", async ({ context }) => {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  await page.goto(MATERIAL);
  await page.getByTestId("academy-mark").click();
  await expect(page.getByTestId("academy-study-mark")).toHaveAttribute("data-studied", "true");

  // account A on this device: its own empty progress, then its own mark on another topic
  await signInAs(page, "mock-academy-a");
  await page.goto("/academy?tab=progress");
  await expect(page.getByRole("tabpanel")).toContainText("Прогресса пока нет");
  await page.goto("/academy/risk/drawdown-and-recovery");
  await page.getByTestId("academy-mark").click();
  await expect(page.getByTestId("academy-study-mark")).toHaveAttribute("data-studied", "true");
  await page.goto(MATERIAL);
  await expect(page.getByTestId("academy-study-mark")).toHaveAttribute("data-studied", "false");
  expect(await stored(page, `ayra:mock-academy-a:${KEY}`)).toContain("topic_drawdown");

  // a second tab signs out: this tab follows to the guest without a reload and shows the guest's mark, not A's
  await page.goto("/academy?tab=progress");
  await expect(page.locator("[data-testid=academy-progress-topic][data-topic-id=topic_drawdown] [data-testid=academy-status]")).toHaveAttribute("data-status", "studied");
  const other = await context.newPage();
  await other.addInitScript(() => { (window as unknown as { __AYRA_E2E_AUTH_MOCK__: boolean }).__AYRA_E2E_AUTH_MOCK__ = true; });
  await other.goto("/settings/account");
  await other.getByRole("button", { name: "Выйти" }).click();
  await expect(page.locator("[data-testid=academy-progress-topic][data-topic-id=topic_risk_mgmt] [data-testid=academy-status]")).toHaveAttribute("data-status", "studied");
  await expect(page.locator("[data-testid=academy-progress-topic][data-topic-id=topic_drawdown] [data-testid=academy-status]")).toHaveAttribute("data-status", "notStarted");

  // account B: empty again; back to A: A's mark only
  await signInAs(page, "mock-academy-b");
  await page.goto("/academy?tab=progress");
  await expect(page.getByRole("tabpanel")).toContainText("Прогресса пока нет");
  await signInAs(page, "mock-academy-a");
  await page.goto("/academy?tab=progress");
  await expect(page.getByTestId("academy-progress-materials")).toContainText("Изучено 1 из 12");
  await expect(page.locator("[data-testid=academy-progress-topic][data-topic-id=topic_drawdown] [data-testid=academy-status]")).toHaveAttribute("data-status", "studied");
  await expect(page.locator("[data-testid=academy-progress-topic][data-topic-id=topic_risk_mgmt] [data-testid=academy-status]")).toHaveAttribute("data-status", "notStarted");
});

test("an unfinished practice of account A is not continued by the guest, and a practice open in another tab follows the switch", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru", "mock-academy-a");
  await page.goto(PRACTICE);
  await answerAndCheck(page, RISK.tasks[0]);
  await page.goto("/settings/account");
  await page.getByRole("button", { name: "Выйти" }).click();
  await page.goto(PRACTICE);
  await expect(page.getByTestId("academy-progress")).toHaveText("Задание 1 из 6");
  await expect(page.getByTestId("academy-resumed")).toHaveCount(0);
  await expect(page.getByTestId("academy-number")).toHaveValue("");
  expect(await stored(page)).toBeNull(); // the guest's record was never written
  expect(await stored(page, `ayra:mock-academy-a:${KEY}`)).toContain(RISK.tasks[0].id);
});

test("two tabs: a mark in one tab shows in the other without a reload", async ({ context }) => {
  const one = await context.newPage();
  await visitor(one, "ru");
  await one.goto("/academy?tab=progress");
  await expect(one.getByRole("tabpanel")).toContainText("Прогресса пока нет");
  const two = await context.newPage();
  await two.addInitScript(() => { (window as unknown as { __AYRA_E2E_AUTH_MOCK__: boolean }).__AYRA_E2E_AUTH_MOCK__ = true; });
  await two.goto(MATERIAL);
  await two.getByTestId("academy-mark").click();
  await expect(one.getByTestId("academy-progress-materials")).toContainText("Изучено 1 из 12");
});

test("storage refuses writes: no false progress, an honest message, the practice still works in the page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.includes("academy_progress")) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      return set.call(this, key, value);
    };
  });
  await page.goto(MATERIAL);
  await page.getByTestId("academy-mark").click();
  await expect(page.getByTestId("academy-progress-error")).toHaveText("Хранилище браузера недоступно или заполнено, прогресс не изменён.");
  await expect(page.getByTestId("academy-study-mark")).toHaveAttribute("data-studied", "false");
  await expect(page.getByTestId("academy-status")).toHaveAttribute("data-status", "notStarted");

  await page.goto(PRACTICE);
  await answer(page, RISK.tasks[0]);
  await expect(page.getByTestId("academy-save-error")).toContainText("Ответы этой попытки не сохраняются на устройстве.");
  await page.getByTestId("academy-check").click();
  for (const task of RISK.tasks.slice(1)) { await page.getByTestId("academy-next").click(); await answerAndCheck(page, task); }
  await page.getByTestId("academy-next").click();
  await expect(page.getByTestId("academy-score")).toHaveText("6 из 6 верно");
  await expect(page.getByTestId("academy-result-not-saved")).toContainText("Результат не сохранён.");
  await expect(page.getByTestId("academy-result-saved")).toHaveCount(0);
  await page.goto("/academy?tab=progress");
  await expect(page.getByRole("tabpanel")).toContainText("Прогресса пока нет");
});

test("recovery: an unreadable record is set aside before the first write; a newer version's record is never overwritten; an old version's draft is not continued", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  await page.addInitScript((key) => {
    if (sessionStorage.getItem("academy_seeded")) return;
    sessionStorage.setItem("academy_seeded", "1");
    localStorage.setItem(key, "{not json");
  }, KEY);
  await page.goto("/academy?tab=progress");
  await expect(page.getByRole("tabpanel")).toContainText("Сохранённый прогресс не удалось прочитать");
  await page.goto(MATERIAL);
  await page.getByTestId("academy-mark").click();
  await expect(page.getByTestId("academy-study-mark")).toHaveAttribute("data-studied", "true");
  expect(await stored(page, "ayra_academy_progress_unreadable")).toBe("{not json");

  // a record written by a newer app: shown as such, the mark is refused, nothing overwritten
  const newer = JSON.stringify({ version: 2, topics: {} });
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, newer]);
  await page.goto(MATERIAL);
  await page.getByTestId("academy-unmark").or(page.getByTestId("academy-mark")).click();
  await expect(page.getByTestId("academy-progress-error")).toContainText("более новой версией AYRA");
  expect(await stored(page)).toBe(newer);

  // a draft of the set's earlier version: not restored, said so, a fresh attempt starts
  const old = { version: 1, topics: { topic_risk_mgmt: { results: [], draft: {
    id: "attempt-old-0001", setVersion: "1.1", round: "all", ids: RISK.tasks.map((t) => t.id), index: 2,
    answers: { [RISK.tasks[0].id]: { kind: "numeric", text: "0,34" } }, checked: [RISK.tasks[0].id], updatedAt: "2026-12-01T10:00:00.000Z" } } } };
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [KEY, JSON.stringify(old)]);
  await page.goto(PRACTICE);
  await expect(page.getByTestId("academy-stale-draft")).toHaveText("Набор обновлён до версии 1.2: незавершённая попытка прежней версии не восстановлена.");
  await expect(page.getByTestId("academy-progress")).toHaveText("Задание 1 из 6");
});

test("EN 360: the Progress tab reads on a phone — one language, real counts, no sideways scroll", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await visitor(page, "en");
  await page.goto(MATERIAL);
  await page.getByTestId("academy-mark").click();
  await expect(page.getByTestId("academy-marked")).toContainText("Studied on");
  await page.goto(PRACTICE);
  await answerAndCheck(page, RISK.tasks[0]);
  await page.goto("/academy?tab=progress");
  await expect(page.getByTestId("academy-progress-materials")).toContainText("1 of 12 studied");
  await expect(page.getByTestId("academy-progress-practice")).toContainText("0 of 12 completed");
  await expect(page.getByTestId("academy-progress-continue")).toContainText("Unfinished: 1 of 6 answered");
  await expect(page.getByTestId("academy-device-note")).toContainText("kept on this device");
  expect(await page.locator("main").innerText()).not.toMatch(/[А-Яа-яЁё]/);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  for (const link of await page.getByTestId("academy-progress-action").all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(36);
  if (shots) await page.screenshot({ path: `${shots}/progress-tab-en-360.png`, fullPage: true });
});

test("RU 1440: the Progress tab with real progress", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  await page.goto(MATERIAL);
  await page.getByTestId("academy-mark").click();
  await page.goto(PRACTICE);
  for (const [i, task] of RISK.tasks.entries()) { if (i) await page.getByTestId("academy-next").click(); await answerAndCheck(page, task); }
  await page.getByTestId("academy-next").click();
  const bias = PRACTICE_SETS.find((s) => s.topic === "topic_biases")!;
  await page.goto("/academy/psychology/confirmation-anchoring-survivorship/practice");
  await answerAndCheck(page, bias.tasks[0]);
  await page.goto("/academy?tab=progress");
  await expect(page.getByTestId("academy-progress-direction")).toHaveCount(6);
  await expect(page.locator("[data-testid=academy-progress-direction][data-direction=risk]")).toContainText("Материалы 1 из 2 · практика 1 из 2");
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  if (shots) await page.screenshot({ path: `${shots}/progress-tab-ru-1440.png`, fullPage: true });
});
