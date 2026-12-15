import { test, expect, type Page } from "@playwright/test";
import { baseGame, readGame, seedGame, utcDay } from "./helpers/quests";

// DATA INTEGRITY FIX-02: a stored personal quest whose 30-day period leaves the calendar (start 9999-12-03) is kept exactly
// as saved through opening pages, the automatic save, reloads and other changes. It is not shown, not counted, earns
// nothing and breaks no page.

test.use({ timezoneId: "UTC", reducedMotion: "reduce" });
const today = utcDay();
const held = {
  id: "pq_held_1", questId: "pqq_held_1", category: "habits", verification: "self", title: "Старый квест", goal: "g", dailyAction: "a",
  startState: "s", expectedResult: "e", startDay: "9999-12-03", createdAt: "2026-01-01T08:00:00.000Z", status: "active",
  marks: [{ day: "9999-12-03", savedOn: "9999-12-03", at: "2026-01-01T19:00:00.000Z", source: "self" }],
  notes: [{ day: "9999-12-03", savedOn: "9999-12-03", at: "2026-01-01T19:00:00.000Z", text: "keep me" }],
  futureField: { nested: [1, 2, 3] },
};
const valid = {
  id: "pq_ok_1", questId: "pqq_ok_1", category: "learning", verification: "self", title: "Урок в день", goal: "g", dailyAction: "a",
  startState: "s", expectedResult: "e", startDay: today, createdAt: `${today}T08:00:00.000Z`, status: "active", marks: [],
};
const heldOf = async (page: Page) => ((await readGame(page)) as unknown as { personalRuns?: Array<{ id: string }> }).personalRuns?.find((r) => r.id === held.id);
const economy = (g: Record<string, unknown>) => ({ xp: g.xp, level: g.level, coins: g.coins, ledger: g.personalLedger ?? [], ach: g.personalAchievements ?? {} });

test("a held personal quest survives loading, auto-save, reloads and another change; pages open without errors", async ({ context, page }) => {
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message));
  await seedGame(context, baseGame({ lastQuestDate: today, personalRuns: [valid, held] }), { ayra_demo_v1_backup_q1: JSON.stringify(baseGame({ personalRuns: [valid] })) });
  await page.setViewportSize({ width: 1440, height: 900 });

  await page.goto("/quests?tab=path");
  await expect(page.getByTestId("pq-main")).toBeVisible();
  await expect(page.getByTestId("pq-card")).toHaveCount(1);
  await expect(page.locator(`[data-testid="pq-card"][data-run="${held.id}"]`)).toHaveCount(0);
  await expect(page.getByTestId("pq-slots")).toHaveAttribute("data-active", "1");
  expect(await heldOf(page)).toEqual(held);
  const before = economy(await readGame(page) as unknown as Record<string, unknown>);

  for (const path of ["/", "/profile", "/quests"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    expect(await heldOf(page)).toEqual(held);
  }

  // an ordinary change elsewhere: today's mark of the valid quest, then a reload
  await page.goto("/quests?tab=path");
  const card = page.locator(`[data-testid="pq-card"][data-run="${valid.id}"]`);
  await card.getByTestId("pq-mark").click();
  await expect(card.getByTestId("pq-today-done")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("pq-card")).toHaveCount(1);
  const after = await readGame(page) as unknown as Record<string, unknown> & { personalRuns: Array<{ id: string; marks: unknown[] }> };
  expect(after.personalRuns.map((r) => r.id)).toEqual([valid.id, held.id]);
  expect(after.personalRuns[0].marks).toHaveLength(1);
  expect(await heldOf(page)).toEqual(held);
  expect(economy(after)).toEqual(before);
  expect(await page.evaluate(() => localStorage.getItem("ayra_demo_v1_backup_q1"))).toBe(JSON.stringify(baseGame({ personalRuns: [valid] })));
  expect(errors).toEqual([]);
});

// QUEST ORDER INTEGRITY (Codex): with a held run saved, the newest attempt of a quest stays the one the history restarts.
test("with a held run saved: restart, abandon the second attempt, reload — the next restart continues the second attempt", async ({ context, page }) => {
  const errors: string[] = []; page.on("pageerror", (e) => errors.push(e.message));
  await seedGame(context, baseGame({ lastQuestDate: today, personalRuns: [held, valid] }));
  await page.setViewportSize({ width: 1440, height: 900 });
  type Saved = { id: string; status: string; restartOf?: string };
  const runs = async () => ((await readGame(page)) as unknown as { personalRuns: Saved[] }).personalRuns;
  const abandonActive = async () => {
    await page.getByTestId("pq-card").getByTestId("pq-card-open").click();
    await page.getByTestId("pq-details").getByTestId("pq-abandon").click();
    await page.getByTestId("pq-abandon-confirm-yes").click();
    await expect(page.getByTestId("pq-card")).toHaveCount(0);
  };
  await page.goto("/quests?tab=path");
  await abandonActive();                                                   // the first attempt
  await page.getByTestId("pq-history-item").getByTestId("pq-restart").click(); // a second attempt
  await expect(page.getByTestId("pq-card")).toHaveCount(1);
  const second = (await runs()).find((r) => r.restartOf === valid.id)!;
  await abandonActive();                                                   // abandon the second attempt
  await page.reload();
  await expect(page.getByTestId("pq-history-item")).toHaveCount(2);
  // only the newest attempt offers a restart, and it is the second one
  await expect(page.getByTestId("pq-restart")).toHaveCount(1);
  await expect(page.locator(`[data-testid="pq-history-item"][data-run="${second.id}"]`).getByTestId("pq-restart")).toHaveCount(1);
  await page.getByTestId("pq-restart").click();
  await expect(page.getByTestId("pq-card")).toHaveCount(1);
  await page.reload();
  const saved = await runs();
  const third = saved.find((r) => r.status === "active")!;
  expect(third.restartOf).toBe(second.id);
  expect(saved.filter((r) => r.id !== held.id).map((r) => r.id)).toEqual([third.id, second.id, valid.id]);
  expect(saved.find((r) => r.id === held.id)).toEqual(held);
  expect(errors).toEqual([]);
});
