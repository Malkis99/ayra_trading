import { describe, expect, it } from "vitest";
import { editorInstant, editorTime } from "./editor-time";
import { civilDateTime, parseCivilDateTime, validTimePart } from "@/lib/date-time-input";
import { validEditorNumber } from "./editor-number";

describe("J2.1.1 civil time and persisted instants", () => {
  it("keeps source seconds and the second DST-fold occurrence when unchanged", () => {
    const original = "2026-11-01T06:30:12.345Z";
    expect(editorTime(original, "America/New_York")).toBe("2026-11-01T01:30");
    expect(editorInstant("2026-11-01T01:30", original, "America/New_York")).toEqual({ iso: original });
    expect(editorInstant("2026-11-01T01:35", original, "America/New_York")).toEqual({ iso: "2026-11-01T06:35:00Z" });
  });
  it("rejects a DST gap and a new ambiguous fold instead of shifting an hour", () => {
    expect(editorInstant("2026-03-08T02:30", undefined, "America/New_York")).toEqual({ error: "nonexistentTime" });
    expect(editorInstant("2026-11-01T01:30", undefined, "America/New_York")).toEqual({ error: "ambiguousTime" });
    expect(editorInstant("2026-10-25T01:30", undefined, "Europe/London")).toEqual({ error: "ambiguousTime" });
  });
  it("round-trips device zones and midnight without changing the original instant", () => {
    const iso = "2026-11-20T23:59:58.123Z";
    for (const zone of ["UTC", "Asia/Tbilisi", "America/New_York", "Europe/London", "Pacific/Auckland"]) {
      expect(editorInstant(editorTime(iso, zone), iso, zone)).toEqual({ iso });
    }
    expect(editorInstant("2026-11-21T00:01", undefined, "Asia/Tbilisi")).toEqual({ iso: "2026-11-20T20:01:00Z" });
  });
  it.each(["2026-02-30T12:00", "2026-11-20T24:00", "2026-11-20T12:60", "garbage", "2026-11-20T09:00junk", ""]) ("rejects invalid civil fields: %s", value => {
    expect(parseCivilDateTime(value)).toBeNull(); expect(editorInstant(value, undefined, "UTC").error).toBe("invalidDate");
  });
  it("accepts leap dates and incremental digits without clamping", () => {
    expect(civilDateTime(parseCivilDateTime("2024-02-29T09:05")!)).toBe("2024-02-29T09:05");
    expect(validTimePart("9", "h")).toBe(true); expect(validTimePart("", "h")).toBe(false);
    expect(validTimePart("24", "h")).toBe(false); expect(validTimePart("60", "m")).toBe(false);
  });
  it("validates numbers without rounding, invented zero or trailing garbage", () => {
    for (const raw of ["", "0", "-125,3456789", "1,234.56", "1.234,56", "0.000000001", "1e-9", "-1.25e+3"]) expect(validEditorNumber(raw)).toBe(true);
    for (const raw of ["abc", "12oops", "Infinity", "1,2,3", "0x10", "1e309", "1e", "1e-9junk"]) expect(validEditorNumber(raw)).toBe(false);
  });
});
