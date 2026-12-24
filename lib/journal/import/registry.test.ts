import { describe, it, expect } from "vitest";
import { detectFormat, formatMismatch, tableFor } from "./registry";
import { mt4Parser } from "./parsers/mt4";
import type { RawTable } from "./types";

const mt4 = mt4Parser;
const csv = (rows: string[][]): RawTable => ({ kind: "csv", rows });
const json = (payload: unknown, rows: string[][] = []): RawTable => ({ kind: "json", rows, json: payload });

describe("registry: format selection (detectFormat)", () => {
  it("registry.test: json that suits no format → null (fallback never picks json)", () => {
    // ayra detect = 0 (invalid payload); every other parser skips json.
    // best = null → fallback: tables.find(t => t.kind !== "json" && rows.length > 1) → none → null.
    const tables: RawTable[] = [json({ app: "not-ayra", trades: [] })];
    expect(detectFormat(tables)).toBeNull();
  });

  it("registry.test: single-row non-json file → null", () => {
    // No parser reaches score >= 0.6 on one row; fallback requires rows.length > 1 → null.
    const tables: RawTable[] = [csv([["only", "one", "row"]])];
    expect(detectFormat(tables)).toBeNull();
  });

  it("registry.test: unmatched non-json multi-row table → universal fallback, score 0", () => {
    // No parser >= 0.6 → fallback picks the first non-json table with > 1 row, parser = universal, score = 0.
    const tables: RawTable[] = [csv([["Foo", "Bar"], ["1", "2"]])];
    const det = detectFormat(tables);
    expect(det).not.toBeNull();
    expect(det!.parser.id).toBe("universal");
    expect(det!.score).toBe(0);
    expect(det!.table).toBe(tables[0]);
  });

  it("registry.test: a real mt4 header is still detected (sanity, not the fallback)", () => {
    // All 6 required + all 4 signature present → score = 0.6 + 0.4 * (4/4) = 1.0 >= 0.6 → mt4.
    const rows: string[][] = [
      ["Ticket", "Open Time", "Type", "Item", "Close Time", "Profit", "Size", "S/L", "T/P", "Swap"],
      ["1001", "2024-03-04 10:15", "buy", "EURUSD", "2024-03-04 14:20", "300", "1", "1.083", "1.089", "-1.5"],
    ];
    const det = detectFormat([csv(rows)]);
    expect(det?.parser.id).toBe("mt4");
    expect(det?.score).toBe(1);
  });
});

describe("registry: missing columns (formatMismatch)", () => {
  // mt4 required first aliases: Ticket, Open Time, Type, Item, Close Time, Profit (6 groups).
  // detect = 0 (no row has all 6), so missing is computed from rows 0..39.

  it("registry.test: keeps the row closest to a full header (fewest missing)", () => {
    // row 0 missing Close Time, Profit (2); row 1 missing Profit (1) → chosen; row 2 missing 3.
    // missing starts as all 6 aliases; shrinks to ["Profit"].
    const rows: string[][] = [
      ["Ticket", "Open Time", "Type", "Item"],
      ["Ticket", "Open Time", "Type", "Item", "Close Time"],
      ["Ticket", "Open Time", "Type"],
    ];
    const r = formatMismatch(mt4, csv(rows));
    expect(r).not.toBeNull();
    expect(r!.missing).toEqual(["Profit"]);
  });

  it("registry.test: header below the first row is still scanned (within the first 40)", () => {
    // row 0 missing 5 → missing = 5 aliases; row 1 missing Profit (1) → chosen.
    const rows: string[][] = [
      ["Ticket", "Only"],
      ["Ticket", "Open Time", "Type", "Item", "Close Time"],
    ];
    const r = formatMismatch(mt4, csv(rows));
    expect(r!.missing).toEqual(["Profit"]);
  });

  it("registry.test: header below the 40th row is not scanned → all required columns reported missing", () => {
    // rows 0..39 have no required column → missing stays all 6 aliases.
    // row 40 (index 40) has 5 of 6 but slice(0, 40) never reaches it.
    const rows: string[][] = [];
    for (let i = 0; i < 40; i++) rows.push(["Foo", "Bar"]);
    rows.push(["Ticket", "Open Time", "Type", "Item", "Close Time"]);
    const r = formatMismatch(mt4, csv(rows));
    expect(r!.missing).toEqual(["Ticket", "Open Time", "Type", "Item", "Close Time", "Profit"]);
  });

  it("registry.test: format whose kind the file is not → empty missing (null-like fit)", () => {
    // mt4 kinds are html/csv; json table → { missing: [] }.
    const r = formatMismatch(mt4, json({ app: "ayra" }));
    expect(r).not.toBeNull();
    expect(r!.missing).toEqual([]);
  });
});

describe("registry: table choice for a manual format (tableFor)", () => {
  // mt4 kinds: html, csv. detect: headerScore → required-only = 0.6, required+signature = 1.0.

  it("registry.test: several suitable tables, the best-scoring one wins", () => {
    // poor: 6 required only → 0.6; best: 6 required + 4 signature → 1.0 > 0.6 → best.
    const poor = csv([["Ticket", "Open Time", "Type", "Item", "Close Time", "Profit"], ["1", "t", "buy", "EURUSD", "c", "300"]]);
    const best = csv([["Ticket", "Open Time", "Type", "Item", "Close Time", "Profit", "Size", "S/L", "T/P", "Swap"], ["1", "t", "buy", "EURUSD", "c", "300", "1", "s", "t", "-1"]]);
    const t = tableFor(mt4, [poor, best]);
    expect(t).toBe(best);
  });

  it("registry.test: equal score → the first table wins", () => {
    // both 0.6; strict ">" keeps the first (a).
    const a = csv([["Ticket", "Open Time", "Type", "Item", "Close Time", "Profit"], ["1", "t", "buy", "EURUSD", "c", "300"]]);
    const b = csv([["Ticket", "Open Time", "Type", "Item", "Close Time", "Profit"], ["1", "t", "buy", "EURUSD", "c", "300"]]);
    const t = tableFor(mt4, [a, b]);
    expect(t).toBe(a);
  });

  it("registry.test: a table whose kind the parser does not read is skipped", () => {
    // json is not in mt4 kinds → skipped; csv scores 0.6 → chosen.
    const js = json({ app: "x" });
    const cs = csv([["Ticket", "Open Time", "Type", "Item", "Close Time", "Profit"], ["1", "t", "buy", "EURUSD", "c", "300"]]);
    const t = tableFor(mt4, [js, cs]);
    expect(t).toBe(cs);
  });

  it("registry.test: no suitable table → null", () => {
    // json not in mt4 kinds → nothing scored → best stays null.
    const t = tableFor(mt4, [json({ app: "x" })]);
    expect(t).toBeNull();
  });
});
