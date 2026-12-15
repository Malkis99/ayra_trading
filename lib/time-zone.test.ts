import { afterEach, describe, expect, it, vi } from "vitest";
import { displayTimeZone, isKnownTimeZone } from "./time-zone";
import { browserTimeZone } from "./timezones";

describe("isKnownTimeZone", () => {
  afterEach(() => { vi.restoreAllMocks(); });

  it.each(["UTC", "Asia/Tbilisi", "America/New_York", "Europe/London"])("accepts the known zone %s", (zone) => {
    expect(isKnownTimeZone(zone)).toBe(true);
  });

  it.each([
    ["an unknown IANA id", "Mars/Olympus_Mons"],
    ["an empty string", ""],
    ["padding", " UTC"],
    ["a trailing space", "Asia/Tbilisi "],
    ["a number", 4],
    ["null", null],
    ["undefined", undefined],
    ["an object", { zone: "UTC" }],
    ["an array", ["UTC"]],
    ["a boolean", true],
  ])("rejects %s", (_, zone) => {
    expect(isKnownTimeZone(zone)).toBe(false);
  });

  it("checks each id once (cached)", () => {
    const spy = vi.spyOn(Intl, "DateTimeFormat");
    expect(isKnownTimeZone("Pacific/Chatham")).toBe(true);
    expect(isKnownTimeZone("Pacific/Chatham")).toBe(true);
    expect(isKnownTimeZone("Venus/Maxwell")).toBe(false);
    expect(isKnownTimeZone("Venus/Maxwell")).toBe(false);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("keeps the cache bounded and still answers correctly after a flood of damaged ids", () => {
    for (let i = 0; i < 500; i++) expect(isKnownTimeZone(`Broken/Zone_${i}`)).toBe(false);
    expect(isKnownTimeZone("Asia/Tbilisi")).toBe(true);
  });
});

describe("displayTimeZone", () => {
  it("returns a known zone unchanged", () => {
    for (const zone of ["UTC", "Asia/Tbilisi", "America/New_York"]) expect(displayTimeZone(zone)).toBe(zone);
  });

  it("falls back to the device zone for an unknown or damaged value", () => {
    for (const zone of ["Mars/Olympus_Mons", "", null, undefined, 7, {}, " UTC"]) expect(displayTimeZone(zone)).toBe(browserTimeZone());
  });

  it("uses the given fallback (a server-rendered first paint)", () => {
    expect(displayTimeZone("Mars/Olympus_Mons", "UTC")).toBe("UTC");
    expect(displayTimeZone("Asia/Tbilisi", "UTC")).toBe("Asia/Tbilisi");
  });

  it("gives a zone Intl formats with, never a RangeError", () => {
    const at = new Date("2026-03-29T00:30:00Z");
    for (const zone of ["Mars/Olympus_Mons", "", null, "Asia/Tbilisi"]) {
      expect(() => new Intl.DateTimeFormat("ru", { timeZone: displayTimeZone(zone), hour: "2-digit", minute: "2-digit" }).format(at)).not.toThrow();
    }
  });
});
