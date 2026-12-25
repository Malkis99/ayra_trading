// @vitest-environment jsdom
import "fake-indexeddb/auto";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from "@testing-library/react";
import { AlarmBell } from "@/components/companion/AlarmBell";
import { DayPage } from "@/components/companion/DayPage";
import { ReserveTool } from "@/components/companion/ExtraTools";
import { TradingPlanTab } from "@/components/journal/TradingPlanTab";
import { checkGate, type GateInput } from "@/lib/companion/gate";
import { EMPTY_DESK, type CompanionDesk } from "@/lib/companion/desk";
import { companionEn, companionRu } from "@/lib/companion/messages";
import { DEFAULT_COMPANION, EMPTY_STATE } from "@/lib/companion/model";
import { candidates, type NudgeFacts } from "@/lib/companion/nudges";
import { useCompanionFacts, type CompanionFacts } from "@/lib/companion/use-facts";
import { windowRu } from "@/lib/companion/window-messages";
import { addItem, DAILY_RULES, itemRef, newDayPlan, plansAhead, removeItem, renameItem, repeatItem, STANDARD_CHECKLIST_KEYS, tickItem } from "@/lib/journal/checklist";
import { JournalProvider } from "@/lib/journal/context";
import { dayEn, dayRu } from "@/lib/journal/day-messages";
import { editDayPlan, saveWithRules } from "@/lib/journal/day-plan-write";
import { withPlanLock } from "@/lib/journal/plan-persistence";
import { planShapeBroken, planValidation } from "@/lib/journal/plan-validation";
import { planDayFacts } from "@/lib/journal/plan-workspace";
import { calculatePropMetrics } from "@/lib/journal/prop";
import { LocalStorageJournalRepository } from "@/lib/journal/repository";
import { filterTradesByPeriod, summarizeToday } from "@/lib/journal/overview";
import { calculateCalendarMonth } from "@/lib/journal/stats";
import { dayLoss, dayStatus, lastLesson, lossStreak, readiness, setDayStatus, setFocus, setFollowed, setLesson, SETUPS, toggleSetup, tradeGaps } from "@/lib/journal/trading-day";
import type { Account, Trade, TradingPlan } from "@/lib/journal/types";
import { useDayPlan, type DayPlanStore } from "@/lib/journal/use-day-plan";
import { AppStorage } from "@/lib/storage";
import { COMPANION_DESK_KEY, COMPANION_KEY, COMPANION_STATE_KEY, companionStorage } from "@/lib/storage/companion";
import { fakeLocks, type FakeLocks } from "@/lib/storage/fake-locks.test-helper";
import { classifyLocalKey } from "@/lib/sync/manifest/sources";
import { localKeyContract } from "@/lib/sync/storage-registry";

const DAY = "2026-12-23", NOW = Date.UTC(2026, 11, 23, 12), A = "11111111-1111-4111-8111-111111111111", B = "22222222-2222-4222-8222-222222222222";
const h = vi.hoisted(() => ({ toast: vi.fn(), generation: 0, quests: vi.fn(), achievements: vi.fn(), zone: "UTC" }));
vi.mock("@/lib/context", async () => {
  const { ru } = await import("@/lib/i18n/dictionaries/ru");
  const app = { lang: "ru", dict: ru, focusMode: false, showToast: h.toast, setAddTradeModalOpen: vi.fn() };
  return { useApp: () => app, useOptionalApp: () => app };
});
vi.mock("@/lib/game-context", () => {
  const game = { gameState: { name: "Trader", level: 1, xp: 0, isRestDay: false, profile: { timezone: "UTC" }, completedQuestsToday: {}, passedQuestsToday: {}, questReplacements: {} }, gameDay: "2026-12-23", checkAndClosePlanQuests: h.quests, recordPlanAchievements: h.achievements };
  return { useGame: () => game, useOptionalGame: () => null };
});
vi.mock("@/lib/quests-view", () => ({ todaysQuests: () => ({ core: [] }) }));
vi.mock("@/lib/auth/auth-context", () => ({ useOptionalAuth: () => ({ authGeneration: h.generation }) }));
vi.mock("@/lib/saved-profile-zone", () => ({ savedProfileTimezone: () => h.zone }));
vi.mock("@/lib/companion/use-news", () => ({ useCompanionNews: () => ({ events: [], status: "ready" }) }));
vi.mock("@/lib/market/live-clock", () => ({ useClock: () => NOW }));
vi.mock("@/components/journal/PlanProgress", () => ({ PlanProgress: () => null }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams() }));

const account = (p: Partial<Account> = {}): Account => ({ id: "a1", name: "Main", type: "personal", currency: "USD", startBalance: 10_000, platform: "manual", createdAt: "2026-01-01T00:00:00Z", ...p }) as Account;
const trade = (id: string, hour: number, p: Partial<Trade> = {}): Trade => {
  const at = `${DAY}T${String(hour).padStart(2, "0")}:00:00.000Z`;
  return { id, accountId: "a1", instrument: "XAUUSD", direction: "long", status: "closed", openedAt: at, closedAt: at, result: "win", emotions: [], mistakes: [], verification: "unverified", source: "manual", createdAt: at, updatedAt: at, schemaVersion: 1, ...p };
};
const loss = (id: string, hour: number, p: Partial<Trade> = {}) => trade(id, hour, { result: "loss", rMultiple: -1, pnlMoney: -100, ...p });
const plan = (p: Partial<TradingPlan> = {}): TradingPlan => ({ ...newDayPlan(DAY, new Date(NOW)), ...p });

let locks: FakeLocks;
beforeEach(() => {
  localStorage.clear();
  AppStorage.setUserId(null);
  h.generation = 0; h.zone = "UTC";
  for (const f of [h.toast, h.quests, h.achievements]) f.mockReset();
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  locks = fakeLocks();
  Object.defineProperty(navigator, "locks", { configurable: true, value: { request: locks.request } });
});
afterEach(() => { cleanup(); AppStorage.setUserId(null); vi.restoreAllMocks(); vi.useRealTimers(); });

/** The companion's day page over the real journal, beside anything else of the app. */
const seen: { facts: CompanionFacts | null; day: DayPlanStore | null } = { facts: null, day: null };
function Page({ stage = null }: { stage?: "pre" | "intra" | "post" | null }) {
  const owner = AppStorage.getActiveSpaceId(), facts = useCompanionFacts(true, EMPTY_DESK, owner), day = useDayPlan(owner, NOW);
  seen.facts = facts; seen.day = day;
  if (!facts) return <p>nothing</p>;
  const props = { t: companionRu, w: windowRu, store: {} as never, facts, go: vi.fn(), leave: vi.fn(), show: vi.fn() };
  return <DayPage key={`${owner}|${day.date}`} {...props} day={day} asked={stage} />;
}
const app = (children: React.ReactNode, repository = new LocalStorageJournalRepository()) => <JournalProvider repository={repository}>{children}</JournalProvider>;
const stored = () => new LocalStorageJournalRepository().getTradingPlan(DAY);
const page = () => within(screen.getByTestId("companion-day"));

describe("one checklist for the plan and the companion", () => {
  it("changes one named item and refuses one that is gone", () => {
    const p = addItem(plan(), "  Лондон  ", "x")!;
    expect(p.checklist.at(-1)).toEqual({ id: "x", text: "Лондон", done: false });
    expect(tickItem(p, "id:x", true)!.checklist.map((i) => i.done)).toEqual([false, false, false, false, false, true]);
    expect(renameItem(p, "id:x", "Азия")!.checklist.at(-1)!.text).toBe("Азия");
    expect(removeItem(p, "id:x")!.checklist).toHaveLength(5);
    for (const none of [tickItem(p, "id:y", true), renameItem(p, "key:bias_defined", "мой"), renameItem(p, "id:x", " "), removeItem(p, "key:bias_defined"), addItem(p, "  ")]) expect(none).toBeNull();
    expect(itemRef({ text: "старый", done: false }, 2)).toBe("at:2:старый");
  });

  it("goes both ways between the plan editor and the companion, over one stored record", async () => {
    render(app(<><div data-testid="plan"><TradingPlanTab /></div><Page stage="pre" /></>));
    const editor = within(screen.getByTestId("plan"));
    const own = () => page().getByTestId("companion-checklist");
    // the companion adds, the plan shows
    fireEvent.change(await page().findByTestId("companion-checklist-add"), { target: { value: "Проверить DXY" } });
    fireEvent.click(within(own()).getByRole("button", { name: dayRu.list.addBtn }));
    await waitFor(() => expect((editor.getByLabelText("Проверить DXY") as HTMLInputElement).checked).toBe(false));
    // the plan ticks, the companion shows
    fireEvent.click(editor.getByLabelText("Проверить DXY"));
    await waitFor(() => expect((within(own()).getByLabelText("Проверить DXY") as HTMLInputElement).checked).toBe(true), { timeout: 4000 });
    // the plan renames, the companion shows and unticks
    fireEvent.click(editor.getByRole("button", { name: `${dayRu.list.edit}: Проверить DXY` }));
    fireEvent.change(editor.getByLabelText(dayRu.list.edit), { target: { value: "Индекс доллара" } });
    fireEvent.click(editor.getByRole("button", { name: dayRu.list.save }));
    fireEvent.click(await within(own()).findByLabelText("Индекс доллара", {}, { timeout: 4000 }));
    await waitFor(() => expect((editor.getByLabelText("Индекс доллара") as HTMLInputElement).checked).toBe(false));
    // the companion renames and deletes, the plan shows
    fireEvent.click(within(own()).getByRole("button", { name: `${dayRu.list.edit}: Индекс доллара` }));
    fireEvent.change(within(own()).getByLabelText(dayRu.list.edit), { target: { value: "DXY" } });
    fireEvent.click(within(own()).getByRole("button", { name: dayRu.list.save }));
    await waitFor(() => expect(editor.getByLabelText("DXY")).toBeTruthy());
    expect(stored()!.checklist.at(-1)).toMatchObject({ text: "DXY", done: false });
    fireEvent.click(within(own()).getByRole("button", { name: `${dayRu.list.remove}: DXY` }));
    await waitFor(() => expect(editor.queryByLabelText("DXY")).toBeNull());
    expect(stored()!.checklist.map((i) => i.key)).toEqual([...STANDARD_CHECKLIST_KEYS]);
    // the same quest and achievement checks as a save in the editor
    expect(h.quests).toHaveBeenCalled();
    expect(h.achievements).toHaveBeenCalled();
  }, 20_000);

  it("saves what was just typed in the open editor before its own change", async () => {
    render(app(<><div data-testid="plan"><TradingPlanTab /></div><Page stage="pre" /></>));
    const editor = within(screen.getByTestId("plan")), note = screen.getByTestId("plan").querySelector("textarea[maxlength='500']")!;
    fireEvent.change(note, { target: { value: "Жду Лондон" } });
    fireEvent.click(within(page().getByTestId("companion-checklist")).getAllByRole("checkbox")[0]); // within the editor's half a second
    await waitFor(() => expect(stored()).toMatchObject({ note: "Жду Лондон", checklist: [{ done: true }, {}, {}, {}, {}] }));
    expect(h.toast).not.toHaveBeenCalled();
  });
});

describe("the day plan", () => {
  it("is kept with its date: focus, setups, status, answer and conclusion, and is read back after a reload", async () => {
    const repo = new LocalStorageJournalRepository();
    repo.saveAccount(account());
    repo.saveTradingPlan({ ...newDayPlan("2026-12-22"), review: { rating: 0, followedPlan: "yes", emotions: [], lesson: "Меньше сделок" } });
    render(app(<Page />, repo));
    await page().findByText("Меньше сделок");
    fireEvent.change(page().getByTestId("companion-day-focus"), { target: { value: "Только Лондон" } });
    fireEvent.click(page().getByTestId("companion-day-focus-save"));
    await waitFor(() => expect(stored()?.day?.focus).toBe("Только Лондон"));
    fireEvent.click(page().getByRole("button", { name: dayRu.move.start }));
    await waitFor(() => expect(screen.getByTestId("companion-day").getAttribute("data-status")).toBe("active"));
    fireEvent.click(page().getByRole("button", { name: dayRu.move.pause }));
    await waitFor(() => expect(page().getByTestId("companion-day-words").textContent).toContain(dayRu.intra.paused));
    fireEvent.click(page().getByRole("button", { name: dayRu.move.close })); // first the review, then the closing
    expect(dayStatus(stored())).toBe("paused");
    fireEvent.click(page().getByRole("button", { name: dayRu.post.answers.partly }));
    await waitFor(() => expect(stored()?.review?.followedPlan).toBe("partly"));
    fireEvent.change(page().getByTestId("companion-day-lesson"), { target: { value: "Ждать подтверждения" } });
    fireEvent.click(page().getByTestId("companion-day-lesson-save"));
    await waitFor(() => expect(stored()?.review?.lesson).toBe("Ждать подтверждения"));
    fireEvent.click(page().getByTestId("companion-day-close"));
    await waitFor(() => expect(screen.getByTestId("companion-day").getAttribute("data-status")).toBe("closed"));
    expect(stored()).toMatchObject({ date: DAY, day: { status: "closed", focus: "Только Лондон" }, review: { completedAt: expect.any(String) } });
    cleanup();
    render(app(<Page />)); // a reload
    await waitFor(() => expect(screen.getByTestId("companion-day").getAttribute("data-status")).toBe("closed"));
    // history: yesterday, only to look at
    fireEvent.click(page().getByRole("button", { name: dayRu.prev }));
    expect(screen.getByTestId("companion-day").getAttribute("data-date")).toBe("2026-12-22");
    expect(page().getByTestId("companion-day-past").textContent).toContain("Меньше сделок");
    expect(page().queryByTestId("companion-day-focus")).toBeNull();
    expect(new LocalStorageJournalRepository().getTradingPlans().map((p) => p.date).sort()).toEqual(["2026-12-22", DAY]);
  }, 15_000);

  it("knows its status, also when the day was completed in the Journal, and comes back from closed", () => {
    expect(dayStatus(null)).toBeNull();
    expect(dayStatus(plan())).toBeNull();
    const working = setDayStatus(plan(), "active", new Date(NOW));
    expect(dayStatus(working)).toBe("active");
    expect(setDayStatus(working, "closed", new Date(NOW + 1)).review).toBeUndefined(); // nothing written: nothing is completed
    const done = { ...working, review: { ...setLesson(working, "x").review!, completedAt: new Date(NOW + 5).toISOString() } };
    expect(dayStatus(done)).toBe("closed");
    expect(dayStatus(setFocus(done, "y", new Date(NOW + 6)))).toBe("closed");
    const back = setDayStatus(done, "active", new Date(NOW + 9));
    expect([dayStatus(back), back.review!.completedAt]).toEqual(["active", done.review.completedAt]);
    expect(setFollowed(plan(), "no", new Date(NOW)).review).toMatchObject({ followedPlan: "no", followedPlanConfirmedAt: new Date(NOW).toISOString() });
  });

  it("is validated: a damaged day protects the record, an old record without it stays valid", () => {
    expect(planValidation(plan())).toEqual([]);
    expect(planValidation(toggleSetup(setFocus(plan(), "a"), "s1")!)).toEqual([]);
    for (const day of [{}, { status: "gone", changedAt: new Date(NOW).toISOString() }, { status: "prep" }, { status: "prep", changedAt: "yesterday" }, { status: "prep", changedAt: new Date(NOW).toISOString(), focus: 5 }, { status: "prep", changedAt: new Date(NOW).toISOString(), setups: [1] }, []])
      expect(planShapeBroken({ ...plan(), day } as unknown as TradingPlan), JSON.stringify(day)).toBe(true);
    let p = plan();
    for (let i = 0; i < SETUPS; i++) p = toggleSetup(p, `s${i}`)!;
    expect(toggleSetup(p, "more")).toBeNull();
    expect(toggleSetup(p, "s0")!.day!.setups).toHaveLength(SETUPS - 1);
  });

  it("counts the steps, the missing records and the last conclusion", () => {
    expect(readiness(null, 0)).toEqual({ news: false, limits: false, open: true, focus: false, checklist: false });
    const all = { ...plan(), checklist: plan().checklist.map((i) => ({ ...i, done: true })) };
    expect(readiness(setFocus(all, "x"), 2)).toEqual({ news: true, limits: true, open: false, focus: true, checklist: true });
    expect(tradeGaps(trade("t", 9))).toEqual(["reason", "stop", "risk", "result", "feeling"]);
    expect(tradeGaps(trade("t", 9, { entryReason: "sweep", stopLoss: 1, riskPercent: 1, rMultiple: 0, mistakes: ["fomo"] }))).toEqual([]);
    expect(tradeGaps(trade("t", 9, { status: "open", closedAt: undefined }))).toEqual(["reason", "stop", "risk"]);
    expect(lastLesson([{ ...plan(), date: DAY, review: setLesson(plan(), "сегодня").review }, { ...plan(), date: "2026-12-20", review: setLesson(plan(), "раньше").review }], DAY)).toEqual({ date: "2026-12-20", text: "раньше" });
  });
});

describe("the companion's numbers are the Journal's numbers", () => {
  const prop = account({ id: "p1", name: "Prop", type: "prop", startBalance: 100_000, propRules: { initialBalance: 100_000, startedAt: "2026-12-01", resetTimezone: "UTC", maxDailyLoss: { type: "percent", value: 5, basis: "initial" }, maxTotalLoss: { type: "percent", value: 10 } } } as unknown as Partial<Account>);
  it("open and closed trades, balance, limits, risk, stops and plan against fact", async () => {
    const repo = new LocalStorageJournalRepository();
    repo.saveAccount(account()); repo.saveAccount(prop);
    for (const x of [loss("l1", 8, { stopLoss: 2640, riskPercent: 1 }), loss("l2", 10), trade("w", 7, { rMultiple: 0.5, pnlMoney: 50 }), trade("o", 11, { status: "open", closedAt: undefined, stopLoss: 2650.5 }), loss("pl", 9, { accountId: "p1", pnlMoney: -2000 })]) repo.saveTrade(x);
    repo.saveTradingPlan(plan({ limits: { maxDailyLoss: { type: "r", value: 3 }, maxTrades: 6 } }));
    render(app(<Page stage="intra" />, repo));
    await waitFor(() => expect(seen.facts?.planLoss).not.toBeNull());
    const trades = repo.getTrades(), saved = repo.getTradingPlan(DAY)!, f = seen.facts!;
    expect(f.tradesToday).toBe(planDayFacts(saved, trades, "UTC").tradesCount);
    expect(f.tradesToday).toBe(summarizeToday(trades, saved, "UTC", new Date(NOW)).trades.length);
    expect(f.planLoss!.used).toBe(summarizeToday(trades, saved, "UTC", new Date(NOW)).usedR);
    expect(f.limitPct).toBe(calculatePropMetrics(repo.getAccounts().find((a) => a.id === "p1")!, trades, new Date(NOW))!.dailyLoss!.usedPct);
    expect(f.streak).toBe(3);
    expect(page().getByText("5 из 6")).toBeTruthy();
    expect(page().getByText("2.5 R из 3 R")).toBeTruthy();
    expect(page().getByText(dayRu.intra.streakSay.replace("{n}", "3"))).toBeTruthy();
    expect(page().getByText("стоп 2650.5")).toBeTruthy();
    fireEvent.click(page().getByRole("button", { name: dayRu.stages.pre }));
    expect(page().getByText(/9\D?850/)).toBeTruthy(); // 10 000 − 100 − 100 + 50
    expect(page().getByText(/98\D?000/)).toBeTruthy();
    fireEvent.click(page().getByRole("button", { name: dayRu.stages.post }));
    expect(page().getByTestId("companion-day-trades").querySelectorAll("li")).toHaveLength(5);
    expect(page().getByTestId("companion-day-fact").textContent).toContain("−2.5 R");
    // a change in the Journal is here at once: nothing is copied
    act(() => { repo.saveTrade(loss("l3", 11)); window.dispatchEvent(new Event("noop")); });
    cleanup();
    render(app(<Page stage="intra" />));
    await waitFor(() => expect(page().getByText("6 из 6")).toBeTruthy());
  });

  it("counts a limit in percent from the balance of the account and says when it is unknown", () => {
    const p = plan({ limits: { maxDailyLoss: { type: "percent", value: 2 } } });
    expect(dayLoss(p, [loss("a", 9)], [account()], "UTC", new Date(NOW))).toMatchObject({ used: 1, pct: 50 });
    expect(dayLoss(p, [loss("a", 9)], [account({ startBalance: undefined })], "UTC", new Date(NOW))).toMatchObject({ used: null, pct: null });
    expect(dayLoss(p, [trade("a", 9, { pnlMoney: 100 })], [account()], "UTC", new Date(NOW))!.used).toBe(0);
    expect(dayLoss(plan(), [], [account()], "UTC", new Date(NOW))).toBeNull();
    expect(lossStreak([loss("a", 8), trade("b", 9), loss("c", 10), loss("d", 11)], DAY, "UTC")).toBe(2);
  });

  it("compares a trade with the setups and the loss limit of the day", () => {
    const strategy = { id: "s1", name: "Sweep", rules: [], version: 1 } as never;
    const input = (p: Partial<GateInput> = {}): GateInput => ({ account: account(), strategy, instrument: "XAUUSD", direction: "long", entry: 10, stop: 9, riskPercent: 1, ticks: {}, calm: true, ...p });
    const ctx = (p: TradingPlan, trades: Trade[]) => ({ now: NOW, timezone: "UTC", trades, tradesToday: trades.length, bundle: null, plan: p, sessions: [], news: null, newsStatus: "ready" as const });
    const day = toggleSetup(plan({ limits: { maxDailyLoss: { type: "percent", value: 2 } } }), "s1")!;
    const row = (id: string, i: GateInput, trades: Trade[]) => checkGate(i, ctx(day, trades)).find((r) => r.id === id);
    expect(row("setup", input(), [])!.state).toBe("ok");
    expect(row("setup", input({ strategy: null }), [])!.state).toBe("no");
    expect(row("planLoss", input(), [loss("a", 9)])).toMatchObject({ state: "ok", params: { pct: 100 } });
    expect(row("planLoss", input({ riskPercent: 1.5 }), [loss("a", 9)])!.state).toBe("no");
    expect(checkGate(input(), ctx(plan(), [])).some((r) => r.id === "planLoss" || r.id === "setup")).toBe(false);
  });
});

describe("soft words about the day", () => {
  const facts = (p: Partial<NudgeFacts> = {}): NudgeFacts => ({ now: NOW, day: DAY, minute: 720, weekday: 2, trading: true, rest: false, hasPlan: true, unreviewed: 0, questsOpen: 0, limitPct: null, session: null, news: null, ...p });
  const ids = (p: Partial<NudgeFacts>) => candidates(DEFAULT_COMPANION, { ...EMPTY_STATE, met: true }, facts(p)).map((n) => n.id);
  it("offers a pause or the end of the day near the limit, after losses in a row and at the planned number of trades", () => {
    expect(ids({ planLossPct: 69, streak: 1, tradesToday: 2, maxTrades: 3 })).toEqual([]);
    expect(ids({ planLossPct: 70, streak: 2, tradesToday: 3, maxTrades: 3 })).toEqual(["limit", "streak", "cap"]);
    const [limit] = candidates(DEFAULT_COMPANION, { ...EMPTY_STATE, met: true }, facts({ limitPct: 40, planLossPct: 85.9 }));
    expect(limit).toMatchObject({ params: { pct: 85 }, actions: ["pause", "wrap", "later"] });
    expect(ids({ status: "active", minute: 1200 })).toEqual(["wrap"]);
  });
  it("is silent about them when the person has already stopped", () => {
    for (const status of ["paused", "closed"] as const) expect(ids({ status, limitPct: 95, streak: 4, tradesToday: 5, maxTrades: 3, session: { id: "london", at: NOW + 60_000 } })).toEqual([]);
  });
});

describe("another account and a storage that does not write", () => {
  const as = async (user: string | null) => { AppStorage.setUserId(user); h.generation++; };
  it("A, then a guest, then B: the day, checklist and numbers of A are gone at once and nothing of A is written to others", async () => {
    await as(A);
    const repo = new LocalStorageJournalRepository();
    repo.saveAccount(account());
    repo.saveTrade(loss("a", 9));
    repo.saveTradingPlan(setDayStatus(setFocus(addItem(plan(), "Секрет А", "x")!, "Фокус А"), "active", new Date(NOW)));
    const tree = () => app(<Page stage="pre" />, repo), view = render(tree());
    await page().findByDisplayValue("Фокус А");
    const late = seen.day!; // a control of A that answers later
    for (const next of [null, B]) {
      await as(next);
      view.rerender(tree());
      expect(document.body.textContent).not.toContain("Секрет А"); // in the very first frame
      await waitFor(() => expect(seen.facts).not.toBeNull());
      expect(screen.getByTestId("companion-day").getAttribute("data-status")).toBe("none");
      expect(document.body.textContent).not.toContain("Секрет А");
      expect((page().getByTestId("companion-day-focus") as HTMLTextAreaElement).value).toBe("");
      expect(seen.facts).toMatchObject({ tradesToday: 0, streak: 0, status: null });
      expect(await late.write((p) => setDayStatus(p, "closed"))).toBe("stale");
      expect(new LocalStorageJournalRepository().getTradingPlans()).toEqual([]);
    }
    await as(A);
    expect(dayStatus(new LocalStorageJournalRepository().getTradingPlan(DAY))).toBe("active");
  });

  it("a change of A that waited for the lock is not written to B", async () => {
    await as(A);
    const repo = new LocalStorageJournalRepository(), scope = AppStorage.getActiveSpaceId();
    let free!: () => void;
    await new Promise<void>((held) => { void withPlanLock(scope, () => new Promise<void>((r) => { free = r; held(); })).catch(() => undefined); });
    const save = vi.fn((p: TradingPlan) => repo.saveTradingPlan(p));
    const waiting = editDayPlan({ scope, date: DAY, timezone: "UTC", readTimezone: () => "UTC", create: true, edit: (p) => setFocus(p, "A"), read: (d) => repo.getTradingPlan(d), save });
    AppStorage.setUserId(B);
    free();
    expect(await waiting).toBe("stale");
    expect(save).not.toHaveBeenCalled();
    expect(localStorage.length === 0 || !JSON.stringify({ ...localStorage }).includes('"focus":"A"')).toBe(true);
  });

  it("refuses a change on another day or in another zone", async () => {
    const repo = new LocalStorageJournalRepository(), base = { scope: AppStorage.getActiveSpaceId(), date: DAY, timezone: "UTC", create: true, edit: (p: TradingPlan) => setFocus(p, "x"), read: (d: string) => repo.getTradingPlan(d), save: (p: TradingPlan) => repo.saveTradingPlan(p) };
    expect(await editDayPlan({ ...base, readTimezone: () => "Asia/Tbilisi" })).toBe("stale");
    expect(await editDayPlan({ ...base, readTimezone: () => "UTC", now: () => new Date(NOW + 86_400_000) })).toBe("stale");
    expect(await editDayPlan({ ...base, readTimezone: () => null })).toBe("stale");
    expect(repo.getTradingPlans()).toEqual([]);
  });

  it("a full storage: it is said, the typed text stays and the saved day is as it was", async () => {
    const repo = new LocalStorageJournalRepository();
    repo.saveTradingPlan(setFocus(plan(), "Было"));
    render(app(<Page stage="pre" />, repo));
    fireEvent.change(await page().findByTestId("companion-day-focus"), { target: { value: "Стало" } });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    fireEvent.click(page().getByTestId("companion-day-focus-save"));
    await waitFor(() => expect(h.toast).toHaveBeenCalledWith(dayRu.failed));
    expect((page().getByTestId("companion-day-focus") as HTMLTextAreaElement).value).toBe("Стало");
    expect(h.quests).not.toHaveBeenCalled();
    full.mockRestore();
    expect(stored()?.day?.focus).toBe("Было");
    fireEvent.click(page().getByTestId("companion-day-focus-save")); // again, with room
    await waitFor(() => expect(stored()?.day?.focus).toBe("Стало"));
  });

  it("the companion's own stores belong to the account in the sync registry, each in its space", () => {
    for (const key of [COMPANION_KEY, COMPANION_STATE_KEY, COMPANION_DESK_KEY]) {
      expect(localKeyContract(key)).toEqual({ domain: "preferences", handling: "domain-adapter", owner: "space" });
      expect(classifyLocalKey(`ayra:${A}:${key}`, { id: `account:${A}`, account: A })).toMatchObject({ kind: "own", name: key });
      expect(classifyLocalKey(`ayra:${A}:${key}`, { id: `account:${B}`, account: B })).toEqual({ kind: "other_space" });
    }
    AppStorage.setUserId(A);
    const owner = AppStorage.getActiveSpaceId();
    AppStorage.setUserId(B);
    expect(companionStorage.updateSettings(owner, { on: false })).toBe(false);
  });
});

describe("CW-001: five more minutes with a full storage", () => {
  it("rings once, not every second", () => {
    vi.useRealTimers();
    vi.useFakeTimers({ now: NOW });
    const desk: CompanionDesk = { ...EMPTY_DESK, snooze: { at: NOW - 1000, label: "Лондон" } };
    const store = { settings: DEFAULT_COMPANION, desk, updateDesk: () => false } as never;
    render(<AlarmBell store={store} onDone={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: windowRu.alarm.stop }));
    act(() => { vi.advanceTimersByTime(5000); });
    expect(screen.queryByTestId("companion-ringing")).toBeNull();
  });
});

describe("remarks of the audit of PR #316", () => {
  const overnight = (p: Partial<Trade> = {}) => loss("n", 9, { openedAt: "2026-12-22T20:00:00.000Z", pnlMoney: -300, rMultiple: -3, ...p });
  const at = new Date(NOW);
  it("CD-001: a too long day from outside is cut at the next change and never closes the plan", async () => {
    const big = { ...plan(), day: { status: "prep" as const, changedAt: at.toISOString(), focus: "я".repeat(10_000), setups: Array.from({ length: 50 }, (_, i) => `s${i}`) } };
    expect(planShapeBroken(big)).toBe(false);
    const save = vi.fn((p: TradingPlan) => p);
    expect(await editDayPlan({ scope: AppStorage.getActiveSpaceId(), date: DAY, timezone: "UTC", readTimezone: () => "UTC", edit: (p) => tickItem(p, "key:bias_defined", true), read: () => big, save })).toBe("saved");
    const [written] = save.mock.calls[0];
    expect([written.day!.focus!.length, written.day!.setups!.length, written.checklist[0].done]).toEqual([200, SETUPS, true]);
  });

  it("CD-002: a damaged plan is named as such, every reason has its own words", async () => {
    const { result } = renderHook(() => useDayPlan(AppStorage.getActiveSpaceId(), NOW), { wrapper: ({ children }) => app(children) });
    await waitFor(() => expect(result.current.can).toBe(true));
    const repo = new LocalStorageJournalRepository();
    repo.saveTradingPlan({ ...plan(), day: { status: "gone" } } as unknown as TradingPlan);
    cleanup();
    const second = renderHook(() => useDayPlan(AppStorage.getActiveSpaceId(), NOW), { wrapper: ({ children }) => app(children) });
    await waitFor(() => expect(second.result.current.broken).toBe(true));
    expect(await second.result.current.write((p) => p)).toBe("broken");
    for (const m of [dayRu, dayEn]) expect(new Set([m.waiting, m.broken, m.failed, m.stale]).size).toBe(4);
  });

  it("CD-003: a loss closed today counts in a limit in percent, whenever the trade was opened", () => {
    const p = plan({ limits: { maxDailyLoss: { type: "percent", value: 2 } } });
    const d = dayLoss(p, [overnight()], [account()], "UTC", at)!;
    expect(d.used).toBeCloseTo(3); expect(d.pct).toBeCloseTo(150);
    expect(dayLoss(p, [overnight({ closedAt: "2026-12-22T22:00:00.000Z" })], [account()], "UTC", at)!.used).toBe(0);
  });

  it("CD-004: the risk of a new trade and the day's loss are counted from one balance", () => {
    const input: GateInput = { account: account(), strategy: null, instrument: "XAUUSD", direction: "long", entry: 10, stop: 9, riskPercent: 2, ticks: {}, calm: true };
    const row = (value: number) => checkGate(input, { now: NOW, timezone: "UTC", trades: [loss("a", 9, { pnlMoney: -500 })], tradesToday: 1, bundle: null, plan: plan({ limits: { maxDailyLoss: { type: "percent", value } } }), sessions: [], news: null, newsStatus: "ready" }).find((x) => x.id === "planLoss");
    expect(row(10)).toMatchObject({ state: "ok", params: { pct: 69 } }); // 5 % + 1.9 %
    expect(row(6.95)!.state).toBe("ok");
    expect(row(6.85)!.state).toBe("no");
  });

  it("CD-005: comes back to the day also when the clock was set back", () => {
    const done = { ...setDayStatus(plan(), "active", at), review: { ...setLesson(plan(), "x").review!, completedAt: new Date(NOW + 5000).toISOString() } };
    for (const status of ["active", "paused"] as const) expect(dayStatus(setDayStatus(done, status, at))).toBe(status);
  });
});

describe("COMPANION-04: the result belongs to the day of closing", () => {
  const night = loss("night", 9, { openedAt: "2026-12-22T20:00:00.000Z", rMultiple: -2, pnlMoney: -200, stopLoss: 1 }), at = new Date(NOW);
  const later = trade("later", 8, { closedAt: "2026-12-24T09:00:00.000Z", rMultiple: 5 }), limits = { maxDailyLoss: { type: "r" as const, value: 3 }, maxTrades: 5 };
  const input: GateInput = { account: account(), strategy: null, instrument: "XAUUSD", direction: "long", entry: 10, stop: 9, riskPercent: 1, ticks: {}, calm: true };

  it("an overnight loss is in today's limit in R, in the remark and in the check of the next trade", async () => {
    const repo = new LocalStorageJournalRepository();
    repo.saveAccount(account());
    for (const x of [night, loss("a", 10, { rMultiple: -0.5 })]) repo.saveTrade(x);
    repo.saveTradingPlan(plan({ limits }));
    render(app(<Page stage="intra" />, repo));
    await waitFor(() => expect(seen.facts?.planLoss?.used).toBe(2.5));
    expect(page().getByText("2.5 R из 3 R")).toBeTruthy();
    expect(seen.facts!.tradesToday).toBe(1); // the entries are still counted by the day of opening
    expect(candidates(DEFAULT_COMPANION, { ...EMPTY_STATE, met: true }, seen.facts!).map((n) => n.id)).toContain("limit");
    fireEvent.click(page().getByRole("button", { name: dayRu.stages.post }));
    expect(page().getByTestId("companion-day-fact").textContent).toContain("−2.5 R");
    const row = checkGate(input, { now: NOW, timezone: "UTC", trades: repo.getTrades(), tradesToday: 1, bundle: null, plan: plan({ limits }), sessions: [], news: null, newsStatus: "ready" }).find((x) => x.id === "planLoss");
    expect(row).toMatchObject({ state: "no", params: { pct: 117 } });
  });

  it("is the same number as in the Journal calendar, for every zone and also without a closing time", () => {
    const rows = [night, later, loss("a", 23), loss("b", 1, { rMultiple: 0.25, result: "win" }), loss("c", 5, { closedAt: undefined }), trade("o", 7, { status: "open", closedAt: undefined, rMultiple: 9 })];
    for (const zone of ["UTC", "Asia/Tbilisi", "America/New_York"]) {
      const today = summarizeToday(rows, null, zone, at), cell = calculateCalendarMonth(2026, 11, rows, [account()], { timeZone: zone }).days.find((d) => d.dateStr === DAY)!;
      expect(today.netR, zone).toBeCloseTo(cell.totalR);
      expect(today.closed, zone).toHaveLength(cell.tradesCount);
      expect(filterTradesByPeriod(rows, "day", zone, at).filter((t) => t.status === "closed").map((t) => t.id), zone).toEqual(today.closed.map((t) => t.id)); // the diary's «Today»
    }
  });

  it("CE-002: names the closed trades without a result in R", async () => {
    const repo = new LocalStorageJournalRepository();
    repo.saveAccount(account());
    repo.saveTrade({ ...night, rMultiple: undefined });
    repo.saveTradingPlan(plan({ limits }));
    render(app(<Page stage="intra" />, repo));
    await waitFor(() => expect(page().getByTestId("companion-day-unknown").textContent).toBe(dayRu.intra.unknownR.replace("{n}", "1")));
    expect(dayLoss(plan({ limits }), [night], [account()], "UTC", at)).toMatchObject({ used: 2, unknown: 0 });
  });

  it("CE-001: does not show a time of the status that has not come yet", async () => {
    const repo = new LocalStorageJournalRepository();
    repo.saveTradingPlan(setDayStatus(plan(), "active", new Date(NOW + 5000)));
    render(app(<Page />, repo));
    await waitFor(() => expect(page().getByTestId("companion-day-status").textContent).toBe(dayRu.status.active));
    cleanup();
    repo.saveTradingPlan(setDayStatus(plan(), "active", new Date(NOW - 5000)));
    render(app(<Page />, repo));
    await waitFor(() => expect(page().getByTestId("companion-day-status").textContent).toContain(dayRu.at.replace("{time}", "11:59")));
  });
});

describe("COMPANION-06: rules for every day", () => {
  const NEXT = "2026-12-24", LATER = "2026-12-25", at = new Date(NOW);
  const rule = (p: TradingPlan, id = "r1", text = "Без новостей") => addItem(p, text, id, true)!;
  const own = (p: TradingPlan | null) => p?.checklist.filter((i) => !i.key).map((i) => `${i.text}${i.daily ? "*" : ""}${i.done ? "+" : ""}`);
  const on = (date: string, p: Partial<TradingPlan> = {}): TradingPlan => ({ ...newDayPlan(date, at), ...p });

  it("a new day starts with the rules of the last plan before it, not ticked; ordinary items stay in their day", () => {
    const old = rule(on("2026-12-10"), "old", "старое"), last = tickItem(addItem(rule(plan()), "только сегодня", "x")!, "id:r1", true)!;
    expect(own(newDayPlan(NEXT, at, [old, last]))).toEqual(["Без новостей*"]);
    expect(newDayPlan(NEXT, at, [last]).checklist.at(-1)).toEqual({ id: "r1", text: "Без новостей", done: false, daily: true });
    expect(own(newDayPlan("2026-12-28", at, [last, old]))).toEqual(["Без новостей*"]); // days without a plan are skipped
    expect(own(newDayPlan("2026-12-15", at, [last, old]))).toEqual(["старое*"]); // never from the future
    expect(own(newDayPlan(NEXT, at, [last, { ...rule(on(DAY), "z", "нет"), date: "2026-12-23", deletedAt: DAY }]))).toEqual(["Без новостей*"]);
    expect(own(newDayPlan(NEXT, at, [last, { ...on(DAY), date: "2026-12-23", checklist: "bad" } as unknown as TradingPlan]))).toEqual(["Без новостей*"]);
    expect(newDayPlan(NEXT, at).checklist).toHaveLength(STANDARD_CHECKLIST_KEYS.length);
  });

  it("only an own item repeats, up to the limit, and an old one gets an identity", () => {
    expect(repeatItem(plan(), "key:bias_defined", true)).toBeNull();
    const legacy = { ...plan(), checklist: [{ text: "старый", done: true }] }, daily = repeatItem(legacy, "at:0:старый", true)!;
    expect(daily.checklist[0]).toEqual({ id: expect.any(String), text: "старый", done: true, daily: true });
    expect(repeatItem(daily, `id:${daily.checklist[0].id}`, false)!.checklist[0]).not.toHaveProperty("daily");
    let full = plan();
    for (let i = 0; i < DAILY_RULES; i++) full = rule(full, `r${i}`, `правило ${i}`);
    expect(addItem(full, "ещё", "y", true)).toBeNull();
    expect(repeatItem(addItem(full, "ещё", "y")!, "id:y", true)).toBeNull();
    expect(planValidation(full)).toEqual([]);
    expect(planShapeBroken({ ...plan(), checklist: [{ id: "a", text: "b", done: false, daily: "yes" }] } as unknown as TradingPlan)).toBe(true);
  });

  it("a change reaches the days planned ahead, and only what was changed", () => {
    const before = rule(plan()), ahead = [on(NEXT), rule(on(LATER))];
    const added = plansAhead(plan(), before, ahead, at);
    expect(added.map((p) => [p.date, own(p)])).toEqual([[NEXT, ["Без новостей*"]]]);
    expect(plansAhead(before, renameItem(before, "id:r1", "Тихий день")!, ahead, at).map((p) => own(p))).toEqual([["Тихий день*"]]); // a day where it was deleted stays without it
    expect(plansAhead(before, repeatItem(before, "id:r1", false)!, ahead, at).map((p) => own(p))).toEqual([[]]);
    expect(plansAhead(before, removeItem(before, "id:r1")!, [tickItem(rule(on(NEXT)), "id:r1", true)!], at)).toEqual([]); // already ticked there: it stays
    expect(plansAhead(before, tickItem(before, "id:r1", true)!, ahead, at)).toEqual([]);
    expect(plansAhead(null, before, [on("2026-12-22"), { ...on(NEXT), deletedAt: DAY }], at)).toEqual([]);
  });

  it("does not change later days from a past day, and says no success when a later day cannot be written", () => {
    const save = vi.fn((p: TradingPlan) => p), read = (d: string) => (d === NEXT ? on(NEXT) : null);
    saveWithRules(rule(on("2026-12-20")), { today: DAY, dates: [NEXT], read, save });
    expect(save).toHaveBeenCalledTimes(1);
    const failing = vi.fn((p: TradingPlan) => { if (p.date === NEXT) throw new Error("full"); return p; });
    expect(() => saveWithRules(rule(plan()), { today: DAY, dates: [NEXT], read, save: failing })).toThrow("full");
    expect(failing.mock.calls.map(([p]) => p.date)).toEqual([NEXT]);
  });

  it("goes both ways: a rule made at the companion is in the plan and tomorrow; stopped in the plan, it leaves tomorrow", async () => {
    const repo = new LocalStorageJournalRepository();
    repo.saveTradingPlan(on(NEXT));
    render(app(<><div data-testid="plan"><TradingPlanTab /></div><Page stage="pre" /></>, repo));
    const editor = within(screen.getByTestId("plan")), list = () => within(page().getByTestId("companion-checklist"));
    fireEvent.change(await page().findByTestId("companion-checklist-add"), { target: { value: "Без новостей" } });
    fireEvent.click(list().getByRole("button", { name: dayRu.list.daily }));
    fireEvent.click(list().getByRole("button", { name: dayRu.list.addBtn }));
    const toggle = await editor.findByRole("button", { name: `${dayRu.list.daily}: Без новостей` });
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(own(stored())).toEqual(["Без новостей*"]);
    expect(own(repo.getTradingPlan(NEXT))).toEqual(["Без новостей*"]);
    expect(list().getByRole("img", { name: dayRu.list.dailyOn })).toBeTruthy();
    fireEvent.click(toggle);
    await waitFor(() => expect(own(stored())).toEqual(["Без новостей"]), { timeout: 4000 });
    expect(own(repo.getTradingPlan(NEXT))).toEqual([]);
    await waitFor(() => expect(list().queryByRole("img", { name: dayRu.list.dailyOn })).toBeNull());
  }, 20_000);

  it("a day without a plan shows the rules at once and keeps them with the first tick", async () => {
    const repo = new LocalStorageJournalRepository();
    repo.saveTradingPlan(tickItem(rule(on("2026-12-20")), "id:r1", true)!);
    render(app(<Page stage="pre" />, repo));
    const box = () => within(page().getByTestId("companion-checklist")).getByLabelText("Без новостей") as HTMLInputElement;
    await waitFor(() => expect(box().checked).toBe(false));
    expect(stored()).toBeNull(); // looking writes nothing
    fireEvent.click(box());
    await waitFor(() => expect(own(stored())).toEqual(["Без новостей*+"]));
    expect(own(repo.getTradingPlan("2026-12-20"))).toEqual(["Без новостей*+"]);
  });
});

describe("COMPANION-07: how many stops the limits hold", () => {
  it("counts from the prop account of the Journal and the risk of the day plan", async () => {
    const repo = new LocalStorageJournalRepository();
    repo.saveAccount(account({ type: "prop", propRules: { initialBalance: 10_000, startedAt: "2026-12-01", maxDailyLoss: { type: "percent", value: 5, basis: "initial" }, maxTotalDrawdown: { type: "percent", value: 10 } } } as unknown as Partial<Account>));
    repo.saveTradingPlan(plan({ limits: { maxRiskPerTrade: { type: "percent", value: 1 } } }));
    const Tool = () => { const facts = useCompanionFacts(true, EMPTY_DESK, AppStorage.getActiveSpaceId()); return facts && <ReserveTool {...({ t: companionRu, w: windowRu, facts } as never as React.ComponentProps<typeof ReserveTool>)} />; };
    render(app(<Tool />, repo));
    const limits = await screen.findByTestId("companion-reserve-limits"), value = (label: string) => within(limits).getByText(label).nextElementSibling!.textContent;
    expect((screen.getByTestId("companion-reserve-risk") as HTMLInputElement).value).toBe("1");
    expect(value(windowRu.reserve.day)).toBe("4"); // 5% of the day, 1% a stop: the fifth stop reaches the limit
    expect(value(windowRu.reserve.all)).toBe("9");
    fireEvent.change(screen.getByTestId("companion-reserve-risk"), { target: { value: "0,5" } });
    expect(value(windowRu.reserve.day)).toBe("9");
    fireEvent.change(screen.getByTestId("companion-reserve-risk"), { target: { value: "" } });
    expect(screen.queryByTestId("companion-reserve-limits")).toBeNull();
    expect(screen.getByText(windowRu.reserve.fill)).toBeTruthy();
  });
});

describe("texts of the day", () => {
  const flat = (o: object): string[] => Object.values(o).flatMap((v) => (typeof v === "string" ? [v] : flat(v as object)));
  it("are complete in both languages, without foreign letters, pressure or blame", () => {
    const ru = flat(dayRu), en = flat(dayEn), marks = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort();
    expect(en).toHaveLength(ru.length);
    ru.forEach((s, i) => expect(marks(en[i]), s).toEqual(marks(s)));
    for (const s of ru) expect(s.replace(/\{\w+\}/g, "").replace(/\bR\b/g, ""), s).not.toMatch(/[A-Za-z—]|должен|обязан|гарант|сигнал|плохо|стыд|провал|покупай|продавай/i);
    for (const s of en) expect(s, s).not.toMatch(/[А-Яа-я—]|must|guarantee|signal|shame|failure/i);
    for (const id of ["streak", "cap", "wrap"] as const) for (const m of [companionRu, companionEn]) expect(m.say[id].every((x) => x.length > 0)).toBe(true);
  });
});
