import { describe, expect, it } from "vitest";
import { columnPreferences, DEFAULT_COLUMN_ORDER, DEFAULT_COLUMNS, EXTRA_COLUMNS, mistakeCountText, moveVisibleColumn } from "./professional-trades";

describe("J2.1.2 column compatibility and mistake labels", () => {
  it("uses the exact new defaults without a duplicate result/R column", () => {
    expect(DEFAULT_COLUMN_ORDER).toEqual(["actions", "date", "account", "instrument", "direction", "pnl", "fees", "returnPercent", "riskPercent", "realizedR", "outcome", "session", "strategy", "rules", "mistakes"]);
    expect(columnPreferences(null).visible).toEqual(DEFAULT_COLUMNS);
    expect(DEFAULT_COLUMNS).not.toContain("result");
  });
  it("keeps old saved visibility and actual legacy order without rewriting storage", () => {
    const raw = '["fees","strategy"]';
    const prefs = columnPreferences(raw);
    expect(prefs.visible).toEqual(["result", "strategy", "fees"]);
    expect(prefs.order.filter(key => ["actions", "date", "instrument", "direction", "account"].includes(key) || prefs.visible.includes(key as typeof EXTRA_COLUMNS[number]))).toEqual(["actions", "date", "instrument", "direction", "result", "strategy", "account", "fees"]);
    expect(raw).toBe('["fees","strategy"]');
  });
  it("round-trips custom visibility/order including non-default columns", () => {
    const prefs = columnPreferences(JSON.stringify({ version: 2, visible: ["process", "plannedRR"], order: ["actions", "instrument", "date", "account", "direction", "plannedRR", "process", "unknown", "process"] }));
    expect(prefs.visible).toEqual(["process", "plannedRR"]);
    expect(prefs.order.slice(0, 7)).toEqual(["actions", "instrument", "date", "account", "direction", "plannedRR", "process"]);
    expect(new Set(prefs.order).size).toBe(prefs.order.length);
    expect(prefs.order).toContain("riskAmount");
  });
  it("moves across hidden columns without moving their slots or the action control", () => {
    expect(moveVisibleColumn(["actions", "date", "process", "account"], ["actions", "date", "account"], "account", -1)).toEqual(["actions", "account", "process", "date"]);
    expect(moveVisibleColumn(["actions", "date"], ["actions", "date"], "date", -1)).toEqual(["actions", "date"]);
  });
  it.each([[1,"1 ошибка"],[2,"2 ошибки"],[5,"5 ошибок"],[11,"11 ошибок"],[21,"21 ошибка"],[22,"22 ошибки"]])("declines %i in RU", (n, expected) => expect(mistakeCountText(n, "{count} ошибка|{count} ошибки|{count} ошибок", "ru")).toBe(expected));
  it("uses EN singular/plural", () => { expect(mistakeCountText(1,"{count} mistake|{count} mistakes|{count} mistakes","en")).toBe("1 mistake"); expect(mistakeCountText(5,"{count} mistake|{count} mistakes|{count} mistakes","en")).toBe("5 mistakes"); });
});
