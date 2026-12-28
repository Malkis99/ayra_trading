// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { WeeklyReviewTab } from "./WeeklyReviewTab";
import { JOURNAL_TABS } from "@/lib/journal/trades-view";
import { ru } from "@/lib/i18n/dictionaries/ru";
import { en } from "@/lib/i18n/dictionaries/en";
import type { Trade, TradingPlan, WeekPlan } from "@/lib/journal/types";

const h = vi.hoisted(() => ({
  trades: [] as Trade[],
  plans: [] as TradingPlan[],
  weekPlans: [] as WeekPlan[],
  tz: "UTC",
  lang: "ru" as "ru" | "en",
  saveWeekPlan: vi.fn(),
  showToast: vi.fn(),
  weekSum: vi.fn(),
  findPatterns: vi.fn(),
  planPeriodFacts: vi.fn(),
  weekPlanFacts: vi.fn(),
}));

vi.mock("@/lib/journal/context", () => ({
  useJournal: () => ({
    trades: h.trades,
    plans: h.plans,
    weekPlans: h.weekPlans,
    saveWeekPlan: h.saveWeekPlan,
  }),
}));
vi.mock("@/lib/game-context", () => ({
  useGame: () => ({ gameState: { profile: { timezone: h.tz } } }),
}));
vi.mock("@/lib/storage", () => ({ AppStorage: { getActiveSpaceId: () => "guest" } }));
vi.mock("@/lib/journal/demo-trades", () => ({ getDemoTrades: () => [] }));
vi.mock("@/lib/context", async () => {
  const [{ ru: ruDict }, { en: enDict }] = await Promise.all([
    import("@/lib/i18n/dictionaries/ru"),
    import("@/lib/i18n/dictionaries/en"),
  ]);
  const app = () => ({
    dict: h.lang === "ru" ? ruDict : enDict,
    lang: h.lang,
    showToast: h.showToast,
  });
  return { useApp: app, useOptionalApp: app };
});
vi.mock("@/lib/companion/insights", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/companion/insights")>();
  return {
    ...actual,
    weekSum: (...args: Parameters<typeof actual.weekSum>) => {
      h.weekSum(...args);
      return actual.weekSum(...args);
    },
    findPatterns: (...args: Parameters<typeof actual.findPatterns>) => {
      h.findPatterns(...args);
      return actual.findPatterns(...args);
    },
  };
});
vi.mock("@/lib/journal/plan-facts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/journal/plan-facts")>();
  return {
    ...actual,
    planPeriodFacts: (...args: Parameters<typeof actual.planPeriodFacts>) => {
      h.planPeriodFacts(...args);
      return actual.planPeriodFacts(...args);
    },
    weekPlanFacts: (...args: Parameters<typeof actual.weekPlanFacts>) => {
      h.weekPlanFacts(...args);
      return actual.weekPlanFacts(...args);
    },
  };
});

const NOW_ISO = "2026-12-23T12:00:00.000Z";
const trade = (id: string, closedAt: string, extra: Partial<Trade> = {}): Trade => ({
  id,
  accountId: "a1",
  instrument: "EURUSD",
  direction: "long",
  status: "closed",
  openedAt: closedAt,
  closedAt,
  result: "win",
  rMultiple: 1,
  pnlMoney: 100,
  emotions: [],
  mistakes: [],
  verification: "imported",
  source: "import",
  schemaVersion: 5,
  createdAt: closedAt,
  updatedAt: closedAt,
  ...extra,
});
const plan = (date: string, extra: Partial<TradingPlan> = {}): TradingPlan => ({
  date,
  bias: [],
  levels: [],
  events: [],
  checklist: [],
  createdAt: `${date}T08:00:00.000Z`,
  updatedAt: `${date}T08:00:00.000Z`,
  ...extra,
});
const renderTab = (props: Partial<React.ComponentProps<typeof WeeklyReviewTab>> = {}) =>
  render(<WeeklyReviewTab isDemoMode={false} activeTrades={[]} {...props} />);

beforeEach(() => {
  h.trades = [];
  h.plans = [];
  h.weekPlans = [];
  h.tz = "UTC";
  h.lang = "ru";
  for (const fn of [
    h.saveWeekPlan,
    h.showToast,
    h.weekSum,
    h.findPatterns,
    h.planPeriodFacts,
    h.weekPlanFacts,
  ]) {
    fn.mockReset();
  }
  h.saveWeekPlan.mockImplementation((saved: WeekPlan) => saved);
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(NOW_ISO));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("WeeklyReviewTab", () => {
  it("renders an empty week, keeps navigation inside records and calls the shared projections", () => {
    renderTab({ activeTrades: [] });
    const t = ru.journal.weeklyReview;
    expect(screen.getByTestId("weekly-empty").textContent).toBe(t.emptyWeek);
    expect(screen.getByTestId("weekly-closed").textContent).toBe(t.noClosedTrades);
    expect(screen.getByTestId("weekly-range").textContent).toContain("2026-12-21");
    expect((screen.getByTestId("weekly-prev-week") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("weekly-next-week") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByTestId("weekly-navigation-limited")).toBeNull();

    expect(h.weekSum).toHaveBeenCalledWith([], [], [], "UTC", "2026-12-21");
    expect(h.findPatterns).toHaveBeenCalledTimes(1);
    expect(h.findPatterns.mock.calls[0][0]).toEqual([]);
    expect(h.findPatterns.mock.calls[0][2]).toBe("UTC");
    expect(typeof h.findPatterns.mock.calls[0][3]).toBe("number");
    expect(h.findPatterns.mock.calls[0][3]).toBe(Date.now());
    expect(h.planPeriodFacts).toHaveBeenCalledWith(
      [],
      [],
      expect.objectContaining({
        owner: "guest",
        accounts: "all",
        from: "2026-12-21",
        to: "2026-12-27",
        timezone: "UTC",
        asOf: NOW_ISO,
      })
    );
    expect(h.weekPlanFacts).toHaveBeenCalledTimes(1);
    expect(h.weekPlanFacts.mock.calls[0][1]).toEqual([]);
    expect(h.weekPlanFacts.mock.calls[0][2]).toEqual([]);
  });

  it("shows the few-trades explanation and hides pattern conclusions for 2 closed trades", () => {
    const trades = [
      trade("a", "2026-12-22T10:00:00.000Z", { mistakes: ["fomo"] }),
      trade("b", "2026-12-23T10:00:00.000Z", { rMultiple: -1, result: "loss", mistakes: ["fomo"] }),
    ];
    renderTab({ activeTrades: trades });
    const t = ru.journal.weeklyReview;
    expect(screen.getByTestId("weekly-closed").textContent).toBe("2");
    expect(screen.getByTestId("weekly-few-trades").textContent).toContain(t.fewTradesText);
    expect(screen.queryByTestId("weekly-repeated-mistake")).toBeNull();
    expect(screen.queryByTestId("weekly-lessons")).toBeNull();
    expect(h.weekSum.mock.calls[0][0]).toBe(trades);
  });

  it("uses week mistakes from 3 closed trades and shows the threshold block", () => {
    const trades = [
      trade("a", "2026-12-22T10:00:00.000Z", { mistakes: ["fomo"] }),
      trade("b", "2026-12-23T10:00:00.000Z", { rMultiple: -1, result: "loss", mistakes: ["fomo"] }),
      trade("c", "2026-12-24T10:00:00.000Z", { mistakes: ["fomo"] }),
    ];
    renderTab({ activeTrades: trades });
    const t = ru.journal.weeklyReview;
    expect(screen.getByTestId("weekly-closed").textContent).toBe("3");
    expect(screen.queryByTestId("weekly-few-trades")).toBeNull();
    expect(screen.getByTestId("weekly-repeated-mistake")).toBeTruthy();
    expect(screen.getByTestId("repeated-mistake-id").textContent).toBe(ru.journal.mistakes.fomo);
    expect(screen.getByTestId("repeated-mistake-count").textContent).toBe(
      t.repeatedMistakeCount.replace("{n}", "3")
    );
    expect(screen.getByTestId("repeated-mistake-r").textContent).toContain("1");
    expect(screen.getByTestId("weekly-lessons").textContent).toContain(t.noLessons);
  });

  it("does not call a mistake made once a repeated one", () => {
    const trades = ["22", "23", "24"].map((day) =>
      trade(day, `2026-12-${day}T10:00:00.000Z`, { mistakes: day === "22" ? ["fomo"] : [] })
    );
    renderTab({ activeTrades: trades });
    expect(screen.queryByTestId("repeated-mistake-id")).toBeNull();
    expect(screen.getByTestId("weekly-repeated-mistake").textContent).toContain(ru.journal.weeklyReview.repeatedMistakeNone);
    expect(screen.getByTestId("weekly-mistakes").textContent).toContain(ru.journal.mistakes.fomo);
  });

  it("prefers a repeated mistake pattern (kind mistake, gap < 0, n >= MIN_GROUP) over week.mistakes", () => {
    const patternTrades: Trade[] = [];
    for (let i = 0; i < 8; i++) {
      patternTrades.push(
        trade(`m${i}`, `2026-11-0${i + 2}T10:00:00.000Z`, {
          rMultiple: -1,
          result: "loss",
          mistakes: ["fomo"],
        })
      );
    }
    for (let i = 0; i < 8; i++) {
      patternTrades.push(trade(`w${i}`, `2026-11-1${i % 8}T10:00:00.000Z`, { mistakes: [] }));
    }
    const current = [
      trade("cur1", "2026-12-22T10:00:00.000Z", { mistakes: ["ignored_plan"] }),
      trade("cur2", "2026-12-23T10:00:00.000Z", { mistakes: ["ignored_plan"] }),
      trade("cur3", "2026-12-24T10:00:00.000Z", { mistakes: ["ignored_plan"] }),
    ];
    renderTab({ activeTrades: [...patternTrades, ...current] });
    expect(screen.getByTestId("repeated-mistake-id").textContent).toBe(ru.journal.mistakes.fomo);
    expect(screen.getByTestId("repeated-mistake-count").textContent).toBe(
      ru.journal.weeklyReview.repeatedMistakeCount.replace("{n}", "8")
    );
  });

  it("navigates weeks within the first recorded week and today", () => {
    const firstWeek = [trade("old", "2026-12-15T10:00:00.000Z")];
    renderTab({ activeTrades: firstWeek });
    const t = ru.journal.weeklyReview;
    expect((screen.getByTestId("weekly-prev-week") as HTMLButtonElement).disabled).toBe(false);
    expect((screen.getByTestId("weekly-next-week") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId("weekly-prev-week"));
    expect(screen.getByTestId("weekly-range").textContent).toContain("2026-12-14");
    expect(h.weekSum).toHaveBeenLastCalledWith(firstWeek, [], [], "UTC", "2026-12-14");
    expect((screen.getByTestId("weekly-prev-week") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("weekly-next-week") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId("weekly-next-week"));
    expect(screen.getByTestId("weekly-range").textContent).toContain("2026-12-21");
    fireEvent.click(screen.getByTestId("weekly-prev-week"));
    fireEvent.click(screen.getByTestId("weekly-this-week"));
    expect(screen.getByTestId("weekly-range").textContent).toContain("2026-12-21");
    expect((screen.getByTestId("weekly-this-week") as HTMLButtonElement).disabled).toBe(true);
    expect(t.thisWeek).toBeTruthy();
  });

  it("disables both arrows and explains the limit when the first recorded week is after today", () => {
    const future = [trade("future", "2026-12-29T10:00:00.000Z")];
    renderTab({ activeTrades: future });
    expect((screen.getByTestId("weekly-prev-week") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("weekly-next-week") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId("weekly-navigation-limited").textContent).toBe(
      ru.journal.weeklyReview.navigationLimited
    );
  });

  it("creates the next week plan with focus and shows a saved confirmation", async () => {
    renderTab({ activeTrades: [] });
    const t = ru.journal.weeklyReview;
    const input = screen.getByLabelText(t.nextWeekAction);
    fireEvent.change(input, { target: { value: "  Wait for confirmation  " } });
    fireEvent.click(screen.getByTestId("weekly-save-action"));
    await waitFor(() => expect(h.saveWeekPlan).toHaveBeenCalledTimes(1));
    const saved = h.saveWeekPlan.mock.calls[0][0] as WeekPlan;
    expect(saved).toMatchObject({
      weekStartDate: "2026-12-28",
      goals: [""],
      focus: "Wait for confirmation",
    });
    expect(saved.createdAt).toBe(NOW_ISO);
    expect(saved.updatedAt).toBe(NOW_ISO);
    expect(h.showToast).toHaveBeenCalledWith(t.savedNextWeekAction);
    expect(screen.getByTestId("weekly-saved-action").textContent).toBe(t.savedNextWeekAction);
  });

  it("updates focus of an existing next week plan without replacing its fields", async () => {
    h.weekPlans = [
      {
        weekStartDate: "2026-12-28",
        goals: ["Keep the routine"],
        focus: "Old focus",
        summary: "Old summary",
        createdAt: "2026-12-20T09:00:00.000Z",
        updatedAt: "2026-12-20T09:00:00.000Z",
      },
    ];
    renderTab({ activeTrades: [] });
    const t = ru.journal.weeklyReview;
    fireEvent.change(screen.getByLabelText(t.nextWeekAction), { target: { value: "New focus" } });
    fireEvent.click(screen.getByTestId("weekly-save-action"));
    await waitFor(() => expect(h.saveWeekPlan).toHaveBeenCalledTimes(1));
    expect(h.saveWeekPlan.mock.calls[0][0]).toMatchObject({
      weekStartDate: "2026-12-28",
      goals: ["Keep the routine"],
      focus: "New focus",
      summary: "Old summary",
      createdAt: "2026-12-20T09:00:00.000Z",
      updatedAt: NOW_ISO,
    });
  });

  it("keeps the saved focus in sight and never wipes it with an empty field", () => {
    h.weekPlans = [
      { weekStartDate: "2026-12-28", goals: [], focus: "Old focus", createdAt: NOW_ISO, updatedAt: NOW_ISO },
      { weekStartDate: "2026-12-21", goals: [], focus: "This week", createdAt: NOW_ISO, updatedAt: NOW_ISO },
    ];
    renderTab({ activeTrades: [trade("old", "2026-12-15T10:00:00.000Z")] });
    const input = screen.getByLabelText(ru.journal.weeklyReview.nextWeekAction) as HTMLInputElement;
    const save = () => screen.getByTestId("weekly-save-action") as HTMLButtonElement;
    expect(input.value).toBe("Old focus");
    fireEvent.change(input, { target: { value: "   " } });
    expect(save().disabled).toBe(true);
    fireEvent.click(save());
    expect(h.saveWeekPlan).not.toHaveBeenCalled();
    // another week has its own next week: words typed for one week do not move to another
    fireEvent.change(input, { target: { value: "Typed here" } });
    fireEvent.click(screen.getByTestId("weekly-prev-week"));
    expect(input.value).toBe("This week");
    expect(save().disabled).toBe(false);
  });

  it("cannot save an empty action when the next week has no plan", () => {
    renderTab({ activeTrades: [] });
    expect((screen.getByTestId("weekly-save-action") as HTMLButtonElement).disabled).toBe(true);
  });

  it("names mistakes in the language of the reader, an unknown one keeps its key", () => {
    const trades = ["22", "23", "24"].map((day) =>
      trade(day, `2026-12-${day}T10:00:00.000Z`, { mistakes: ["ignored_plan", ...(day === "22" ? ["own_mistake"] : [])] })
    );
    renderTab({ activeTrades: trades });
    expect(screen.getByTestId("repeated-mistake-id").textContent).toBe(ru.journal.mistakes.ignored_plan);
    const list = screen.getByTestId("weekly-mistakes").textContent ?? "";
    expect(list).toContain(ru.journal.mistakes.ignored_plan);
    expect(list).toContain("own_mistake");
    expect(list).not.toContain("ignored_plan");
  });

  it("does not show the empty-week state when a week plan already exists", () => {
    h.weekPlans = [
      {
        weekStartDate: "2026-12-21",
        goals: [],
        focus: "",
        createdAt: NOW_ISO,
        updatedAt: NOW_ISO,
      },
    ];
    renderTab({ activeTrades: [] });
    const t = ru.journal.weeklyReview;
    expect(screen.queryByTestId("weekly-empty")).toBeNull();
    expect(screen.getByTestId("weekly-closed").textContent).toBe(t.noClosedTrades);
  });

  it("shows a net R value instead of no-data when there are closed trades", () => {
    const trades = [trade("a", "2026-12-22T10:00:00.000Z", { rMultiple: 2, result: "win" })];
    renderTab({ activeTrades: trades });
    const t = ru.journal.weeklyReview;
    const netR = screen.getByTestId("weekly-net-r");
    expect(netR.textContent).not.toBe(t.noData);
    expect(netR.textContent).toContain("R");
  });

  it("says no data, not 0 R, when no closed trade has a result in R; one known result is enough", () => {
    const noR = (day: string) => trade(day, `2026-12-${day}T10:00:00.000Z`, { rMultiple: undefined, pnlMoney: 250 });
    renderTab({ activeTrades: [noR("22"), noR("23")] });
    expect(screen.getByTestId("weekly-net-r").textContent).toBe(ru.journal.weeklyReview.noData);
    cleanup();
    renderTab({ activeTrades: [noR("22"), trade("23", "2026-12-23T10:00:00.000Z", { rMultiple: 2 })] });
    expect(screen.getByTestId("weekly-net-r").textContent).toBe("2 R");
  });

  it("a deleted old trade does not open empty weeks for browsing", () => {
    renderTab({ activeTrades: [trade("gone", "2024-03-05T10:00:00.000Z", { deletedAt: NOW_ISO }), trade("now", "2026-12-22T10:00:00.000Z")] });
    expect((screen.getByTestId("weekly-prev-week") as HTMLButtonElement).disabled).toBe(true);
  });

  it("an own mistake called like a built-in word is shown as it is", () => {
    renderTab({ activeTrades: [trade("a", "2026-12-22T10:00:00.000Z", { mistakes: ["constructor"] })] });
    expect(screen.getByTestId("weekly-mistakes").textContent).toContain("constructor");
  });

  it("shows planned days count instead of no-data when plan facts are ready", () => {
    h.plans = [plan("2026-12-22")];
    renderTab({ activeTrades: [] });
    const t = ru.journal.weeklyReview;
    const planned = screen.getByTestId("facts-planned-days");
    expect(planned.textContent).not.toBe(t.noData);
    expect(planned.textContent).toBe("1");
  });

  it("hides the save button and blocks saving in demo mode", () => {
    renderTab({ isDemoMode: true, activeTrades: [] });
    expect(screen.queryByTestId("weekly-save-action")).toBeNull();
    expect(h.saveWeekPlan).not.toHaveBeenCalled();
  });

  it("shows the save error both as a toast and inline when saving fails", async () => {
    h.saveWeekPlan.mockImplementation(() => {
      throw new Error("storage unavailable");
    });
    renderTab({ activeTrades: [] });
    const t = ru.journal.weeklyReview;
    fireEvent.change(screen.getByLabelText(t.nextWeekAction), { target: { value: "Journal" } });
    fireEvent.click(screen.getByTestId("weekly-save-action"));
    await waitFor(() => expect(screen.getByTestId("weekly-save-error").textContent).toBe(t.saveError));
    expect(h.showToast).toHaveBeenCalledWith(t.saveError);
    expect(h.showToast).not.toHaveBeenCalledWith(t.savedNextWeekAction);
  });

  it("passes goals: [\"\"] to weekPlanFacts for a fresh plan (not [])", () => {
    h.weekPlans = [];
    renderTab({ activeTrades: [] });
    const weekPlanArg = h.weekPlanFacts.mock.calls[0][0] as WeekPlan;
    expect(weekPlanArg.goals).toEqual([""]);
    expect(weekPlanArg.weekStartDate).toBe("2026-12-21");
    expect(weekPlanArg.createdAt).toBe(NOW_ISO);
    expect(weekPlanArg.updatedAt).toBe(NOW_ISO);
  });

  it("shows plan vs fact labels and no-data labels without a week plan in both languages", () => {
    const view = renderTab({ activeTrades: [] });
    expect(screen.getByTestId("weekly-plan-vs-fact").textContent).toContain(ru.journal.weeklyReview.planVsFact);
    expect(screen.getByTestId("facts-goals").textContent).toBe(ru.journal.weeklyReview.noData);
    expect(screen.getByTestId("facts-focus").textContent).toBe(ru.journal.weeklyReview.noData);
    expect(screen.getByTestId("facts-summary-filled").textContent).toBe(ru.journal.weeklyReview.noData);

    h.lang = "en";
    view.rerender(<WeeklyReviewTab isDemoMode={false} activeTrades={[]} />);
    expect(screen.getByTestId("weekly-empty").textContent).toBe(en.journal.weeklyReview.emptyWeek);
    expect(screen.getByTestId("weekly-plan-vs-fact").textContent).toContain(en.journal.weeklyReview.planVsFact);
  });
});

describe("weekly review dictionaries", () => {
  const required = [
    "title", "subtitle", "thisWeek", "prevWeek", "nextWeek", "closedTrades", "winningTrades",
    "entries", "netR", "bestDay", "hardDay", "fewTrades", "fewTradesText", "noClosedTrades",
    "planVsFact", "plannedDays", "confirmedPrepDays", "completedReviews", "unknownDays",
    "followedYes", "followedPartly", "followedNo", "repeatedMistake", "repeatedMistakeNone",
    "repeatedMistakeCount", "repeatedMistakeR", "thisWeekMistakes", "noMistakesThisWeek",
    "nextWeekAction", "nextWeekActionPlaceholder", "saveNextWeekAction", "savedNextWeekAction",
    "saveError", "smallWeek", "lessons", "noLessons", "goals", "tasks", "summary", "emptyWeek",
    "navigationLimited",
  ] as const;

  const shape = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(shape);
    if (value && typeof value === "object") {
      return Object.fromEntries(
        Object.keys(value as Record<string, unknown>)
          .sort()
          .map((key) => [key, shape((value as Record<string, unknown>)[key])])
      );
    }
    return typeof value;
  };

  it("has the review tab and matching weeklyReview key structure in ru and en", () => {
    expect(JOURNAL_TABS).toEqual([
      "dashboard", "trades", "plan", "notes", "reports", "strategies", "accounts", "review",
    ]);
    expect(ru.journal.tabs.review).toBeTruthy();
    expect(en.journal.tabs.review).toBeTruthy();
    for (const key of required) {
      expect(ru.journal.weeklyReview).toHaveProperty(key);
      expect(en.journal.weeklyReview).toHaveProperty(key);
    }
    expect(shape(ru.journal.weeklyReview)).toEqual(shape(en.journal.weeklyReview));
  });
});
