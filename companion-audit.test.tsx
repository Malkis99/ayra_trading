// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { AppStorage } from "@/lib/storage";
import { EMPTY_DESK } from "@/lib/companion/desk";
import { DEFAULT_COMPANION, EMPTY_STATE, type CompanionSettings, type CompanionState } from "@/lib/companion/model";
import { companionEn, companionRu } from "@/lib/companion/messages";
import { checkGate, gateGaps, type GateContext, type GateInput } from "@/lib/companion/gate";
import type { Account, Trade } from "@/lib/journal/types";
import type { CompanionFacts } from "@/lib/companion/use-facts";
import { DEFAULT_AVATAR_APPEARANCE } from "@/lib/avatar";

/** COMPANION-01, findings of the audit of 854aba8 (CP-001, CP-002, CP-005, CP-006, CP-007). */
const MIN = 60_000, NOW = Date.parse("2026-12-23T12:00:00Z"), DRAFT = "ayra_trade_draft";
const h = vi.hoisted(() => ({
  read: vi.fn(), noCloud: false, toast: vi.fn(), openForm: vi.fn(), saves: true, owner: "guest", journal: {} as Record<string, unknown>, game: {} as Record<string, unknown>,
  store: {} as { settings: unknown; state: unknown; update: (...a: unknown[]) => boolean; updateState: (...a: unknown[]) => boolean; desk?: unknown; updateDesk?: (...a: unknown[]) => boolean; updateWindow?: (...a: unknown[]) => boolean },
}));
vi.mock("@/lib/supabase/browser", () => ({ createSupabaseBrowserClient: () => {
  if (h.noCloud) return null;
  const query: Record<string, unknown> = {};
  for (const step of ["select", "gte", "lt", "order"]) query[step] = () => query;
  query.limit = h.read;
  return { from: () => query };
} }));
vi.mock("@/lib/context", async () => {
  const { ru } = await import("@/lib/i18n/dictionaries/ru");
  const app = () => ({ lang: "ru", dict: ru, focusMode: false, showToast: h.toast, setAddTradeModalOpen: h.openForm });
  return { useApp: app, useOptionalApp: app };
});
vi.mock("@/lib/game-context", () => ({ useGame: () => h.game }));
vi.mock("@/lib/journal/context", () => ({ useJournal: () => h.journal }));
vi.mock("@/lib/journal/risk/use-risk", () => ({ useRisk: () => ({ row: null }) }));
vi.mock("@/lib/companion/use-companion", () => ({ useCompanion: () => ({ owner: h.owner, ...h.store }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: vi.fn() }) }));

const account = { id: "a1", name: "Main", type: "personal", currency: "USD", startBalance: 10_000, platform: "manual", createdAt: "2026-01-01T00:00:00Z" } as unknown as Account;
const facts = (p: Partial<CompanionFacts> = {}): CompanionFacts => ({
  now: NOW, day: "2026-12-23", zone: "UTC", minute: 720, weekday: 2, trading: true, rest: false, hasPlan: true, unreviewed: 0, questsOpen: 0, questsDone: 0, questsTotal: 3, limitPct: null, session: null, news: null, nearNews: null, newsStatus: "ready",
  tradesToday: 0, journalDay: "2026-12-23", planLoss: null, openSessions: [], sessionIds: [], ...p,
  pulse: { day: "2026-12-23", status: null, listDone: false, trades: 0, made: 0, reviewed: 0, questsDone: 0, questsTotal: 3, level: 1, planDays: 0, ...p.pulse },
});
const reminder = { id: "r1", text: "Вода", at: "11:00", days: [] };
const settings = (p: Partial<CompanionSettings> = {}): CompanionSettings => ({ ...DEFAULT_COMPANION, ...p });
const t = companionRu;

beforeEach(() => {
  localStorage.clear();
  h.noCloud = false; h.saves = true; h.owner = AppStorage.getActiveSpaceId();
  for (const f of [h.read, h.toast, h.openForm]) f.mockReset();
  h.game = { gameState: { name: "Trader", level: 1, xp: 0, isRestDay: false, equipment: {}, profile: { timezone: "UTC", appearance: DEFAULT_AVATAR_APPEARANCE }, completedQuestsToday: {}, passedQuestsToday: {}, questReplacements: {} }, gameDay: "2026-12-23", recordNoTrade: vi.fn() };
  h.journal = { accounts: [account], trades: [], strategies: [], noTrades: [], plans: [], preferences: {}, lastSelectedAccountId: "a1", lastSelectedInstrument: "", ready: true, getTradingPlan: () => null, saveNoTrade: vi.fn() };
  h.store = { settings: settings(), state: { ...EMPTY_STATE, met: true } satisfies CompanionState, update: vi.fn(() => h.saves), updateState: vi.fn(() => h.saves), desk: EMPTY_DESK, updateDesk: vi.fn(() => h.saves), updateWindow: vi.fn(() => h.saves) };
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.doUnmock("@/lib/companion/use-facts"); });

const openPanel = async (tab: "now" | "gate" | "reminders" | "settings", f = facts()) => {
  const { CompanionPanel } = await import("@/components/companion/CompanionPanel");
  const onClose = vi.fn();
  const props = { store: { owner: h.owner, ...h.store }, day: { date: "2026-12-23", timezone: "UTC", plans: [], plan: null, broken: false, can: true, write: vi.fn() }, stage: null, facts: f, tab, onTab: vi.fn(), opening: null, onClose, onAction: vi.fn() };
  render(<CompanionPanel {...(props as unknown as React.ComponentProps<typeof CompanionPanel>)} />);
  return onClose;
};

describe("CP-007: news that did not load", () => {
  type Result = { events: unknown[]; status: string };
  const hook = async () => {
    vi.resetModules();
    const { useCompanionNews } = await import("@/lib/companion/use-news");
    const view = renderHook(({ now }) => useCompanionNews(true, now) as unknown as Result, { initialProps: { now: NOW } });
    const pass = async (minutes: number) => { for (let i = 0; i < minutes; i++) { await act(async () => { await vi.advanceTimersByTimeAsync(MIN); }); view.rerender({ now: Math.floor(Date.now() / MIN) * MIN }); } await act(async () => { await vi.advanceTimersByTimeAsync(4000); }); };
    return { view, pass };
  };
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); });

  it("asks again after 5, 15 and 30 minutes, not every minute, and recovers", async () => {
    h.read.mockResolvedValue({ data: null, error: { message: "down" } });
    const { view, pass } = await hook();
    const first = view.result.current.status;
    await pass(1);
    const failed = view.result.current.status;
    await pass(3);
    expect(h.read).toHaveBeenCalledTimes(1);
    await pass(3);
    expect(h.read).toHaveBeenCalledTimes(2);
    await pass(12);
    expect(h.read).toHaveBeenCalledTimes(2);
    await pass(5);
    expect(h.read).toHaveBeenCalledTimes(3);
    h.read.mockResolvedValue({ data: [{ id: "cpi", source: "bls", kind: "release", code: "us_cpi", country: "us", title: "CPI", importance: 3, starts_at: new Date(NOW + 5 * 60 * MIN).toISOString(), time_tbd: false, status: "scheduled" }], error: null });
    await pass(32);
    expect(h.read).toHaveBeenCalledTimes(4);
    expect(view.result.current).toMatchObject({ status: "ready", events: [{ id: "cpi" }] });
    await pass(60);
    expect(h.read).toHaveBeenCalledTimes(4);
    expect([first, failed]).toEqual(["loading", "unknown"]);
  });
  it("counts a request that throws or never answers as a failure too", async () => {
    h.read.mockRejectedValueOnce(new Error("offline")).mockReturnValue(new Promise(() => undefined));
    const { view, pass } = await hook();
    await pass(7);
    expect(h.read).toHaveBeenCalledTimes(2);
    await pass(17);
    expect(h.read).toHaveBeenCalledTimes(3);
    expect(view.result.current.status).toBe("unknown");
  });
  it("does not start over when the page part is mounted again during the pause", async () => {
    h.read.mockResolvedValue({ data: null, error: { message: "down" } });
    const { useCompanionNews } = (vi.resetModules(), await import("@/lib/companion/use-news"));
    for (let i = 0; i < 3; i++) {
      const view = renderHook(() => useCompanionNews(true, NOW));
      await act(async () => { await vi.advanceTimersByTimeAsync(4000); });
      view.unmount();
    }
    expect(h.read).toHaveBeenCalledTimes(1);
  });
  it("says that the news are unknown without a cloud as well", async () => {
    h.noCloud = true;
    const { view, pass } = await hook();
    await pass(1);
    expect(view.result.current.status).toBe("unknown");
  });
  it("carries the state from the reader to the day's facts", async () => {
    h.read.mockResolvedValue({ data: null, error: { message: "down" } });
    vi.resetModules();
    const { useCompanionFacts } = await import("@/lib/companion/use-facts");
    const view = renderHook(() => useCompanionFacts(true));
    await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
    expect(view.result.current?.newsStatus).toBe("unknown");
  });
  it("warns before a trade and never says «nothing soon»", async () => {
    const f = facts({ newsStatus: "unknown" });
    await openPanel("now", f);
    expect(screen.getByTestId("companion-panel").textContent).not.toContain(t.now.newsNone);
    expect(screen.getByTestId("companion-panel").textContent).toContain("Не загрузились");
    cleanup();
    await openPanel("gate", f);
    fireEvent.change(screen.getByTestId("companion-gate-risk"), { target: { value: "1" } });
    const row = [...screen.getByTestId("companion-gate-result").querySelectorAll('[data-state="warn"]')].map((x) => x.textContent).join("|");
    expect(row).toContain("Новости не загрузились, проверь календарь");
  });
  it("still says «nothing soon» when the calendar was read and is empty", async () => {
    await openPanel("now");
    expect(screen.getByTestId("companion-panel").textContent).toContain(t.now.newsNone);
  });
});

describe("CP-001: the draft of the trade", () => {
  const record = async () => {
    const onClose = await openPanel("gate");
    fireEvent.change(screen.getByTestId("companion-gate-instrument"), { target: { value: "eurusd" } });
    fireEvent.change(screen.getByTestId("companion-gate-entry"), { target: { value: "1,1" } });
    fireEvent.click(screen.getByRole("button", { name: t.gate.record }));
    return onClose;
  };
  it("opens the form with a draft that was really saved", async () => {
    const onClose = await record();
    expect(JSON.parse(AppStorage.getItem(DRAFT)!)).toMatchObject({ accountId: "a1", instrument: "EURUSD", entryPrice: "1.1" });
    expect(h.openForm).toHaveBeenCalledWith(true);
    expect(onClose).toHaveBeenCalled();
  });
  it("says so and opens nothing when the device's memory is full", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (this: Storage, key: string, value: string) { if (key.endsWith(DRAFT)) throw new Error("quota"); real.call(this, key, value); });
    const onClose = await record();
    expect(h.openForm).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled(); // what was typed stays on the screen
    expect(h.toast).toHaveBeenCalledWith("Не удалось сохранить черновик сделки на этом устройстве");
  });
  it("never writes into the space of another account", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    h.owner = "previous-account";
    await record();
    expect(AppStorage.getItem(DRAFT)).toBeNull();
    expect(h.openForm).not.toHaveBeenCalled();
    expect(h.toast).toHaveBeenCalledWith("Не удалось сохранить черновик сделки на этом устройстве");
  });
  it("keeps the person's own draft", async () => {
    AppStorage.setItem(DRAFT, '{"instrument":"XAUUSD"}');
    await record();
    expect(AppStorage.getItem(DRAFT)).toBe('{"instrument":"XAUUSD"}');
    expect(h.toast).toHaveBeenCalledWith(t.gate.draftKept);
    expect(h.openForm).toHaveBeenCalledWith(true);
  });
});

describe("CP-002: success is said only after it was saved", () => {
  const bubble = async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    vi.resetModules();
    vi.doMock("@/lib/companion/use-facts", () => { const f = facts(); return { useCompanionFacts: () => f }; });
    h.store.settings = settings({ reminders: [reminder] });
    const { CompanionDock } = await import("@/components/companion/CompanionDock");
    render(<CompanionDock />);
    await act(async () => { await vi.advanceTimersByTimeAsync(5100); });
    expect(screen.getByTestId("companion-bubble").getAttribute("data-nudge")).toBe("reminder");
  };
  for (const [action, success] of [["done", t.cheer[0]], ["later", t.laterOk]] as const) {
    it(`«${action}» that was not saved is not praised and the remark stays`, async () => {
      await bubble();
      h.saves = false;
      fireEvent.click(screen.getByRole("button", { name: t.actions[action] }));
      expect(h.toast).toHaveBeenCalledTimes(1);
      expect(h.toast).toHaveBeenCalledWith(t.look.failed);
      expect(screen.getByTestId("companion-bubble")).toBeTruthy();
    });
    it(`«${action}» that was saved closes the remark`, async () => {
      await bubble();
      fireEvent.click(screen.getByRole("button", { name: t.actions[action] }));
      expect(h.toast).toHaveBeenCalledWith(success);
      expect(screen.queryByTestId("companion-bubble")).toBeNull();
    });
  }
  const reminderButton = (label: string) => screen.getByRole("button", { name: `${label}: ${reminder.text}` });
  it.each([
    ["a quiet day", "settings", () => screen.getByRole("switch", { name: new RegExp(t.settings.quiet) })],
    ["a tick", "reminders", () => reminderButton(t.reminders.done)],
    ["a removal", "reminders", () => reminderButton(t.reminders.remove)],
  ] as const)("%s that was not saved says so, a saved one is silent", async (_, tab, control) => {
    h.store.settings = settings({ reminders: [reminder] });
    await openPanel(tab);
    fireEvent.click(control());
    expect(h.toast).not.toHaveBeenCalled();
    h.saves = false;
    fireEvent.click(control());
    expect(h.toast.mock.calls).toEqual([[t.look.failed]]);
  });
});

const input = (p: Partial<GateInput> = {}): GateInput => ({ account, strategy: null, instrument: "EURUSD", direction: "long", entry: 1.1, stop: 1.09, target: 1.13, riskPercent: 1, ticks: {}, calm: true, ...p });
const ctx = (p: Partial<GateContext> = {}): GateContext => ({ now: NOW, timezone: "UTC", trades: [], tradesToday: 0, bundle: null, plan: null, sessions: ["london"], news: null, newsStatus: "ready", ...p });
const texts = async (i: GateInput, c: GateContext) => {
  const { rowText } = await import("@/components/companion/GateTab");
  return checkGate(i, c).map((r) => ({ state: r.state, ru: rowText(companionRu, r, "ru"), en: rowText(companionEn, r, "en") }));
};

describe("CP-005: a stop without an entry", () => {
  it("says that the side of the stop was not checked, without a new gap", async () => {
    const rows = await texts(input({ entry: undefined }), ctx());
    expect(rows).toContainEqual({ state: "info", ru: "Укажи вход, чтобы проверить сторону стопа", en: "Add the entry to check the side of the stop" });
    expect(gateGaps(checkGate(input({ entry: undefined }), ctx()))).toEqual([]);
  });
  it("is silent when both are there or there is no stop", async () => {
    for (const i of [input(), input({ entry: undefined, stop: undefined })]) expect((await texts(i, ctx())).map((r) => r.ru).join()).not.toContain("Укажи вход");
  });
});

describe("CP-006: the forecast of the prop limit", () => {
  const prop = { ...account, type: "prop", propRules: { startedAt: "2026-12-01", initialBalance: 10_000, maxDailyLoss: { type: "percent", value: 4 } } } as unknown as Account;
  const open = (accountId: string) => ({ id: `t-${accountId}`, accountId, status: "open", openedAt: "2026-12-23T08:00:00Z", result: "breakeven", emotions: [], mistakes: [] }) as unknown as Trade;
  const line = async (trades: Trade[]) => (await texts(input({ account: prop }), ctx({ trades }))).find((r) => r.ru.includes("лимит будет использован"))!;
  it("names that open trades of this account are not counted", async () => {
    const row = await line([open("a1")]);
    expect(row.ru).toBe("Если сработает стоп, лимит будет использован на 25% (без учёта открытых сделок)");
    expect(row.en).toContain("(open trades are not counted)");
    expect(row.state).toBe("ok");
  });
  it("adds nothing without open trades on this account", async () => {
    expect((await line([open("another")])).ru).toBe("Если сработает стоп, лимит будет использован на 25%");
  });
});

// audit of PR #316, CD-002
describe("CD-002: a pause while the cloud copy of the journal is on its way", () => {
  it("is not called a failed saving", async () => {
    const { useDayPlan } = await import("@/lib/journal/use-day-plan");
    const save = vi.fn(), cloud = { cloudFlagKnown: true, cloudSettled: false, online: true, cloudStatus: { state: "syncing" }, evidenceSnapshot: { owner: h.owner, plans: [], trades: [], generation: 0 }, saveTradingPlan: save, refresh: vi.fn() };
    h.journal = { ...h.journal, ...cloud };
    let day!: ReturnType<typeof useDayPlan>;
    const Probe = () => { day = useDayPlan(h.owner, NOW); return null; };
    render(<Probe />);
    expect(day.can).toBe(false);
    expect(await day.write((p) => p)).toBe("waiting");
    expect(save).not.toHaveBeenCalled();
  });
});
