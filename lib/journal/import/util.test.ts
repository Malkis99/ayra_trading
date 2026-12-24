import { describe, it, expect } from "vitest";
import {
  findColumn,
  findHeaderRow,
  headerScore,
  timeZoneFromHeaders,
  formatOffset,
  zonedToUtc,
  guessDayFirst,
  cleanInstrument,
  isBlankRow,
  isDateOnly,
  hashString,
} from "./util";

describe("findColumn", () => {
  it("finds a column by exact header key, ignoring brackets, case and punctuation", () => {
    expect(findColumn(["Symbol", "Opening time (UTC+3)", "P/L"], ["symbol"])).toBe(0);
    expect(findColumn(["Symbol", "Opening time (UTC+3)", "P/L"], ["openingtime"])).toBe(1);
    expect(findColumn(["Symbol", "Opening time (UTC+3)", "P/L"], ["p/l"])).toBe(2);
    expect(findColumn(["\uFEFFPrice [USD]"], ["price"])).toBe(0);
  });

  it("prefers an exact match over a prefix match, even when the alias order differs", () => {
    expect(findColumn(["Price", "Price USD"], ["price", "priceusd"])).toBe(0);
    expect(findColumn(["Price USD"], ["priceusd", "price"])).toBe(0);
    expect(findColumn(["Price USD", "Price"], ["priceusd", "price"])).toBe(0);
    // A prefix match earlier in the row must not win over an exact match later in the row.
    expect(findColumn(["Price USD", "Price"], ["price"])).toBe(1);
    expect(findColumn(["Price USD", "Price"], ["price", "priceusd"])).toBe(1);
    expect(findColumn(["Opening time (UTC+3)", "Open"], ["open"])).toBe(1);
  });

  it("falls back to 'starts with' only for aliases of 4+ characters", () => {
    expect(findColumn(["Description", "Volume USD"], ["volume"])).toBe(1);
    expect(findColumn(["Bid", "BuyPrice"], ["buy"])).toBe(-1);
    expect(findColumn(["BuyPrice"], ["buy"])).toBe(-1);
    expect(findColumn(["BuyPrice"], ["buyprice"])).toBe(0);
  });

  it("skips columns that are already used", () => {
    const headers = ["Date", "Close Date", "Date"];
    expect(findColumn(headers, ["date"])).toBe(0);
    expect(findColumn(headers, ["date"], new Set([0]))).toBe(2);
    expect(findColumn(headers, ["close"])).toBe(1);
    expect(findColumn(["Date", "Close Date"], ["date", "closedate"], new Set([0]))).toBe(1);
    expect(findColumn(headers, ["date"], new Set([0, 2]))).toBe(-1);
  });

  it("returns -1 for empty headers, unknown aliases or empty alias list", () => {
    expect(findColumn([], ["date"])).toBe(-1);
    expect(findColumn(["Date"], [])).toBe(-1);
    expect(findColumn(["Date"], ["unknown"])).toBe(-1);
    expect(findColumn(["Date"], [""])).toBe(-1);
    // An empty alias key (e.g. a header that is only "(USD)" after key cleanup) still matches headerKey "".
    expect(findColumn(["(USD)", "Date"], [""])).toBe(0);
  });
});

describe("findHeaderRow", () => {
  const required = [["date"], ["profit"]];

  it("returns the index of the first row with every required group", () => {
    const rows = [
      ["Broker statement"],
      [],
      ["Date", "Symbol", "Profit"],
      ["2026-01-01", "EURUSD", "10"],
    ];
    expect(findHeaderRow(rows, required)).toBe(2);
  });

  it("skips rows with fewer non-empty cells than required groups", () => {
    const rows = [["Date", ""], ["Date", "Profit"]];
    expect(findHeaderRow(rows, required)).toBe(1);
  });

  it("returns -1 when no row has all required groups or the scan limit is reached", () => {
    expect(findHeaderRow([["Date", "Symbol"]], required)).toBe(-1);
    expect(findHeaderRow([], required)).toBe(-1);
    const rows = [["x", "y"], ["Date", "Profit"]];
    expect(findHeaderRow(rows, required, 1)).toBe(-1);
    expect(findHeaderRow(rows, required, 2)).toBe(1);
    expect(findHeaderRow(rows, required, 0)).toBe(-1);
    expect(findHeaderRow([["Date", "Profit"], ["Date", "Profit"]], required, 1)).toBe(0);
  });

  it("scans the first 40 rows by default", () => {
    const preamble = Array(39).fill(["Report"]).map((r: string[]) => [...r]);
    expect(findHeaderRow([...preamble, ["Date", "Profit"]], required)).toBe(39);
    expect(findHeaderRow([...preamble, ["Report"], ["Date", "Profit"]], required)).toBe(-1);
    expect(findHeaderRow([...preamble, ["Report"], ["Date", "Profit"]], required, 41)).toBe(40);
  });

  it("treats a missing or empty row entry as not a header", () => {
    const rows: string[][] = [undefined as unknown as string[], ["", "  "], ["Date", "Profit"]];
    expect(findHeaderRow(rows, required)).toBe(2);
  });
});

describe("headerScore", () => {
  const required = [["date"], ["profit"]];

  it("returns 0 when the header row is not found", () => {
    expect(headerScore([["Date", "Symbol"]], required)).toBe(0);
    expect(headerScore([], required)).toBe(0);
  });

  it("returns 0.6 when optional groups are given but none are found", () => {
    expect(headerScore([["Date", "Profit"]], required, [["symbol"]])).toBe(0.6);
  });

  it("returns full score 1 when no optional groups are given or the optional list is empty", () => {
    expect(headerScore([["Date", "Profit"]], required)).toBe(1);
    expect(headerScore([["Date", "Profit"]], required, [])).toBe(1);
  });

  it("adds 0.4 times the share of optional groups found", () => {
    const optional = [["symbol"], ["volume"], ["commission"]];
    expect(headerScore([["Date", "Profit", "Symbol", "Volume", "Commission"]], required, optional)).toBe(1);
    expect(headerScore([["Date", "Profit", "Symbol", "Volume"]], required, optional)).toBeCloseTo(0.6 + (0.4 * 2) / 3, 12);
    expect(headerScore([["Date", "Profit", "Symbol"]], required, optional)).toBeCloseTo(0.6 + 0.4 / 3, 12);
    expect(headerScore([["Date", "Profit", "Other"]], required, optional)).toBeCloseTo(0.6, 12);
  });

  it("works with one optional group", () => {
    expect(headerScore([["Date", "Profit", "Symbol"]], required, [["symbol"]])).toBe(1);
    expect(headerScore([["Date", "Profit"]], required, [["symbol"]])).toBe(0.6);
  });

  it("finds the header row below preamble rows", () => {
    const rows = [["Report"], ["Date", "Profit", "Symbol"]];
    expect(headerScore(rows, required, [["symbol"]])).toBe(1);
  });
});

describe("timeZoneFromHeaders", () => {
  it("reads UTC/GMT offsets in hours and hours:minutes", () => {
    expect(timeZoneFromHeaders(["Opening time (UTC+3)"])).toBe("UTC+03:00");
    expect(timeZoneFromHeaders(["Date(UTC)"])).toBe("UTC");
    expect(timeZoneFromHeaders(["Time (GMT-5)"])).toBe("UTC-05:00");
    expect(timeZoneFromHeaders(["Time (UTC+05:30)"])).toBe("UTC+05:30");
    expect(timeZoneFromHeaders(["Time (GMT-0330)"])).toBe("UTC-03:30");
    expect(timeZoneFromHeaders(["Time (utc +2)"])).toBe("UTC+02:00");
  });

  it("returns the zone of the first header that has one", () => {
    expect(timeZoneFromHeaders(["Symbol", "Date", "Open (UTC+2)", "Close (UTC+3)"])).toBe("UTC+02:00");
    expect(timeZoneFromHeaders(["Price (USD)", "Time (UTC)"])).toBe("UTC");
  });

  it("returns undefined when no header has a zone or headers are empty", () => {
    expect(timeZoneFromHeaders([])).toBeUndefined();
    expect(timeZoneFromHeaders(["Date", "Open", "Close", "Price (USD)"])).toBeUndefined();
    expect(timeZoneFromHeaders(["UTC+3"])).toBeUndefined();
    expect(timeZoneFromHeaders(["Date (UTC+3:00 extra)"])).toBeUndefined();
  });

  it("handles empty and missing header cells", () => {
    expect(timeZoneFromHeaders(["", null as unknown as string, "Date (UTC+1)"])).toBe("UTC+01:00");
  });

  // Known bug (observed: returns "UTC+00:30"): util.ts:54 uses Math.sign(Number(m[1]) || 1),
  // so "-0" is falsy and becomes +1; "(UTC-0:30)" is read as UTC+00:30 instead of UTC-00:30.
  it.todo("reads a negative zero-hour offset (UTC-0:30) as UTC-00:30");
});

describe("formatOffset", () => {
  it("formats zero, positive and negative offsets", () => {
    expect(formatOffset(0)).toBe("UTC");
    expect(formatOffset(180)).toBe("UTC+03:00");
    expect(formatOffset(-300)).toBe("UTC-05:00");
    expect(formatOffset(330)).toBe("UTC+05:30");
    expect(formatOffset(-210)).toBe("UTC-03:30");
    expect(formatOffset(60)).toBe("UTC+01:00");
    expect(formatOffset(-60)).toBe("UTC-01:00");
    expect(formatOffset(59)).toBe("UTC+00:59");
    expect(formatOffset(-1)).toBe("UTC-00:01");
    expect(formatOffset(780)).toBe("UTC+13:00");
    expect(formatOffset(-720)).toBe("UTC-12:00");
  });

  it("keeps the sign for negative offsets even when minutes are not a multiple of an hour", () => {
    expect(formatOffset(-45)).toBe("UTC-00:45");
    expect(formatOffset(45)).toBe("UTC+00:45");
  });
});

describe("zonedToUtc", () => {
  it("converts UTC and fixed UTC offsets", () => {
    expect(new Date(zonedToUtc(2026, 1, 15, 12, 0, 0, 0, "UTC")).toISOString()).toBe("2026-01-15T12:00:00.000Z");
    expect(new Date(zonedToUtc(2026, 1, 15, 12, 0, 0, 0, "UTC+03:00")).toISOString()).toBe("2026-01-15T09:00:00.000Z");
    expect(new Date(zonedToUtc(2026, 1, 15, 12, 0, 0, 0, "GMT-05:00")).toISOString()).toBe("2026-01-15T17:00:00.000Z");
    expect(new Date(zonedToUtc(2026, 1, 15, 12, 0, 0, 0, "UTC+0530")).toISOString()).toBe("2026-01-15T06:30:00.000Z");
    expect(new Date(zonedToUtc(2026, 1, 15, 0, 0, 0, 0, "UTC")).toISOString()).toBe("2026-01-15T00:00:00.000Z");
  });

  it("uses winter (standard) and summer (daylight) offsets of America/New_York", () => {
    expect(new Date(zonedToUtc(2026, 1, 15, 12, 0, 0, 0, "America/New_York")).toISOString()).toBe("2026-01-15T17:00:00.000Z");
    expect(new Date(zonedToUtc(2026, 7, 15, 12, 0, 0, 0, "America/New_York")).toISOString()).toBe("2026-07-15T16:00:00.000Z");
  });

  it("uses winter (standard) and summer (daylight) offsets of Europe/Berlin", () => {
    expect(new Date(zonedToUtc(2026, 1, 15, 12, 0, 0, 0, "Europe/Berlin")).toISOString()).toBe("2026-01-15T11:00:00.000Z");
    expect(new Date(zonedToUtc(2026, 7, 15, 12, 0, 0, 0, "Europe/Berlin")).toISOString()).toBe("2026-07-15T10:00:00.000Z");
  });

  it("keeps minutes, seconds and milliseconds and crosses the day boundary", () => {
    expect(new Date(zonedToUtc(2026, 1, 15, 0, 30, 15, 250, "America/New_York")).toISOString()).toBe("2026-01-15T05:30:15.250Z");
    expect(new Date(zonedToUtc(2026, 7, 15, 23, 45, 0, 0, "Europe/Berlin")).toISOString()).toBe("2026-07-15T21:45:00.000Z");
    expect(new Date(zonedToUtc(2025, 12, 31, 23, 30, 0, 0, "UTC+02:00")).toISOString()).toBe("2025-12-31T21:30:00.000Z");
    expect(new Date(zonedToUtc(2026, 1, 1, 0, 30, 0, 0, "UTC+02:00")).toISOString()).toBe("2025-12-31T22:30:00.000Z");
  });

  it("handles wall-clock times around the DST switches of America/New_York", () => {
    // 2026-11-01 02:00 local clocks go back to 01:00; 01:30 happens twice and the first (EDT) instant is used.
    expect(new Date(zonedToUtc(2026, 11, 1, 1, 30, 0, 0, "America/New_York")).toISOString()).toBe("2026-11-01T05:30:00.000Z");
    // 01:59 EST (before the spring jump) and 03:00 EDT (after the jump).
    expect(new Date(zonedToUtc(2026, 3, 8, 1, 59, 0, 0, "America/New_York")).toISOString()).toBe("2026-03-08T06:59:00.000Z");
    expect(new Date(zonedToUtc(2026, 3, 8, 3, 0, 0, 0, "America/New_York")).toISOString()).toBe("2026-03-08T07:00:00.000Z");
  });

  // Observed: zonedToUtc(2026, 3, 8, 2, 30, 0, 0, "America/New_York") returns 2026-03-08T06:30:00.000Z,
  // which is 01:30 EST: the non-existent wall time 02:30 is mapped backwards to 01:30 instead of forward
  // to 03:30 EDT (07:30Z). The two-step offset search in util.ts:151-155 picks the EDT offset after
  // the jump and subtracts it from the pre-jump wall clock. (Derived from the code, not run: for
  // Europe/Berlin 02:30 on 2026-03-29 the same search ends at 2026-03-29T01:30:00.000Z = 03:30 CEST,
  // i.e. it shifts forward there, unlike New York.)
  it.todo("maps a non-existent spring-forward wall time (America/New_York 2026-03-08 02:30) forward to 03:30 EDT");

  it("handles the DST switch days of Europe/Berlin", () => {
    // 2026-03-29 02:00 local clocks jump to 03:00.
    expect(new Date(zonedToUtc(2026, 3, 29, 1, 30, 0, 0, "Europe/Berlin")).toISOString()).toBe("2026-03-29T00:30:00.000Z");
    expect(new Date(zonedToUtc(2026, 3, 29, 3, 30, 0, 0, "Europe/Berlin")).toISOString()).toBe("2026-03-29T01:30:00.000Z");
    // 2026-10-25 03:00 local clocks go back to 02:00.
    expect(new Date(zonedToUtc(2026, 10, 25, 1, 30, 0, 0, "Europe/Berlin")).toISOString()).toBe("2026-10-24T23:30:00.000Z");
  });

  it("falls back to UTC for an unknown zone name", () => {
    expect(new Date(zonedToUtc(2026, 1, 15, 12, 0, 0, 0, "Not/AZone")).toISOString()).toBe("2026-01-15T12:00:00.000Z");
  });
});

describe("guessDayFirst", () => {
  it("returns true when some first number is greater than 12", () => {
    expect(guessDayFirst(["25/01/2026"])).toBe(true);
    expect(guessDayFirst(["01/02/2026", "13/02/2026", "03/04/2026"])).toBe(true);
    expect(guessDayFirst([" 31/12/2026 ", "2026-12-31"])).toBe(true);
    expect(guessDayFirst(["", "  ", "not a date", "13/01/2026 10:30"])).toBe(true);
  });

  it("returns false when some second number is greater than 12", () => {
    expect(guessDayFirst(["01/25/2026"])).toBe(false);
    expect(guessDayFirst(["01/02/2026", "01/13/2026"])).toBe(false);
    expect(guessDayFirst(["13/01/2026", "01/13/2026"])).toBe(false);
  });

  it("returns false for ambiguous or non-slash values", () => {
    expect(guessDayFirst([])).toBe(false);
    expect(guessDayFirst(["01/02/2026", "03/04/2026", "12/12/99"])).toBe(false);
    expect(guessDayFirst(["13.01.2026", "2026-01-13", "13-01-2026"])).toBe(false);
    expect(guessDayFirst(["", "  ", "not a date"])).toBe(false);
  });

  it("reads slashes only and handles missing cells", () => {
    expect(guessDayFirst([null as unknown as string, "25/01/2026"])).toBe(true);
    expect(guessDayFirst(["2026/01/13"])).toBe(false);
    expect(guessDayFirst(["25/01/2026T10:00"])).toBe(true);
  });

  it("looks only at the first 200 values", () => {
    expect(guessDayFirst([...Array(200).fill("01/02/2026"), "25/01/2026"])).toBe(false);
    expect(guessDayFirst([...Array(199).fill("01/02/2026"), "25/01/2026"])).toBe(true);
  });
});

describe("cleanInstrument", () => {
  it("trims, uppercases and removes inner whitespace", () => {
    expect(cleanInstrument(" eurusd ")).toBe("EURUSD");
    expect(cleanInstrument("eur usd")).toBe("EURUSD");
    expect(cleanInstrument("  btc\tusd\n")).toBe("BTCUSD");
    expect(cleanInstrument("eurusd.pro")).toBe("EURUSD.PRO");
    expect(cleanInstrument("es-ecn")).toBe("ES-ECN");
    expect(cleanInstrument("eur/usd")).toBe("EUR/USD");
  });

  it("handles digits, punctuation, Cyrillic and empty input", () => {
    expect(cleanInstrument("6210.s")).toBe("6210.S");
    expect(cleanInstrument("btc/usd")).toBe("BTC/USD");
    expect(cleanInstrument("акции")).toBe("АКЦИИ");
    expect(cleanInstrument("")).toBe("");
    expect(cleanInstrument(null)).toBe("");
    expect(cleanInstrument(undefined)).toBe("");
    expect(cleanInstrument(123)).toBe("123");
  });
});

describe("isBlankRow", () => {
  it("is true for missing, empty and whitespace-only rows", () => {
    expect(isBlankRow(undefined)).toBe(true);
    expect(isBlankRow([])).toBe(true);
    expect(isBlankRow([""])).toBe(true);
    expect(isBlankRow(["", "   ", "\t"])).toBe(true);
    expect(isBlankRow([null as unknown as string, undefined as unknown as string])).toBe(true);
  });

  it("is false when any cell has content", () => {
    expect(isBlankRow(["0"])).toBe(false);
    expect(isBlankRow(["", "value"])).toBe(false);
    expect(isBlankRow(["Total"])).toBe(false);
    expect(isBlankRow(["", " 10.50 ", ""])).toBe(false);
  });
});

describe("isDateOnly", () => {
  it("is true for dates without a time in common formats", () => {
    expect(isDateOnly("10/13/26")).toBe(true);
    expect(isDateOnly("2026-10-13")).toBe(true);
    expect(isDateOnly("13.10.2026")).toBe(true);
    expect(isDateOnly("2026/10/13")).toBe(true);
    expect(isDateOnly("1-2-2026")).toBe(true);
    expect(isDateOnly(" 2026-10-13 ")).toBe(true);
  });

  it("is false when a time or other text is present", () => {
    expect(isDateOnly("2026-10-13 10:30")).toBe(false);
    expect(isDateOnly("2026-10-13T10:30:00")).toBe(false);
    expect(isDateOnly("10/13/26 10:30:00")).toBe(false);
    expect(isDateOnly("20261013")).toBe(false);
    expect(isDateOnly("Date")).toBe(false);
    expect(isDateOnly("")).toBe(false);
    expect(isDateOnly(null)).toBe(false);
    expect(isDateOnly(undefined)).toBe(false);
    expect(isDateOnly("10/13/26 extra")).toBe(false);
    expect(isDateOnly("2026-10")).toBe(false);
  });

  it("accepts mixed separators, as the regex only checks each separator separately", () => {
    expect(isDateOnly("2026-10/13")).toBe(true);
    expect(isDateOnly("13.10/2026")).toBe(true);
  });
});

describe("hashString", () => {
  it("is stable and deterministic for the same input", () => {
    expect(hashString("abc")).toBe(hashString("abc"));
    expect(hashString("eurusd")).toBe(hashString("eurusd"));
    expect(hashString("Торговля")).toBe(hashString("Торговля"));
  });

  it("returns non-empty base36 strings with at most 7 characters", () => {
    for (const s of ["", "a", "abc", "EURUSD eurusd 2026-01-15T12:00:00.000Z", "Торговля", "x".repeat(500)]) {
      const h = hashString(s);
      expect(h).toMatch(/^[0-9a-z]+$/);
      expect(h.length).toBeGreaterThan(0);
      expect(h.length).toBeLessThanOrEqual(7);
    }
  });

  it("differs for different inputs", () => {
    expect(hashString("eurusd")).not.toBe(hashString("EURUSD"));
    expect(hashString("a")).not.toBe(hashString("b"));
    expect(hashString("trade-1")).not.toBe(hashString("trade-2"));
    expect(hashString("")).not.toBe(hashString("a"));
  });

  it("matches known FNV-1a values over UTF-16 code units (standard FNV-1a for ASCII)", () => {
    // 0x811c9dc5 = 2166136261 = "ztntfp" in base36; the ASCII inputs match canonical 32-bit FNV-1a.
    expect(hashString("")).toBe("ztntfp");
    expect(hashString("a")).toBe("1r9wi7g");
    expect(hashString("abc")).toBe("7aigaz");
    expect(hashString("foobar")).toBe("1h5yxyg");
    // Non-ASCII input: util.ts:346 hashes UTF-16 code units via charCodeAt, not UTF-8 bytes, so the
    // Cyrillic value is JS-specific and fixed here as a snapshot. All-ASCII values are canonical FNV-1a.
    expect(hashString("eurusd")).toBe("ei3iqp");
    expect(hashString("EURUSD")).toBe("1thcowx");
    expect(hashString("Торговля")).toBe("1h51wpu");
  });
});
