import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TradesTable } from "./TradesTable";
import { ru } from "@/lib/i18n/dictionaries/ru";
import type { Account, Trade } from "@/lib/journal/types";
import { AppStorage } from "@/lib/storage";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import { DEFAULT_COLUMNS, DEFAULT_COLUMN_ORDER, EXTRA_COLUMNS } from "@/lib/journal/professional-trades";
const storage = vi.hoisted(() => new Map<string, string>());
const scope = vi.hoisted(() => ({ id: "guest" }));
vi.mock("@/lib/storage", () => ({ AppStorage: { getActiveSpaceId: () => scope.id, getItem: (k: string) => storage.get(scope.id === "guest" ? k : `${scope.id}/${k}`) ?? null, setItem: (k: string, v: string) => storage.set(scope.id === "guest" ? k : `${scope.id}/${k}`, v) } }));
afterEach(() => { cleanup(); storage.clear(); scope.id = "guest"; vi.restoreAllMocks(); });
const account: Account = { id: "a", name: "Main", type: "personal", currency: "USD", platform: "manual", createdAt: "2026-01-01T00:00:00Z" };
const make = (id: string, instrument: string): Trade => ({ id, instrument, accountId: "a", direction: "long", status: "closed", result: "win", pnlMoney: 100, rMultiple: 1, openedAt: "2026-11-01T23:30:00Z", createdAt: "2026-11-01T23:30:00Z", updatedAt: "2026-11-01T23:30:00Z", emotions: [], mistakes: [], source: "manual", verification: "unverified", schemaVersion: 5 });
const rows = [make("x", "EURUSD"), make("y", "XAUUSD")];
// Hidden supported columns also keep their position in the serialized order.
const defaultOrder = [...DEFAULT_COLUMN_ORDER, "result", "process", "riskAmount", "plannedRR"];
const mount = (trades = rows) => {
  const onOpenTrade = vi.fn();
  const props = { trades, accounts: [account], strategies: [], tz: "Asia/Tbilisi", unit: "money" as const, dict: ru, lang: "ru", formatTradeValue: (t: Trade) => String(t.pnlMoney), onOpenTrade, onAddTrade: vi.fn() };
  return { ...render(<TradesTable {...props} />), onOpenTrade, props };
};
it("switches actual layouts without losing search, and only opens real trades after a day is expanded", async () => {
  const { onOpenTrade } = mount();
  fireEvent.change(screen.getByRole("textbox", { name: ru.journal.tradesTab.searchPlaceholder }), { target: { value: "EUR" } });
  fireEvent.click(screen.getByRole("radio", { name: "По дням" }));
  const day = screen.getByTestId("trade-day");
  expect(day.textContent).toContain("Сделок: 1"); expect(day.textContent).not.toContain("XAUUSD");
  expect(within(day).queryByRole("table")).toBeNull();
  day.setAttribute("open", ""); fireEvent(day, new Event("toggle"));
  await waitFor(() => expect(within(day).getAllByText("EURUSD").length).toBeGreaterThan(0));
  fireEvent.keyDown(day.querySelector("tbody tr")!, { key: "Enter" }); expect(onOpenTrade).toHaveBeenCalledWith(rows[0]);
  fireEvent.click(screen.getByRole("radio", { name: "Список" }));
  expect(screen.queryByTestId("trades-days")).toBeNull();
  expect(screen.getByRole("textbox", { name: ru.journal.tradesTab.searchPlaceholder }).getAttribute("value")).toBe("EUR");
  expect(screen.getByTestId("trades-table").textContent).not.toContain("XAUUSD");
});
it("restores the view without reusing the old density key or writing trade records", () => {
  storage.set("ayra_journal_density", "compact"); storage.set("ayra_journal_trade_view_v1", "days");
  const before = structuredClone(rows); mount();
  expect(screen.getByRole("radio", { name: "По дням" }).getAttribute("aria-checked")).toBe("true");
  expect(rows).toEqual(before); expect(storage.get("ayra_journal_density")).toBe("compact");
});
it("handles empty results, profile timezone and partial daily totals honestly", () => {
  mount([rows[0], { ...rows[1], pnlMoney: undefined, rMultiple: undefined }]);
  expect(screen.getByTestId("trades-table").textContent).toContain("Неполный итог");
  expect(screen.getAllByText("03:30").length).toBeGreaterThan(0);
  fireEvent.change(screen.getByRole("textbox", { name: ru.journal.tradesTab.searchPlaceholder }), { target: { value: "nothing" } });
  expect(screen.getByText(ru.journal.overview.emptyFiltered)).toBeTruthy();
});
it("keeps explanations in an accessible help dialog instead of permanent table text", async () => {
  mount();
  expect(screen.queryByText(ru.journal.overview.views.filterScope)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: ru.journal.overview.views.help }));
  const dialog = screen.getByRole("dialog");
  expect(within(dialog).getByText(ru.journal.overview.views.filterScope)).toBeTruthy();
  expect(within(dialog).getByText(ru.journal.overview.views.sortHint)).toBeTruthy();
  expect(within(dialog).getByText(ru.journal.overview.views.percentBase)).toBeTruthy();
  fireEvent.keyDown(document, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("locks core columns and persists only a presentation preference, never trades", () => {
  const before = structuredClone(rows); const view = mount();
  fireEvent.click(screen.getByRole("button", { name: ru.journal.professional.columns }));
  const dialog = screen.getByRole("dialog");
  expect((within(dialog).getByRole("checkbox", { name: "Символ" }) as HTMLInputElement).disabled).toBe(true);
  const fees = within(dialog).getByRole("checkbox", { name: "Комиссия" }) as HTMLInputElement;
  expect(fees.checked).toBe(true); // Fees now belongs to the approved default.
  fireEvent.click(fees);
  expect(JSON.parse(storage.get("ayra_journal_trade_columns_v1")!)).toEqual({ version: 2, visible: DEFAULT_COLUMNS.filter(column => column !== "fees"), order: defaultOrder });
  expect(screen.queryByRole("columnheader", { name: "Комиссия" })).toBeNull();
  fireEvent.click(fees);
  const saved = storage.get("ayra_journal_trade_columns_v1");
  expect(JSON.parse(saved!)).toEqual({ version: 2, visible: EXTRA_COLUMNS.filter(column => DEFAULT_COLUMNS.includes(column)), order: defaultOrder });
  view.unmount(); mount();
  expect(screen.getByRole("columnheader", { name: "Комиссия" })).toBeTruthy();
  expect(storage.get("ayra_journal_trade_columns_v1")).toBe(saved);
  expect(rows).toEqual(before); expect([...storage.keys()]).toEqual(["ayra_journal_trade_columns_v1"]);
});
it("does not claim preferences persisted after a failed local write", () => {
  mount(); vi.spyOn(AppStorage, "setItem").mockImplementation(() => {});
  fireEvent.click(screen.getByRole("button", { name: ru.journal.professional.columns }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("checkbox", { name: "Комиссия" }));
  expect(screen.getByRole("alert").textContent).toContain(ru.journal.professional.storageError);
  expect(storage.has("ayra_journal_trade_columns_v1")).toBe(false);
});
it("reloads independent account and guest columns on space changes and closes stale dialogs", () => {
  storage.set("account:A/ayra_journal_trade_columns_v1", '["fees"]');
  storage.set("account:B/ayra_journal_trade_columns_v1", '["riskPercent"]');
  const before = structuredClone(rows);
  scope.id = "account:A"; const view = mount();
  expect(screen.getByRole("columnheader", { name: "Комиссия" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: ru.journal.professional.columns }));
  act(() => { scope.id = "account:B"; spaceTabChannel.notifyLocal("account:A", "account:B"); });
  expect(screen.queryByRole("dialog")).toBeNull(); expect(screen.queryByRole("columnheader", { name: "Комиссия" })).toBeNull();
  expect(screen.getByRole("columnheader", { name: "Риск (%)" })).toBeTruthy();
  act(() => { scope.id = "guest"; spaceTabChannel.notifyLocal("account:B", "guest"); });
  // A new Guest space uses the new default, rather than inheriting B's selection.
  expect(screen.getByRole("columnheader", { name: "Риск (%)" })).toBeTruthy();
  expect(screen.getByRole("columnheader", { name: "Комиссия" })).toBeTruthy();
  expect(storage.has("ayra_journal_trade_columns_v1")).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: ru.journal.professional.columns }));
  fireEvent.click(within(screen.getByRole("dialog")).getByRole("checkbox", { name: "Комиссия" }));
  const guestSaved = storage.get("ayra_journal_trade_columns_v1");
  expect(JSON.parse(guestSaved!)).toEqual({ version: 2, visible: DEFAULT_COLUMNS.filter(column => column !== "fees"), order: defaultOrder });
  act(() => { scope.id = "account:A"; spaceTabChannel.notifyLocal("guest", "account:A"); });
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("columnheader", { name: "Комиссия" })).toBeTruthy();
  expect(screen.queryByRole("columnheader", { name: "Риск (%)" })).toBeNull();
  act(() => { scope.id = "guest"; spaceTabChannel.notifyLocal("account:A", "guest"); });
  expect(screen.queryByRole("columnheader", { name: "Комиссия" })).toBeNull();
  expect(screen.getByRole("columnheader", { name: "Риск (%)" })).toBeTruthy();
  view.unmount(); mount();
  expect(screen.queryByRole("columnheader", { name: "Комиссия" })).toBeNull();
  expect(screen.getByRole("columnheader", { name: "Риск (%)" })).toBeTruthy();
  act(() => { scope.id = "account:A"; spaceTabChannel.notifyLocal("guest", "account:A"); });
  expect(screen.getByRole("columnheader", { name: "Комиссия" })).toBeTruthy();
  expect(screen.queryByRole("columnheader", { name: "Риск (%)" })).toBeNull();
  expect(storage.get("account:A/ayra_journal_trade_columns_v1")).toBe('["fees"]');
  expect(storage.get("account:B/ayra_journal_trade_columns_v1")).toBe('["riskPercent"]');
  expect(storage.get("ayra_journal_trade_columns_v1")).toBe(guestSaved);
  expect(rows).toEqual(before);
});
it("updates presentation from another tab without touching source data", () => {
  const before = structuredClone(rows); mount(); storage.set("ayra_journal_trade_columns_v1", '["fees"]');
  fireEvent(window, new StorageEvent("storage", { key: "ayra_journal_trade_columns_v1" }));
  expect(screen.getByRole("columnheader", { name: "Комиссия" })).toBeTruthy(); expect(rows).toEqual(before);
});
it("never guesses a currency for a trade whose account is missing", () => {
  mount([{ ...rows[0], accountId: "unknown-account", pnlMoney: 12345, rMultiple: undefined }]);
  expect(screen.getByTestId("trades-table").textContent).not.toContain("12345");
});
