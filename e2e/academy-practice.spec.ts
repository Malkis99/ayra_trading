import { test, expect, type Page } from "@playwright/test";
import { PRACTICE_SETS } from "../content/academy/practice";
import { TOPICS } from "../content/academy/topics";
import { DIRECTIONS } from "../content/academy/directions";
import type { PracticeSet, PracticeTask } from "../content/academy/types";

// AC-3 Academy Practice: choosing a set, answering, the review after each answer, the attempt result, retrying the mistakes.
// Guest data only; the attempt lives in the page and nothing is stored.

async function visitor(page: Page, lang: "ru" | "en") {
  await page.addInitScript((language) => {
    (window as unknown as { __AYRA_E2E_AUTH_MOCK__: boolean }).__AYRA_E2E_AUTH_MOCK__ = true;
    if (sessionStorage.getItem("e2e_seeded")) return;
    sessionStorage.setItem("e2e_seeded", "1");
    localStorage.setItem("ayra_guest_dismissed", "1");
    localStorage.setItem("ayra_lang", language);
  }, lang);
}
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const shots = process.env.ACADEMY_SHOTS;
const practiceUrl = (set: PracticeSet) => {
  const topic = TOPICS.find((t) => t.id === set.topic)!;
  return `/academy/${DIRECTIONS.find((d) => d.id === topic.direction)!.slug}/${topic.slug}/practice`;
};
const RISK = PRACTICE_SETS.find((s) => s.topic === "topic_risk_mgmt")!;

/** Gives the right answer to the task on screen (straight from the task data) and checks it. */
async function answerRight(page: Page, task: PracticeTask, lang: "ru" | "en") {
  const card = page.getByTestId("academy-task");
  await expect(card).toHaveAttribute("data-task-id", task.id);
  if (task.kind === "numeric") await card.getByTestId("academy-number").fill(lang === "ru" ? String(task.answer).replace(".", ",") : String(task.answer));
  else for (const id of task.correct) await card.locator(`[data-choice="${id}"] input`).check();
  await page.getByTestId("academy-check").click();
  await expect(page.getByTestId("academy-feedback"), task.id).toHaveAttribute("data-correct", "true");
}

test("RU 1440: from the Practice tab to a set; a wrong number names the typical mistake, the review shows the calculation and the material", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  await page.goto("/academy?tab=practice");
  const catalog = page.getByTestId("academy-practice");
  await expect(catalog.getByRole("heading", { level: 2 })).toHaveCount(6);
  await expect(catalog.getByTestId("academy-practice-row")).toHaveCount(12);
  await expect(catalog).toContainText("Последний результат и незавершённая попытка сохраняются на этом устройстве");
  if (shots) await page.screenshot({ path: `${shots}/practice-catalog-ru-1440.png` });
  await catalog.getByRole("link", { name: "Начать практику по теме «Риск на сделку, размер позиции и соотношение риска к прибыли»" }).click();

  await expect(page).toHaveURL(/\/academy\/risk\/risk-in-money-and-percent\/practice$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Практика: Риск на сделку, размер позиции и соотношение риска к прибыли");
  await expect(page.getByTestId("academy-progress")).toHaveText("Задание 1 из 6");
  await expect(page.getByRole("progressbar", { name: "Ход попытки" })).toHaveAttribute("aria-valuenow", "1");
  const check = page.getByTestId("academy-check");
  await expect(check).toBeDisabled();

  // rounding the size up: wrong, and the review says why, gives the right answer, the steps and the section to reread
  await page.getByTestId("academy-number").fill("0,35");
  await check.click();
  const feedback = page.getByTestId("academy-feedback");
  await expect(feedback).toHaveAttribute("data-correct", "false");
  await expect(feedback).toContainText("Неверно");
  await expect(feedback).toContainText("Похоже на типичную ошибку. Округление вверх: 0,35 × 350 = 122,50 $ — больше бюджета 120 $.");
  await expect(feedback.getByTestId("academy-right-answer")).toHaveText("0,34 лота");
  await expect(feedback).toContainText("120 ÷ 350 = 0,3428… → вниз до шага 0,01 = 0,34 лота.");
  await expect(feedback).toContainText("Допущения: Плановый риск");
  await expect(feedback.getByTestId("academy-read-material")).toHaveText("Перечитать в материале: «Размер позиции»");
  await expect(feedback.getByTestId("academy-read-material")).toHaveAttribute("href", "/academy/risk/risk-in-money-and-percent#size");
  await expect(page.getByTestId("academy-number")).toHaveAttribute("readonly", "");
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  if (shots) await page.screenshot({ path: `${shots}/practice-wrong-number-ru-1440.png`, fullPage: true });
  await page.getByTestId("academy-next").click();

  // the rest: right, right, right, right, and the mistake task with one of its two mistakes found
  await expect(page.getByTestId("academy-progress")).toHaveText("Задание 2 из 6");
  for (const task of RISK.tasks.slice(1, 5)) { await answerRight(page, task, "ru"); await page.getByTestId("academy-next").click(); }
  const mistakes = RISK.tasks[5];
  expect(mistakes.kind).toBe("mistake");
  await expect(page.getByTestId("academy-task")).toContainText("Отметьте все подходящие варианты");
  await page.locator('[data-choice="a"] input').check();
  await check.click();
  await expect(feedback).toHaveAttribute("data-correct", "false");
  // every choice is explained: the missed mistake is marked as a right choice, the rest as wrong ones
  await expect(feedback.getByTestId("academy-choice-review")).toHaveCount(4);
  await expect(feedback.locator('[data-choice="b"]')).toContainText("Верный вариант");
  await expect(feedback.locator('[data-choice="b"]')).toContainText("округление вверх превышает риск");
  await expect(feedback.locator('[data-choice="a"]')).toContainText("ваш выбор");
  if (shots) await page.screenshot({ path: `${shots}/practice-mistake-review-ru-1440.png`, fullPage: true });
  await page.getByTestId("academy-next").click();

  // the attempt result: saved on this device (AC-4a), no XP, not confirmed mastery
  const results = page.getByTestId("academy-practice-results");
  await expect(results.getByTestId("academy-score")).toHaveText("4 из 6 верно");
  await expect(results).toContainText("Он не начисляет XP и Coins и не считается подтверждённым освоением темы.");
  await expect(results.getByTestId("academy-result-saved")).toHaveText("Результат сохранён на этом устройстве.");
  await expect(results.locator('[data-testid=academy-review-item][data-correct="false"]')).toHaveCount(2);
  const first = results.getByTestId("academy-review-item").first();
  await first.locator("summary").click();
  await expect(first).toContainText("Ваш ответ: 0,35 лота");
  await expect(first).toContainText("Правильный ответ: 0,34 лота");
  if (shots) await page.screenshot({ path: `${shots}/practice-results-ru-1440.png`, fullPage: true });

  // only the two mistakes again
  await results.getByTestId("academy-retry-mistakes").click();
  await expect(page.getByTestId("academy-practice-session")).toHaveAttribute("data-round", "mistakes");
  await expect(page.getByTestId("academy-progress")).toHaveText("Задание 1 из 2");
  await answerRight(page, RISK.tasks[0], "ru"); await page.getByTestId("academy-next").click();
  await answerRight(page, RISK.tasks[5], "ru"); await page.getByTestId("academy-next").click();
  await expect(results.getByTestId("academy-score")).toHaveText("2 из 2 верно");
  await expect(results).toContainText("Повтор ошибок");

  // a fresh attempt starts from the first exercise with nothing filled in
  await results.getByTestId("academy-retry").click();
  await expect(page.getByTestId("academy-progress")).toHaveText("Задание 1 из 6");
  await expect(page.getByTestId("academy-number")).toHaveValue("");
});

test("keyboard: choose with the arrows, check with Enter; focus moves to the review and on to the next exercise", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  const set = PRACTICE_SETS.find((s) => s.topic === "topic_market_participants")!;
  await page.goto(practiceUrl(set));
  const first = set.tasks[0];
  expect(first.kind).toBe("single");
  const radios = page.getByTestId("academy-task").getByRole("radio");
  await radios.first().focus();
  // single answer: the arrows move the choice inside the group
  const target = first.kind === "single" ? ["a", "b", "c", "d"].indexOf(first.correct[0]) : 0;
  await page.keyboard.press("Space");
  for (let i = 0; i < target; i += 1) await page.keyboard.press("ArrowDown");
  await expect(radios.nth(target)).toBeChecked();
  await page.keyboard.press("Tab"); // the radio group is one stop; next is the check button
  await expect(page.getByTestId("academy-check")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("academy-feedback")).toHaveAttribute("data-correct", "true");
  await expect(page.getByTestId("academy-feedback")).toBeFocused();
  await page.keyboard.press("Tab"); // the material link
  await page.keyboard.press("Tab"); // the next button
  await expect(page.getByTestId("academy-next")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("academy-progress")).toHaveText("Задание 2 из 6");
  await expect(page.getByRole("heading", { level: 2, name: /лучшая цена продажи/ })).toBeFocused();
  // a number is submitted with Enter from the field
  await page.getByTestId("academy-number").fill("1,1004");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("academy-feedback")).toHaveAttribute("data-correct", "true");
});

test("numeric input: the field names its unit for screen readers, a foreign unit is refused, the answer is shown with its unit once", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  const set = PRACTICE_SETS.find((s) => s.topic === "topic_order_types")!;
  await page.goto(practiceUrl(set));
  await answerRight(page, set.tasks[0], "ru");
  await page.getByTestId("academy-next").click();
  // $80: the field says «in dollars» to a screen reader; the hint gives the precision and the accepted unit
  const field = page.getByRole("textbox", { name: "Ваш ответ, в долларах" });
  await expect(field).toBeVisible();
  await expect(page.getByTestId("academy-number-hint")).toHaveText("Целое число. Можно с единицей «$» или без неё; дробную часть отделите запятой или точкой");
  await field.fill("80%");
  await page.getByTestId("academy-check").click();
  await expect(page.getByTestId("academy-feedback")).toHaveAttribute("data-correct", "false");
  await expect(page.getByTestId("academy-wrong-unit")).toHaveText("Ответ записан в другой единице. Здесь нужен ответ в «$».");
  await expect(page.getByTestId("academy-right-answer")).toHaveText("80 $");
  if (shots) await page.screenshot({ path: `${shots}/practice-wrong-unit-ru-1440.png`, fullPage: true });
  await page.getByTestId("academy-next").click();
  // the next exercise (20 pips) with its unit typed in: right, and the review writes the unit once
  await page.getByTestId("academy-number").fill("20 пунктов");
  await page.getByTestId("academy-check").click();
  await expect(page.getByTestId("academy-feedback")).toHaveAttribute("data-correct", "true");
  for (const task of set.tasks.slice(3)) { await page.getByTestId("academy-next").click(); await answerRight(page, task, "ru"); }
  await page.getByTestId("academy-next").click();
  const review = page.getByTestId("academy-review-item");
  await review.nth(1).locator("summary").click();
  await expect(review.nth(1)).toContainText("Ваш ответ: 80%"); // a foreign unit is shown as typed
  await review.nth(2).locator("summary").click();
  await expect(review.nth(2)).toContainText("Ваш ответ: 20 пунктов");
  await expect(review.nth(2)).not.toContainText("пунктов пунктов");
  // an over-precise size is not a size on the 0,01 step
  const risk = PRACTICE_SETS.find((s) => s.topic === "topic_risk_mgmt")!;
  await page.goto(practiceUrl(risk));
  await page.getByTestId("academy-number").fill("0,3401");
  await page.getByTestId("academy-check").click();
  await expect(page.getByTestId("academy-too-precise")).toHaveText("Ответ нужен с точностью до 0,01: округлите его.");
});

// Codex re-audit of fb67775: «80.» with 101 decimals threw a RangeError on the results screen, 309 nines were read as Infinity
for (const [lang, width] of [["ru", 1440], ["en", 360]] as const) {
  test(`${lang.toUpperCase()} ${width}: extreme numbers are refused without breaking the page — check, finish the set, open the review, retry the mistakes`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
    await visitor(page, lang);
    const set = PRACTICE_SETS.find((s) => s.topic === "topic_order_types")!;
    const [first, dollars, pips, ...rest] = set.tasks;
    expect([dollars.id, pips.id]).toEqual(["pr-order-types-02", "pr-order-types-03"]);
    const longDecimals = `80.${"1".repeat(101)}`;
    const nines = "9".repeat(309);
    const tooLong = lang === "ru"
      ? "Число слишком длинное: в ответе не больше 15 цифр до запятой и 20 после."
      : "That number is too long: an answer has at most 15 digits before the point and 20 after it.";
    await page.goto(practiceUrl(set));
    await answerRight(page, first, lang);
    for (const input of [longDecimals, nines]) {
      await page.getByTestId("academy-next").click();
      await page.getByTestId("academy-number").fill(input);
      await page.getByTestId("academy-check").click();
      await expect(page.getByTestId("academy-feedback")).toHaveAttribute("data-correct", "false");
      await expect(page.getByTestId("academy-out-of-range")).toHaveText(tooLong);
      await expect(page.getByTestId("academy-number")).toHaveValue(input);
      expect(await overflow(page)).toBeLessThanOrEqual(0);
    }
    for (const task of rest) { await page.getByTestId("academy-next").click(); await answerRight(page, task, lang); }
    await page.getByTestId("academy-next").click();
    // the results screen renders, counts both as wrong and shows each answer exactly as typed
    await expect(page.getByTestId("academy-practice-results")).toBeVisible();
    await expect(page.getByTestId("academy-score")).toContainText(`${set.tasks.length - 2}`);
    const review = page.getByTestId("academy-review-item");
    for (const [i, input] of [[1, longDecimals], [2, nines]] as const) {
      await expect(review.nth(i)).toHaveAttribute("data-correct", "false");
      await review.nth(i).locator("summary").click();
      await expect(review.nth(i).getByTestId("academy-given-answer")).toHaveText(input);
    }
    await expect(review.nth(1)).toContainText(lang === "ru" ? "Правильный ответ: 80 $" : "Right answer: 80 $");
    await expect(review.nth(2)).toContainText(lang === "ru" ? "Правильный ответ: 20 пунктов" : "Right answer: 20 pips");
    expect(await overflow(page)).toBeLessThanOrEqual(0);
    if (shots && lang === "en") await page.screenshot({ path: `${shots}/practice-extreme-input-en-360.png`, fullPage: true });
    // the round of mistakes starts with the two refused exercises
    await page.getByTestId("academy-retry-mistakes").click();
    await expect(page.getByTestId("academy-task")).toHaveAttribute("data-task-id", dollars.id);
    await expect(page.getByTestId("academy-number")).toHaveValue("");
    expect(errors).toEqual([]);
  });
}

test("the topic page leads to its practice; a topic without a material has no practice page", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await visitor(page, "ru");
  await page.goto("/academy/discipline/trade-journal");
  const link = page.getByTestId("academy-practice-link");
  await expect(link).toHaveText(/Практика по теме\s*· 6 заданий/);
  await link.click();
  await expect(page).toHaveURL(/\/academy\/discipline\/trade-journal\/practice$/);
  await expect(page.getByTestId("academy-practice-page")).toHaveAttribute("data-topic-id", "topic_journal");
  await page.goto("/academy/risk/position-size");
  await expect(page.getByTestId("academy-practice-link")).toHaveCount(0);
  await page.goto("/academy/risk/position-size/practice");
  await expect(page.getByTestId("academy-not-found")).toContainText("Такой темы нет");
});

test("EN 360: the attempt reads on a phone — one language, no sideways scroll, choices big enough to tap", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await visitor(page, "en");
  const set = PRACTICE_SETS.find((s) => s.topic === "topic_order_types")!;
  await page.goto(practiceUrl(set));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Practice: Order types, execution, spread and slippage");
  await expect(page.getByTestId("academy-progress")).toHaveText("Exercise 1 of 6");
  for (const box of await page.getByTestId("academy-choice").all()) expect((await box.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.getByTestId("academy-choice").first().click();
  await page.getByTestId("academy-check").click();
  await expect(page.getByTestId("academy-feedback")).toContainText("Not correct");
  expect(await page.locator("main").innerText()).not.toMatch(/[А-Яа-яЁё]/);
  expect(await overflow(page)).toBeLessThanOrEqual(0);
  if (shots) await page.screenshot({ path: `${shots}/practice-feedback-en-360.png`, fullPage: true });
});

// every exercise of every set, answered right through the interface, in both languages and at both widths
for (const [lang, width] of [["ru", 1440], ["en", 360]] as const) {
  test(`${lang.toUpperCase()} ${width}: all twelve sets accept every right answer and end with a full score`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
    await visitor(page, lang);
    for (const set of PRACTICE_SETS) {
      await page.goto(practiceUrl(set));
      for (const task of set.tasks) {
        await answerRight(page, task, lang);
        expect(await overflow(page), task.id).toBeLessThanOrEqual(0);
        await page.getByTestId("academy-next").click();
      }
      const n = set.tasks.length;
      await expect(page.getByTestId("academy-score"), set.topic).toHaveText(lang === "ru" ? `${n} из ${n} верно` : `${n} of ${n} correct`);
      const text = await page.locator("main").innerText();
      if (lang === "en") expect(text, set.topic).not.toMatch(/[А-Яа-яЁё]/);
      else expect(text, set.topic).not.toMatch(/\b(the|and|with|you)\b/);
      if (shots && set.topic === "topic_psychology") await page.screenshot({ path: `${shots}/practice-all-correct-${lang}-${width}.png`, fullPage: true });
    }
  });
}

for (const [lang, width] of [["en", 1440], ["ru", 360]] as const) {
  test(`${lang.toUpperCase()} ${width}: every practice page opens with its first exercise and fits the screen`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: width === 360 ? 780 : 900 });
    await visitor(page, lang);
    for (const set of PRACTICE_SETS) {
      await page.goto(practiceUrl(set));
      await expect(page.getByTestId("academy-task"), set.topic).toHaveAttribute("data-task-id", set.tasks[0].id);
      expect(await overflow(page), set.topic).toBeLessThanOrEqual(0);
      if (shots && width === 360 && set.topic === "topic_market_structure") await page.screenshot({ path: `${shots}/practice-task-ru-360.png` });
    }
  });
}
