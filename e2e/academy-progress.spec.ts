import { test, expect, type Page } from "@playwright/test";
import { PRACTICE_SETS } from "../content/academy/practice";
import type { PracticeTask } from "../content/academy/types";

// AC-4a Academy Learning Progress on this device: an explicit «studied» mark, practice saved and continued after a reload,
// results and history, the Progress tab, separate progress per guest and account, several tabs, and refused writes.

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
/** A record of the space fence (IndexedDB «ayra_space_fence»), read the way another tab would; null when none. */
const stored = (page: Page, space = "guest", name = "academy-progress") => page.evaluate(([s, n]) => new Promise<string | null>((resolve, reject) => {
  const req = indexedDB.open("ayra_space_fence");
  req.onupgradeneeded = () => req.transaction?.abort(); // not created by the app yet: do not create it here
  req.onerror = () => resolve(null);
  req.onsuccess = () => {
    const db = req.result;
    if (!db.objectStoreNames.contains("records")) { db.close(); resolve(null); return; }
    const get = db.transaction("records").objectStore("records").get([s, n]);
    get.onsuccess = () => { db.close(); resolve(typeof get.result === "string" ? get.result : null); };
    get.onerror = () => reject(get.error);
  };
}), [space, name] as const);
/** Puts text straight into the store, as a damaged disk, an older or a newer app could leave it. */
const putStored = (page: Page, raw: string, space = "guest") => page.evaluate(([s, text]) => new Promise<void>((resolve, reject) => {
  const req = indexedDB.open("ayra_space_fence", 1);
  req.onupgradeneeded = () => { req.result.createObjectStore("spaces"); req.result.createObjectStore("records"); };
  req.onsuccess = () => {
    const tx = req.result.transaction("records", "readwrite");
    tx.objectStore("records").put(text, [s, "academy-progress"]);
    tx.oncomplete = () => { req.result.close(); resolve(); };
    tx.onerror = () => reject(tx.error);
  };
  req.onerror = () => reject(req.error);
}), [space, raw] as const);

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
  await expect(page.getByTestId("academy-result-saved")).toBeVisible();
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
  await expect.poll(async () => JSON.parse((await stored(page))!).topics).toEqual({});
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
  expect(await stored(page, "account:mock-academy-a")).toContain("topic_drawdown");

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
  expect(await stored(page, "account:mock-academy-a")).toContain(RISK.tasks[0].id);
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
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<IDBObjectStore["put"]>) {
      if (this.name === "records") throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      return put.apply(this, args);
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
  await page.goto("/academy");
  await putStored(page, "{not json");
  await page.goto("/academy?tab=progress");
  await expect(page.getByRole("tabpanel")).toContainText("Сохранённый прогресс не удалось прочитать");
  await page.goto(MATERIAL);
  await page.getByTestId("academy-mark").click();
  await expect(page.getByTestId("academy-study-mark")).toHaveAttribute("data-studied", "true");
  expect(JSON.parse((await stored(page, "guest", "academy-progress-backups"))!).map((b: { raw: string }) => b.raw)).toEqual(["{not json"]);
  await page.goto("/academy?tab=progress");
  await expect(page.getByTestId("academy-progress-backups")).toContainText("отложена в резервную копию");

  // a record written by a newer app, in a shape this app does not know: shown as such, the mark is refused, nothing overwritten
  const newer = JSON.stringify({ version: 2, records: {} });
  await putStored(page, newer);
  await page.goto(MATERIAL);
  await page.getByTestId("academy-unmark").or(page.getByTestId("academy-mark")).click();
  await expect(page.getByTestId("academy-progress-error")).toContainText("более новой версией AYRA");
  expect(await stored(page)).toBe(newer);

  // a draft of the set's earlier version: not restored, said so, a fresh attempt starts
  const old = { version: 1, topics: { topic_risk_mgmt: { results: [], draft: {
    id: "attempt-old-0001", rev: 3, setVersion: "1.1", round: "all", ids: RISK.tasks.map((t) => t.id), index: 1,
    answers: { [RISK.tasks[0].id]: { kind: "numeric", text: "0,34" } }, checked: [RISK.tasks[0].id], updatedAt: "2026-12-01T10:00:00.000Z" } } } };
  await putStored(page, JSON.stringify(old));
  await page.goto(PRACTICE);
  await expect(page.getByTestId("academy-stale-draft")).toHaveText("Набор обновлён до версии 1.2: незавершённая попытка прежней версии не восстановлена.");
  await expect(page.getByTestId("academy-progress")).toHaveText("Задание 1 из 6");
  // the new attempt takes the old one's place once something is answered
  await answerAndCheck(page, RISK.tasks[0]);
  await expect.poll(async () => JSON.parse((await stored(page))!).topics.topic_risk_mgmt.draft.setVersion).toBe("1.2");

  // a damaged draft of the current version (a «full» round of one task) is not continued and never counted as six
  const damaged = { version: 1, topics: { topic_risk_mgmt: { results: [], draft: {
    id: "attempt-bad-0001", rev: 1, setVersion: "1.2", round: "all", ids: [RISK.tasks[0].id], index: 0,
    answers: { [RISK.tasks[0].id]: { kind: "numeric", text: "0,34" } }, checked: [RISK.tasks[0].id], updatedAt: "2026-12-01T10:00:00.000Z" } } } };
  await putStored(page, JSON.stringify(damaged));
  await page.goto(PRACTICE);
  await expect(page.getByTestId("academy-invalid-draft")).toBeVisible();
  await expect(page.getByTestId("academy-progress")).toHaveText("Задание 1 из 6");
  await page.goto("/academy?tab=progress");
  await expect(page.getByTestId("academy-progress-practice")).toContainText("Завершено 0 из 12");
});

test("two tabs on the same practice: the tab that fell behind gets a conflict, not «saved», and can load the saved state", async ({ context }) => {
  const one = await context.newPage();
  await one.setViewportSize({ width: 1440, height: 900 });
  await visitor(one, "ru");
  await one.goto(PRACTICE);
  await answerAndCheck(one, RISK.tasks[0]);
  await expect.poll(async () => JSON.parse((await stored(one)) ?? "{}").topics?.topic_risk_mgmt?.draft?.checked?.length).toBe(1);

  const atOpen = await stored(one);
  const two = await context.newPage();
  await two.setViewportSize({ width: 1440, height: 900 });
  await two.addInitScript(() => { (window as unknown as { __AYRA_E2E_AUTH_MOCK__: boolean }).__AYRA_E2E_AUTH_MOCK__ = true; });
  await two.goto(PRACTICE);
  await expect(two.getByTestId("academy-resumed")).toBeVisible(); // both tabs now stand on the same saved state
  await two.waitForTimeout(300);
  expect(await stored(two)).toBe(atOpen); // opening a practice writes nothing, not even the restored attempt again

  // tab one moves on and answers the second task
  await one.getByTestId("academy-next").click();
  await answerAndCheck(one, RISK.tasks[1]);
  await expect.poll(async () => JSON.parse((await stored(one))!).topics.topic_risk_mgmt.draft.checked.length).toBe(2);
  const before = await stored(one);

  // tab two, behind, tries to change the same attempt: refused, said so, nothing overwritten
  await two.getByTestId("academy-next").click();
  await expect(two.getByTestId("academy-save-stopped")).toHaveAttribute("data-reason", "conflict");
  expect(await stored(two)).toBe(before);
  await two.getByTestId("academy-reload").click();
  await expect(two.getByTestId("academy-progress")).toHaveText("Задание 2 из 6");
  await expect(two.getByTestId("academy-feedback")).toBeVisible(); // the second task as checked in tab one
});

test("RU 1440: a pasted answer longer than 500 characters is not cut to a shorter, maybe right, number", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  await page.goto(PRACTICE);
  // «0,34» is the right answer; with the trailing text the whole is 501 characters, too long to be an answer
  const pasted = "0,34" + " ".repeat(496) + "9";
  expect(pasted.length).toBe(501);
  await page.evaluate((text) => navigator.clipboard.writeText(text), pasted);
  const field = page.getByTestId("academy-number");
  await field.focus();
  await page.keyboard.press("Control+V");
  await expect(field).toHaveValue(pasted);
  await page.getByTestId("academy-check").click();
  await expect(page.getByTestId("academy-feedback")).toHaveAttribute("data-correct", "false");
  await expect(page.getByTestId("academy-out-of-range")).toBeVisible();
  await expect.poll(async () => JSON.parse((await stored(page)) ?? "{}").topics?.topic_risk_mgmt?.draft?.checked?.length).toBe(1);
  await page.reload();
  await expect(page.getByTestId("academy-feedback")).toHaveAttribute("data-correct", "false"); // still too long after a reload
  await expect(page.getByTestId("academy-out-of-range")).toBeVisible();
});

test("a browser without Web Locks: learning works, nothing is saved, and the page says so (RU and EN)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  await page.addInitScript(() => { Object.defineProperty(Navigator.prototype, "locks", { get: () => undefined, configurable: true }); });
  await page.goto(MATERIAL);
  await expect(page.getByTestId("academy-progress-unsupported")).toContainText("Этот браузер не даёт надёжно сохранять прогресс");
  await expect(page.getByTestId("academy-mark")).toHaveCount(0);
  await page.goto(PRACTICE);
  await expect(page.getByTestId("academy-practice-unsupported")).toContainText("ответы и результат не сохранятся");
  for (const [i, task] of RISK.tasks.entries()) { if (i) await page.getByTestId("academy-next").click(); await answerAndCheck(page, task); }
  await page.getByTestId("academy-next").click();
  await expect(page.getByTestId("academy-score")).toHaveText("6 из 6 верно");
  await expect(page.getByTestId("academy-result-not-saved")).toBeVisible();
  await expect(page.getByTestId("academy-result-saved")).toHaveCount(0);
  expect(await stored(page)).toBeNull();
  await page.evaluate(() => localStorage.setItem("ayra_lang", "en"));
  await page.goto("/academy?tab=progress");
  await expect(page.getByTestId("academy-progress-unsupported")).toContainText("This browser cannot keep progress reliably");
});

test("a practice open as account A follows a sign-out in another tab: the guest gets a fresh attempt, A's attempt stays A's", async ({ context }) => {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru", "mock-academy-a");
  await page.goto(PRACTICE);
  await answerAndCheck(page, RISK.tasks[0]);
  await expect.poll(async () => JSON.parse((await stored(page, "account:mock-academy-a")) ?? "{}").topics?.topic_risk_mgmt?.draft?.checked?.length).toBe(1);

  const other = await context.newPage();
  await other.addInitScript(() => { (window as unknown as { __AYRA_E2E_AUTH_MOCK__: boolean }).__AYRA_E2E_AUTH_MOCK__ = true; });
  await other.goto("/settings/account");
  await other.getByRole("button", { name: "Выйти" }).click();

  // without a reload, the open practice is now the guest's: a fresh attempt, none of A's answers
  await expect(page.getByTestId("academy-progress")).toHaveText("Задание 1 из 6");
  await expect(page.getByTestId("academy-feedback")).toHaveCount(0);
  await expect(page.getByTestId("academy-number")).toHaveValue("");
  await answer(page, RISK.tasks[0]);
  await expect.poll(async () => (await stored(page)) !== null).toBe(true);
  const guest = JSON.parse((await stored(page))!).topics.topic_risk_mgmt.draft;
  const ofA = JSON.parse((await stored(page, "account:mock-academy-a"))!).topics.topic_risk_mgmt.draft;
  expect(guest.id).not.toBe(ofA.id);
  expect(ofA.checked).toEqual([RISK.tasks[0].id]); // A's attempt untouched by the guest's
  expect(guest.checked).toEqual([]);

  // back as A: A's own attempt continues
  await signInAs(page, "mock-academy-a");
  await page.goto(PRACTICE);
  await expect(page.getByTestId("academy-resumed")).toBeVisible();
  await expect(page.getByTestId("academy-feedback")).toBeVisible();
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
  await expect(page.getByTestId("academy-study-mark")).toHaveAttribute("data-studied", "true"); // committed before the page is left
  await page.goto(PRACTICE);
  for (const [i, task] of RISK.tasks.entries()) { if (i) await page.getByTestId("academy-next").click(); await answerAndCheck(page, task); }
  await page.getByTestId("academy-next").click();
  await expect(page.getByTestId("academy-result-saved")).toBeVisible();
  const bias = PRACTICE_SETS.find((s) => s.topic === "topic_biases")!;
  await page.goto("/academy/psychology/confirmation-anchoring-survivorship/practice");
  await answerAndCheck(page, bias.tasks[0]);
  await page.goto("/academy?tab=progress");
  await expect(page.getByTestId("academy-progress-direction")).toHaveCount(6);
  await expect(page.locator("[data-testid=academy-progress-direction][data-direction=risk]")).toContainText("Материалы 1 из 2 · практика 1 из 2");
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  if (shots) await page.screenshot({ path: `${shots}/progress-tab-ru-1440.png`, fullPage: true });
});

/** Marks the space's erase as stopped after its commit point («started»), as a tab closed in the middle of an erase leaves it. */
const stopErase = (page: Page, space = "guest") => page.evaluate((s) => new Promise<void>((resolve, reject) => {
  const req = indexedDB.open("ayra_space_fence", 1);
  req.onupgradeneeded = () => { req.result.createObjectStore("spaces"); req.result.createObjectStore("records"); };
  req.onsuccess = () => {
    const tx = req.result.transaction(["spaces", "records"], "readwrite");
    tx.objectStore("spaces").put({ epoch: 1, erase: "started", at: "2026-12-04T10:00:00.000Z" }, s);
    tx.objectStore("records").delete(IDBKeyRange.bound([s], [s, []]));
    tx.oncomplete = () => { req.result.close(); resolve(); };
    tx.onerror = () => reject(tx.error);
  };
  req.onerror = () => reject(req.error);
}), space);
const deviceCard = (page: Page, title: string) => page.locator(".card", { hasText: title });

test("a guest whose only data is one studied topic: export as the guest (with the progress), delete after signing in (EN 360, RU 1440)", async ({ page }) => {
  // the guest has no game, Journal or Market Focus data here: only the Academy mark
  await page.setViewportSize({ width: 360, height: 780 });
  await visitor(page, "en");
  await page.goto(MATERIAL);
  await page.getByTestId("academy-mark").click();
  await expect(page.getByTestId("academy-study-mark")).toHaveAttribute("data-studied", "true");
  await page.goto("/settings/cloud");
  const guestCard = deviceCard(page, "Data on this device");
  await expect(guestCard.getByTestId("guest-academy")).toContainText("Academy progress of the guest");
  await expect(guestCard).not.toContainText("There is no guest data on this device.");
  // owner policy: the guest exports; deleting the guest profile is done after signing in, and the card says so
  await expect(guestCard.getByTestId("guest-only-note")).toContainText("In guest mode you can export. Deleting the guest profile from this device (Academy progress included)");
  await expect(guestCard.getByRole("button", { name: "Delete guest data" })).toHaveCount(0);
  if (shots) await page.screenshot({ path: `${shots}/guest-export-only-en-360.png`, fullPage: true });
  const download = page.waitForEvent("download");
  await guestCard.getByRole("button", { name: "Export" }).click();
  const file = JSON.parse(await (await (await download).createReadStream()).toArray().then((parts) => Buffer.concat(parts).toString("utf8")));
  expect(JSON.stringify(file.academyProgress)).toContain("topic_risk_mgmt");
  expect(await overflow(page)).toBeLessThanOrEqual(0);

  // signed into an account: the guest block offers deleting it; deleting takes the progress; nothing moves into the account
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => localStorage.setItem("ayra_lang", "ru"));
  await signInAs(page, "mock-academy-guest-only");
  await page.goto("/settings/cloud");
  const card = deviceCard(page, "Данные на этом устройстве");
  const block = card.getByTestId("guest-block");
  await expect(block.getByTestId("guest-academy")).toContainText("прогресс Академии гостя");
  await expect(block.getByTestId("guest-line")).toHaveCount(0); // no game or Journal data of the guest
  await expect(block.getByRole("button", { name: "Экспортировать" })).toBeVisible();
  await block.getByRole("button", { name: "Удалить данные гостя" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("input").fill("УДАЛИТЬ");
  await dialog.getByRole("button", { name: "Удалить данные гостя" }).click();
  await expect(block).toContainText("Гостевых данных на этом устройстве нет.");
  await expect(block.getByTestId("guest-academy")).toHaveCount(0);
  expect(await stored(page)).toBeNull();
  expect(await stored(page, "account:mock-academy-guest-only")).toBeNull(); // no automatic transfer into the account
});

test("an erase that did not finish: nothing is saved and the page says so (RU 1440, EN 360); repeating the delete in Settings ends it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  await page.goto("/academy");
  await stopErase(page); // the guest's erase stopped after its commit point (the erasing tab was closed)
  await page.goto(MATERIAL);
  await expect(page.getByTestId("academy-progress-erasing")).toContainText("Удаление данных этого профиля с устройства не завершено");
  await expect(page.getByTestId("academy-mark")).toHaveCount(0);
  await page.goto(PRACTICE);
  await expect(page.getByTestId("academy-practice-unsupported")).toContainText("пока удаление не будет повторено");
  for (const [i, task] of RISK.tasks.entries()) { if (i) await page.getByTestId("academy-next").click(); await answerAndCheck(page, task); }
  await page.getByTestId("academy-next").click();
  await expect(page.getByTestId("academy-result-not-saved")).toBeVisible();
  await expect(page.getByTestId("academy-result-saved")).toHaveCount(0);
  expect(await stored(page)).toBeNull();

  await page.setViewportSize({ width: 360, height: 780 });
  await page.evaluate(() => localStorage.setItem("ayra_lang", "en"));
  await page.goto("/academy?tab=progress");
  await expect(page.getByTestId("academy-progress-erasing")).toContainText("Erasing this profile's data from the device did not finish");
  expect(await page.locator("main").innerText()).not.toMatch(/[А-Яа-яЁё]/);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  if (shots) await page.screenshot({ path: `${shots}/erase-unfinished-en-360.png`, fullPage: true });

  // the unfinished erase counts as guest data: Settings offers the delete again; repeating it finishes the erase
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => localStorage.setItem("ayra_lang", "ru"));
  await signInAs(page, "mock-academy-erase-retry");
  await page.goto("/settings/cloud");
  const block = deviceCard(page, "Данные на этом устройстве").getByTestId("guest-block");
  await expect(block.getByTestId("guest-academy")).toBeVisible();
  await block.getByRole("button", { name: "Удалить данные гостя" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("input").fill("УДАЛИТЬ");
  await dialog.getByRole("button", { name: "Удалить данные гостя" }).click();
  await expect(block).toContainText("Гостевых данных на этом устройстве нет.");

  // back to the guest: progress is saved again
  await page.goto("/settings/account");
  await page.getByRole("button", { name: "Выйти" }).click();
  await page.goto(MATERIAL);
  await page.getByTestId("academy-mark").click();
  await expect(page.getByTestId("academy-study-mark")).toHaveAttribute("data-studied", "true");
  expect(await stored(page)).toContain("topic_risk_mgmt");
});

/** From the next navigation on, the page has no IndexedDB API while the flag is set (the data itself stays in the browser). */
const hideIndexedDb = (page: Page) => page.addInitScript(() => {
  if (localStorage.getItem("e2e_no_idb") !== "1") return;
  Object.defineProperty(window, "indexedDB", { configurable: true, get: () => undefined });
});

test("IndexedDB turned off after the guest studied a topic: the delete is refused and says why, nothing is lost; back on, the delete finishes (RU 1440, EN 360)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  await hideIndexedDb(page);
  await page.goto(MATERIAL);
  await page.getByTestId("academy-mark").click();
  await expect(page.getByTestId("academy-study-mark")).toHaveAttribute("data-studied", "true");
  await signInAs(page, "mock-academy-idb-off");
  await page.evaluate(() => localStorage.setItem("e2e_no_idb", "1"));
  await page.goto("/settings/cloud");
  expect(await page.evaluate(() => typeof window.indexedDB)).toBe("undefined");
  const block = deviceCard(page, "Данные на этом устройстве").getByTestId("guest-block");
  // unreachable is not «no data»: the card says the guest's progress cannot be checked and keeps the delete offered
  await expect(block.getByTestId("guest-academy")).toContainText("Не удалось проверить прогресс Академии гостя");
  await expect(block).not.toContainText("Гостевых данных на этом устройстве нет.");
  await block.getByRole("button", { name: "Удалить данные гостя" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator("input").fill("УДАЛИТЬ");
  await dialog.getByRole("button", { name: "Удалить данные гостя" }).click();
  await expect(deviceCard(page, "Данные на этом устройстве").getByRole("alert")).toContainText("Удаление не выполнено: хранилище браузера недоступно, ничего не удалено.");
  await expect(block.getByTestId("guest-academy")).toBeVisible(); // still offered, not reported deleted

  await page.setViewportSize({ width: 360, height: 780 });
  await page.evaluate(() => localStorage.setItem("ayra_lang", "en"));
  await page.goto("/settings/cloud");
  const blockEn = deviceCard(page, "Data on this device").getByTestId("guest-block");
  await expect(blockEn.getByTestId("guest-academy")).toContainText("The guest's Academy progress could not be checked");
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  if (shots) await page.screenshot({ path: `${shots}/idb-off-guest-en-360.png`, fullPage: true });

  // IndexedDB back: the progress is still there, and the repeated delete finishes
  await page.evaluate(() => localStorage.removeItem("e2e_no_idb"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => localStorage.setItem("ayra_lang", "ru"));
  await page.goto("/settings/cloud");
  expect(await stored(page)).toContain("topic_risk_mgmt");
  const again = deviceCard(page, "Данные на этом устройстве").getByTestId("guest-block");
  await expect(again.getByTestId("guest-academy")).toContainText("прогресс Академии гостя");
  await again.getByRole("button", { name: "Удалить данные гостя" }).click();
  await page.getByRole("dialog").locator("input").fill("УДАЛИТЬ");
  await page.getByRole("dialog").getByRole("button", { name: "Удалить данные гостя" }).click();
  await expect(again).toContainText("Гостевых данных на этом устройстве нет.");
  expect(await stored(page)).toBeNull();
});

test("the deleted-account notice while IndexedDB is off: nothing is erased and it says why; back on, the erase finishes (RU 1440, EN 360)", async ({ page }) => {
  const gone = "mock-academy-gone";
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  await hideIndexedDb(page);
  await page.goto("/academy");
  await page.evaluate((id) => {
    localStorage.setItem("ayra_deleted_accounts", JSON.stringify([id])); // deleted on the server, its copy still here
    localStorage.setItem(`ayra:${id}:ayra_journal_v1`, JSON.stringify({ trades: [] }));
    localStorage.setItem("e2e_no_idb", "1");
  }, gone);
  await page.goto("/academy");
  const notice = page.getByTestId("deleted-account-notice");
  await notice.getByTestId("deleted-account-erase").click();
  await expect(notice.getByTestId("deleted-account-erase-failed")).toContainText("Стирание не выполнено: хранилище браузера недоступно, ничего не удалено.");
  expect(await page.evaluate((id) => localStorage.getItem(`ayra:${id}:ayra_journal_v1`), gone)).not.toBeNull(); // nothing removed

  await page.setViewportSize({ width: 360, height: 780 });
  await page.evaluate(() => localStorage.setItem("ayra_lang", "en"));
  await page.reload();
  await notice.getByTestId("deleted-account-erase").click();
  await expect(notice.getByTestId("deleted-account-erase-failed")).toContainText("Nothing was erased: the browser's storage is unavailable.");
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  if (shots) await page.screenshot({ path: `${shots}/notice-idb-off-en-360.png`, fullPage: true });

  // IndexedDB back: the same notice, the repeat checks the database and finishes
  await page.evaluate(() => localStorage.removeItem("e2e_no_idb"));
  await page.reload();
  await notice.getByTestId("deleted-account-erase").click();
  await expect(notice).toHaveCount(0);
  expect(await page.evaluate((id) => localStorage.getItem(`ayra:${id}:ayra_journal_v1`), gone)).toBeNull();
});

/** Leaves the Academy database at a version this app cannot open (a newer AYRA): only Academy is unreadable, the rest is not. */
const newerFenceDb = (page: Page) => page.evaluate(() => new Promise<void>((resolve, reject) => {
  const req = indexedDB.open("ayra_space_fence", 2);
  req.onupgradeneeded = () => {
    if (!req.result.objectStoreNames.contains("spaces")) req.result.createObjectStore("spaces");
    if (!req.result.objectStoreNames.contains("records")) req.result.createObjectStore("records");
  };
  req.onsuccess = () => { req.result.close(); resolve(); };
  req.onerror = () => reject(req.error);
}));

test("Academy unreadable (a newer database), the rest readable: a partial export says so; the delete is refused and changes nothing (RU 1440, EN 360)", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  await page.goto(MATERIAL);
  await page.getByTestId("academy-mark").click();
  await expect(page.getByTestId("academy-study-mark")).toHaveAttribute("data-studied", "true");
  await signInAs(page, "mock-academy-partial");
  await page.goto("/settings/cloud");
  await page.evaluate(() => localStorage.setItem("ayra_journal_v1", JSON.stringify({ trades: [{ id: "g1" }] })));
  await newerFenceDb(page);
  await page.reload();
  const card = deviceCard(page, "Данные на этом устройстве");
  const block = card.getByTestId("guest-block");
  await expect(block.getByTestId("guest-academy")).toContainText("Не удалось проверить прогресс Академии гостя");
  // owner decision (variant a): the rest is exported, Academy is marked unavailable, the file is not shown as a full backup
  const download = page.waitForEvent("download");
  await block.getByRole("button", { name: "Экспортировать" }).click();
  const file = JSON.parse(await (await (await download).createReadStream()).toArray().then((parts) => Buffer.concat(parts).toString("utf8")));
  expect(file.academyProgress).toEqual({ status: "unavailable" });
  expect(file.data.ayra_journal_v1).toEqual({ trades: [{ id: "g1" }] });
  await expect(card).toContainText("Прогресс Академии в файл не включён: хранилище браузера недоступно. Это неполная резервная копия.");
  // the delete is refused before anything changes: the guest's Journal stays
  await block.getByRole("button", { name: "Удалить данные гостя" }).click();
  await page.getByRole("dialog").locator("input").fill("УДАЛИТЬ");
  await page.getByRole("dialog").getByRole("button", { name: "Удалить данные гостя" }).click();
  await expect(card.getByRole("alert")).toContainText("Удаление не выполнено: хранилище браузера недоступно, ничего не удалено.");
  expect(await page.evaluate(() => localStorage.getItem("ayra_journal_v1"))).toContain("g1");

  await page.setViewportSize({ width: 360, height: 780 });
  await page.evaluate(() => localStorage.setItem("ayra_lang", "en"));
  await page.reload();
  const cardEn = deviceCard(page, "Data on this device");
  const downloadEn = page.waitForEvent("download");
  await cardEn.getByTestId("guest-block").getByRole("button", { name: "Export" }).click();
  await downloadEn;
  await expect(cardEn).toContainText("Academy progress is not included: the browser's storage is unavailable. This is not a complete backup.");
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  if (shots) await page.screenshot({ path: `${shots}/partial-export-en-360.png`, fullPage: true });
});
