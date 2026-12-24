// @vitest-environment jsdom
import "fake-indexeddb/auto";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { WeekPage } from "@/components/companion/WeekPage";
import { EMPTY_DESK } from "@/lib/companion/desk";
import { insightEn, insightRu } from "@/lib/companion/insight-messages";
import { findPatterns, MIN_GROUP, PATTERN_KINDS, weekSum, weekTime } from "@/lib/companion/insights";
import { companionRu } from "@/lib/companion/messages";
import { DEFAULT_COMPANION, EMPTY_STATE, normalizeState } from "@/lib/companion/model";
import { candidates, pickNudge, type NudgeFacts } from "@/lib/companion/nudges";
import { useCompanionFacts, type CompanionFacts } from "@/lib/companion/use-facts";
import { windowRu } from "@/lib/companion/window-messages";
import { weekdayOfKey } from "@/lib/day-key";
import { CHECKLIST_TEXT, newDayPlan } from "@/lib/journal/checklist";
import { JournalProvider } from "@/lib/journal/context";
import { LocalStorageJournalRepository } from "@/lib/journal/repository";
import { calculateCalendarMonth } from "@/lib/journal/stats";
import { setDayStatus, setFollowed, setLesson } from "@/lib/journal/trading-day";
import { MISTAKES_CATALOG, type Account, type Trade, type TradingPlan } from "@/lib/journal/types";
import { useDayPlan } from "@/lib/journal/use-day-plan";
import { AppStorage } from "@/lib/storage";
import { fakeLocks } from "@/lib/storage/fake-locks.test-helper";
import { ru } from "@/lib/i18n/dictionaries/ru";

const DAY = "2026-12-23", NOW = Date.UTC(2026, 11, 23, 12), A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const h = vi.hoisted(() => ({ toast: vi.fn(), generation: 0 }));
vi.mock("@/lib/context", async () => {
  const { ru } = await import("@/lib/i18n/dictionaries/ru");
  const app = { lang: "ru", dict: ru, focusMode: false, showToast: h.toast };
  return { useApp: () => app, useOptionalApp: () => app };
});
vi.mock("@/lib/game-context", () => {
  const game = { gameState: { name: "Trader", level: 1, xp: 0, isRestDay: false, profile: { timezone: "UTC" }, completedQuestsToday: {} }, gameDay: "2026-12-23", checkAndClosePlanQuests: vi.fn(), recordPlanAchievements: vi.fn() };
  return { useGame: () => game, useOptionalGame: () => null };
});
vi.mock("@/lib/quests-view", () => ({ todaysQuests: () => ({ core: [] }) }));
vi.mock("@/lib/auth/auth-context", () => ({ useOptionalAuth: () => ({ authGeneration: h.generation }) }));
vi.mock("@/lib/saved-profile-zone", () => ({ savedProfileTimezone: () => "UTC" }));
vi.mock("@/lib/companion/use-news", () => ({ useCompanionNews: () => ({ events: [], status: "ready" }) }));
vi.mock("@/lib/market/live-clock", () => ({ useClock: () => NOW }));

const account = { id: "a1", name: "Main", type: "personal", currency: "USD", startBalance: 10_000, platform: "manual", createdAt: "2026-01-01T00:00:00Z" } as Account;
let id = 0;
/** One closed trade; `ago` in days before today. */
const trade = (ago: number, hour: number, r: number | undefined, p: Partial<Trade> = {}): Trade => {
  const at = new Date(Date.UTC(2026, 11, 23 - ago, hour)).toISOString();
  return { id: `t${++id}`, accountId: "a1", instrument: "XAUUSD", direction: "long", status: "closed", openedAt: at, closedAt: at, result: r === undefined ? "breakeven" : r > 0 ? "win" : r < 0 ? "loss" : "breakeven", rMultiple: r, emotions: [], mistakes: [], verification: "unverified", source: "manual", createdAt: at, updatedAt: at, schemaVersion: 1, ...p } as Trade;
};
/** `n` trades around `avg`, one a day. */
const series = (n: number, avg: number, p: Partial<Trade> = {}, from = 1) => Array.from({ length: n }, (_, i) => trade(from + i, 9, avg + (i % 2 ? 0.2 : -0.2), p));
const kinds = (rows: Trade[], plans: TradingPlan[] = []) => findPatterns(rows, plans, "UTC", NOW).found.map((x) => `${x.kind}:${x.key}`);

beforeEach(() => {
  localStorage.clear(); AppStorage.setUserId(null); h.generation = 0; h.toast.mockReset();
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  Object.defineProperty(navigator, "locks", { configurable: true, value: { request: fakeLocks().request } });
});
afterEach(() => { cleanup(); AppStorage.setUserId(null); vi.useRealTimers(); });

describe("what repeats", () => {
  it("compares a group with the rest and tells the numbers as they are", () => {
    const rows = [...series(20, 1, { session: "london" }), ...series(20, -0.5, { session: "asia" })], out = findPatterns(rows, [], "UTC", NOW);
    expect(out).toMatchObject({ n: 40, unknown: 0 });
    const london = out.found.find((p) => p.key === "london")!;
    expect(london).toMatchObject({ kind: "session", n: 20, restN: 20, steady: true });
    expect([london.avg, london.restAvg, london.gap, london.total].map((v) => Math.round(v * 100) / 100)).toEqual([1, -0.5, 1.5, 20]);
    expect(out.found.find((p) => p.key === "asia")!.gap).toBeCloseTo(-1.5);
  });

  it("says nothing with few trades, a small difference or a difference inside the usual spread", () => {
    expect(kinds([...series(MIN_GROUP - 1, 2, { session: "london" }), ...series(20, -1, { session: "asia" })])).toEqual([]);
    expect(kinds([...series(20, 0.2, { session: "london" }), ...series(20, 0, { session: "asia" })])).toEqual([]);
    const wild = (session: "london" | "asia", shift: number) => Array.from({ length: 10 }, (_, i) => trade(i + 1, 9, (i % 2 ? 3 : -3) + shift, { session }));
    expect(kinds([...wild("london", 0.5), ...wild("asia", 0)])).toEqual([]);
    expect(findPatterns([], [], "UTC", NOW)).toEqual({ found: [], n: 0, unknown: 0 });
  });

  it("is early with fewer than twenty on a side", () => {
    expect(findPatterns([...series(10, 1, { session: "london" }), ...series(30, -1, { session: "asia" })], [], "UTC", NOW).found[0].steady).toBe(false);
  });

  it("leaves out what is unknown: no R, no session, open, deleted, old or future trades", () => {
    const base = [...series(10, 1, { session: "london" }), ...series(10, -1, { session: "asia" })];
    const noise = [trade(1, 9, undefined, { session: "london" }), trade(1, 9, 50, { status: "open", closedAt: undefined }), trade(1, 9, 50, { deletedAt: DAY }), trade(100, 9, 50, { session: "asia" }), trade(-2, 9, 50, { session: "asia" })];
    const out = findPatterns([...base, ...noise], [], "UTC", NOW);
    expect(out).toMatchObject({ n: 20, unknown: 1 });
    expect(out.found.find((p) => p.key === "asia")!.avg).toBeCloseTo(-1);
    // a trade without a session is on neither side
    expect(findPatterns([...base, ...series(10, 9)], [], "UTC", NOW).found.find((p) => p.key === "london")!.restN).toBe(10);
  });

  it("sees trades after two losses in a row of the same day, and only by what was closed before the entry", () => {
    const days = Array.from({ length: 10 }, (_, i) => [trade(i + 1, 8, -1), trade(i + 1, 9, -1), trade(i + 1, 10, -2 - (i % 2) * 0.1), trade(i + 20, 8, 1), trade(i + 20, 9, 1 + (i % 2) * 0.1)]).flat();
    const p = findPatterns(days, [], "UTC", NOW).found.find((x) => x.kind === "afterLosses")!;
    expect(p).toMatchObject({ n: 10, restN: 40 });
    // the second loss is closed only after the third entry: no series yet
    const open = Array.from({ length: 10 }, (_, i) => [trade(i + 1, 8, -1), { ...trade(i + 1, 9, -1), closedAt: new Date(Date.UTC(2026, 11, 22 - i, 20)).toISOString() }, trade(i + 1, 10, -2 - (i % 2) * 0.1)]).flat();
    expect(findPatterns(open, [], "UTC", NOW).found.some((x) => x.kind === "afterLosses")).toBe(false);
  });

  it("sees the late trades of a day, mistakes, states and days with the plan followed", () => {
    const rows = Array.from({ length: 10 }, (_, i) => [8, 9, 10].map((hour) => trade(i + 1, hour, 1 + (i % 2) * 0.1)).concat(trade(i + 1, 11, -1 - (i % 2) * 0.1, { mistakes: ["fomo"], emotions: ["greedy"] }))).flat().map((t, i) => (t.emotions.length ? t : { ...t, emotions: i % 4 === 0 ? ["calm"] : [] }));
    expect(kinds(rows)).toEqual(expect.arrayContaining(["late:", "mistake:fomo", "emotion:greedy", "emotion:calm"]));
    const days = [...series(10, 1, {}, 1), ...series(10, -1, {}, 11)];
    const plans = days.map((t, i) => ({ ...setFollowed(newDayPlan(t.openedAt.slice(0, 10)), i < 10 ? "yes" : "no", new Date(NOW)) }));
    const p = findPatterns(days, plans, "UTC", NOW).found.find((x) => x.kind === "plan")!;
    expect(p).toMatchObject({ n: 10, restN: 10 });
    expect(p.gap).toBeCloseTo(2);
    expect(kinds(days, plans.map((x) => ({ ...x, review: { ...x.review!, followedPlanConfirmedAt: undefined } })))).not.toContain("plan:"); // not answered: unknown
  });
});

describe("the week", () => {
  const friday = "2026-12-18";
  const rows = [
    trade(2, 9, 2, { mistakes: ["fomo"] }), trade(1, 9, -1, { mistakes: ["fomo", "no_stop"], openedAt: "2026-12-20T20:00:00.000Z" }), trade(0, 9, -0.5), trade(0, 10, undefined),
    trade(5, 9, 3), trade(6, 9, -1), trade(0, 11, 9, { status: "open", closedAt: undefined }), trade(12, 9, 7),
  ];
  const day = (date: string, p: Partial<TradingPlan> = {}) => ({ ...newDayPlan(date), ...p });
  const plans = [
    setDayStatus(setLesson(setFollowed(day("2026-12-21"), "yes", new Date(NOW)), "Ждать закрытия свечи"), "closed", new Date(NOW)),
    setFollowed(day("2026-12-22"), "partly", new Date(NOW)), day(DAY), setLesson(day(friday), "другая неделя"),
  ];
  it("sums the Journal's records from Monday to Sunday", () => {
    const w = weekSum(rows, plans, [{ weekStartDate: "2026-12-21", goals: ["Три спокойных дня", " "], tasks: [{ id: "1", text: "x", done: true }, { id: "2", text: "y", done: false }], summary: " Хорошо ", createdAt: "", updatedAt: "" }], "UTC", DAY);
    expect(w).toMatchObject({
      monday: "2026-12-21", sunday: "2026-12-27", closed: 4, unknown: 1, netR: 0.5, wins: 1, entries: 4, before: 2, best: { date: "2026-12-21", r: 2 }, worst: { date: "2026-12-22", r: -1 },
      planned: 3, closedDays: 1, followed: { yes: 1, partly: 1, no: 0 }, lessons: [{ date: "2026-12-21", text: "Ждать закрытия свечи" }], goals: ["Три спокойных дня"], tasks: { done: 1, all: 2 }, summary: "Хорошо",
    });
    expect(w.mistakes).toEqual([{ id: "fomo", n: 2, r: 1 }, { id: "no_stop", n: 1, r: -1 }]);
    expect(weekSum([], [], [], "UTC", DAY)).toMatchObject({ closed: 0, before: null, best: null, worst: null, tasks: null });
  });
  it("is the same sum as the days of the Journal calendar, in every zone", () => {
    for (const zone of ["UTC", "Asia/Tbilisi", "America/New_York"]) {
      const w = weekSum(rows, [], [], zone, DAY), cells = calculateCalendarMonth(2026, 11, rows, [account], { timeZone: zone }).days.filter((d) => d.dateStr >= w.monday && d.dateStr <= w.sunday);
      expect(w.netR, zone).toBeCloseTo(cells.reduce((s, d) => s + d.totalR, 0));
      expect(w.closed, zone).toBe(cells.reduce((s, d) => s + d.tradesCount, 0));
    }
  });
  it("is offered on Friday evening and at the weekend, and not again once it was opened", () => {
    // real dates: Thursday, Friday before and after 20:00, Saturday before and after 10:00, Sunday, Monday
    expect(([["2026-12-24", 1300], ["2026-12-25", 1199], ["2026-12-25", 1200], ["2026-12-26", 599], ["2026-12-26", 600], ["2026-12-27", 900], ["2026-12-28", 900]] as const).map(([d, m]) => weekTime(weekdayOfKey(d), m))).toEqual([false, false, true, false, true, true, false]);
    const facts = (closed: number): NudgeFacts => ({ now: NOW, day: DAY, minute: 720, weekday: weekdayOfKey("2026-12-26"), trading: false, rest: false, hasPlan: true, unreviewed: 0, questsOpen: 0, limitPct: null, session: null, news: null, week: { monday: "2026-12-21", closed } });
    const met = { ...EMPTY_STATE, met: true };
    expect(candidates(DEFAULT_COMPANION, met, facts(0))).toEqual([]);
    expect(pickNudge(DEFAULT_COMPANION, met, facts(3))).toMatchObject({ id: "week", key: "week:2026-12-21", params: { n: 3 }, actions: ["week", "later"] });
    const seen = normalizeState(JSON.parse(JSON.stringify({ ...met, version: 1, later: { "week:2026-12-21": NOW + 7 * 86_400_000 } })));
    expect(pickNudge(DEFAULT_COMPANION, seen, facts(3))).toBeNull();
  });
});

describe("the page", () => {
  const seen: { facts: CompanionFacts | null } = { facts: null };
  function Page() {
    const owner = AppStorage.getActiveSpaceId(), facts = useCompanionFacts(true, EMPTY_DESK, owner), day = useDayPlan(owner, NOW);
    seen.facts = facts;
    return facts ? <WeekPage key={owner} t={companionRu} w={windowRu} store={{} as never} facts={facts} go={vi.fn()} leave={vi.fn()} show={vi.fn()} day={day} /> : null;
  }
  const app = (repo: LocalStorageJournalRepository) => <JournalProvider repository={repo}><Page /></JournalProvider>;
  const page = () => within(screen.getByTestId("companion-week"));

  it("shows the week, goes back in time and puts a harder pattern into today's checklist, once", async () => {
    const repo = new LocalStorageJournalRepository();
    repo.saveAccount(account);
    for (const t of [...series(10, 1, { session: "london" }), ...series(10, -1, { session: "asia", mistakes: ["fomo"] })]) repo.saveTrade(t);
    render(app(repo));
    await waitFor(() => expect(page().getByTestId("companion-week-r").textContent).toMatch(/R$/));
    expect(seen.facts!.week).toEqual({ monday: "2026-12-21", closed: 4 });
    fireEvent.click(page().getByRole("button", { name: insightRu.prev }));
    expect(screen.getByTestId("companion-week").getAttribute("data-week")).toBe("2026-12-14");
    fireEvent.click(page().getByRole("button", { name: insightRu.tabs.patterns }));
    const row = screen.getByTestId("companion-week").querySelector<HTMLElement>('[data-pattern="mistake"]')!, text = `Без ошибки: ${ru.journal.mistakes.fomo}`;
    expect(row.textContent).toContain(insightRu.early);
    fireEvent.click(within(row).getByRole("button", { name: insightRu.add }));
    await waitFor(() => expect(repo.getTradingPlan(DAY)?.checklist.at(-1)).toMatchObject({ text, done: false }));
    await waitFor(() => expect(within(row).getByText(insightRu.has)).toBeTruthy());
    // and from there it can become a rule for every day
    fireEvent.click(within(row).getByRole("button", { name: insightRu.daily }));
    await waitFor(() => expect(within(row).getByText(insightRu.hasDaily)).toBeTruthy());
    expect(repo.getTradingPlan(DAY)!.checklist.at(-1)).toMatchObject({ text, daily: true });
    expect(within(row).queryByRole("button")).toBeNull();
    expect(h.toast).toHaveBeenCalledWith(insightRu.added);
    // what goes better is only told
    expect(screen.getByTestId("companion-week").querySelector('[data-key="london"] button')).toBeNull();
    expect(page().getByText(insightRu.note)).toBeTruthy();
  });

  it("names the weekday by the real date", async () => {
    const repo = new LocalStorageJournalRepository();
    repo.saveAccount(account);
    // 2026-12-22 is a Tuesday, 2026-12-17 a Thursday
    for (let i = 0; i < 9; i++) { repo.saveTrade(trade(1 + 7 * i, 9, 1 + (i % 2) * 0.1)); repo.saveTrade(trade(6 + 7 * i, 9, -1 - (i % 2) * 0.1)); }
    render(app(repo));
    fireEvent.click(await screen.findByRole("button", { name: insightRu.tabs.patterns }));
    const text = (key: string) => screen.getByTestId("companion-week").querySelector(`[data-pattern="weekday"][data-key="${key}"]`)?.textContent;
    expect(text("1")).toContain("День недели: Вт");
    expect(text("3")).toContain("День недели: Чт");
  });

  it("says that there are few trades, and shows nothing of another account", async () => {
    AppStorage.setUserId(A); h.generation++;
    const repo = new LocalStorageJournalRepository();
    repo.saveAccount(account);
    for (const t of [...series(10, 1, { session: "london" }), ...series(10, -1, { session: "asia" })]) repo.saveTrade(t);
    const view = render(app(repo));
    fireEvent.click(await screen.findByRole("button", { name: insightRu.tabs.patterns }));
    expect(screen.getByTestId("companion-week").querySelectorAll("[data-pattern]").length).toBeGreaterThan(0);
    AppStorage.setUserId(B); h.generation++;
    view.rerender(app(repo));
    expect(document.querySelectorAll("[data-pattern]")).toHaveLength(0); // in the very first frame
    fireEvent.click(await screen.findByRole("button", { name: insightRu.tabs.patterns }));
    expect(page().getByTestId("companion-patterns-none").textContent).toBe(insightRu.few.replace("{min}", String(MIN_GROUP)));
  });
});

describe("texts of the week", () => {
  const flat = (o: object): string[] => Object.values(o).flatMap((v) => (typeof v === "string" ? [v] : flat(v as object)));
  it("are complete in both languages, without foreign letters, pressure or blame, and fit the checklist", () => {
    const a = flat(insightRu), b = flat(insightEn), marks = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    expect(b).toHaveLength(a.length);
    a.forEach((s, i) => expect(marks(b[i]), s).toEqual(marks(s)));
    for (const s of a) expect(s.replace(/\{\w+\}/g, "").replace(/\bR\b/g, ""), s).not.toMatch(/[A-Za-z—]|должен|обязан|гарант|сигнал|плохо|стыд|провал|покупай|продавай/i);
    for (const s of b) expect(s).not.toMatch(/[А-Яа-я—]|must|guarantee|signal|shame|failure/i);
    for (const m of [insightRu, insightEn]) for (const k of PATTERN_KINDS) expect(m.names[k]).toBeTruthy();
    for (const x of MISTAKES_CATALOG) expect(insightRu.rules.mistake.replace("{x}", ru.journal.mistakes[x]).length).toBeLessThanOrEqual(CHECKLIST_TEXT);
  });
});
