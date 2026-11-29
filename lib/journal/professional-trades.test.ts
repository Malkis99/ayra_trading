import { describe, expect, it } from "vitest";
import { columnNumber, defaultRiskPercent, DEFAULT_COLUMNS, parseColumns, plannedRR, professionalTradeDays, realizedR } from "./professional-trades";
import type { Account, Trade } from "./types";
import { encodeEntry, decodeRow } from "./cloud/records";
import { tradesToJson } from "./export";
import { ayraParser } from "./import/parsers/ayra";
import { buildTrade } from "./import/normalize";

const account: Account = { id: "usd", name: "USD", currency: "USD", type: "personal", platform: "manual", startBalance: 10000, createdAt: "2026-01-01T00:00:00Z" };
const trade = (id: string, extra: Partial<Trade> = {}): Trade => ({ id, accountId: "usd", instrument: "EURUSD", direction: "long", status: "closed", openedAt: "2026-11-28T09:00:00Z", createdAt: "2026-11-28T09:00:00Z", updatedAt: "2026-11-28T09:00:00Z", schemaVersion: 6, result: "win", emotions: [], mistakes: [], source: "manual", verification: "unverified", ...extra });
describe("professional trade projection", () => {
  it("keeps defaults, supports an empty extra selection and rejects corrupt preferences", () => {
    expect(parseColumns(null)).toEqual(DEFAULT_COLUMNS); expect(parseColumns("broken")).toEqual(DEFAULT_COLUMNS);
    expect(parseColumns("[]")).toEqual(["result"]); expect(parseColumns('["fees","fees","untrusted","actions"]')).toEqual(["result", "fees"]);
  });
  it.each([[250, 100, 2.5], [-100, 100, -1], [50, 100, .5], [0, 100, 0]])("net %s / initial risk %s = %s without deducting fees", (pnl, risk, expected) => expect(realizedR(pnl, risk)).toBe(expected));
  it.each([undefined, null, 0, -100, Infinity, NaN])("cannot divide by unconfirmed/invalid risk %s", risk => expect(realizedR(250, risk)).toBeNull());
  it("does not infer a risk base from an account or prop balance", () => {
    expect(defaultRiskPercent()).toBe(1); expect(defaultRiskPercent({ type: "percent", value: .5 })).toBe(.5);
    expect(defaultRiskPercent({ type: "percent", value: 2 })).toBe(1); expect(defaultRiskPercent({ type: "r", value: .5 })).toBe(1);
    expect(defaultRiskPercent({ type: "percent", value: 0 })).toBe(0);
    expect(realizedR(250, undefined)).toBeNull();
  });
  it("distinguishes stored R and level RR, validates direction and never invents missing numbers", () => {
    const row = trade("a", { entryPrice: 100, stopLoss: 95, takeProfit: 115, rMultiple: -1, riskPercent: 0, fees: 0 });
    expect(plannedRR(row)).toBe(3); expect(columnNumber(row, "realizedR")).toBe(-1);
    expect(plannedRR({ ...row, takeProfit: 100 })).toBe(0);
    expect(columnNumber(row, "fees")).toBe(0); expect(columnNumber(row, "riskPercent")).toBe(0);
    expect(plannedRR({ ...row, stopLoss: 105 })).toBeNull(); expect(plannedRR({ ...row, takeProfit: undefined })).toBeNull();
    expect(plannedRR({ direction: "short", entryPrice: 100, stopLoss: 105, takeProfit: 85 })).toBe(3);
    expect(columnNumber({ ...row, status: "open" }, "realizedR")).toBeNull(); expect(columnNumber(row, "riskAmount")).toBeNull();
  });
  it("sorts numerically within each day, separates currencies, puts unknowns last and never mutates records", () => {
    const rows = [trade("ten", { fees: 10 }), trade("two", { fees: 2 }), trade("zero", { fees: 0 }), trade("eur", { accountId: "eur", fees: 999 }), trade("missing"), trade("old", { openedAt: "2026-11-27T09:00:00Z", fees: 1 })];
    const before = JSON.stringify(rows), accounts = [account, { ...account, id: "eur", currency: "EUR" as const }];
    const result = professionalTradeDays(rows, "UTC", "fees", "asc", "R", accounts);
    expect(result[0].trades.map(row => row.id)).toEqual(["eur", "zero", "two", "ten", "missing"]);
    expect(result[1].trades.map(row => row.id)).toEqual(["old"]); expect(JSON.stringify(rows)).toBe(before);
  });
  it("retains existing riskPercent in the unchanged cloud JSON contract", () => {
    const row = trade("risk", { riskPercent: .5, riskAmount: 100, pnlMoney: 250, rMultiple: 2.5 });
    const encoded = encodeEntry({ table: "journal_trades", id: row.id, record: { ...row } }, null, new Date("2026-11-28T12:00:00Z"));
    expect(encoded.ok).toBe(true);
    if (encoded.ok) expect(decodeRow("journal_trades", { ...encoded.row, updated_at: row.updatedAt })).toMatchObject({ ok: true, entry: { record: { riskPercent: .5, riskAmount: 100, rMultiple: 2.5 } } });
  });
  it("round-trips percent, money risk, net P&L, fees and manual R through existing AYRA JSON", () => {
    const row = trade("exported", { riskPercent: .5, riskAmount: 100, pnlMoney: 250, fees: 10, rMultiple: 7 });
    const json = JSON.parse(tradesToJson([row], { accounts: [account], strategies: [], notes: [] }, true, new Date("2026-11-28T12:00:00Z")));
    const parsed = ayraParser.parse({ kind: "json", json, rows: [] }, { timeZone: "UTC" });
    expect(parsed.errors).toEqual([]);
    const restored = buildTrade(parsed.trades[0], { formatId: "ayra", accountId: "usd", batchId: "roundtrip", rMode: "none", nowIso: "2026-11-29T12:00:00Z" }, 0);
    expect(restored).toMatchObject({ riskPercent: .5, riskAmount: 100, pnlMoney: 250, fees: 10, rMultiple: 7 });
  });
});
