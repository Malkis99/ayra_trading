import { afterEach, describe, expect, it, vi } from "vitest";
import { displayTimeZone, isKnownTimeZone, journalTimeZone } from "./time-zone";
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

// FIX-02: only a zone this runtime supports is ever returned — zone → a known fallback → a known device zone → UTC
describe("displayTimeZone: the fallback chain", () => {
  afterEach(() => { vi.restoreAllMocks(); });
  const deviceIs = (zone: string | undefined) =>
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ timeZone: zone } as Intl.ResolvedDateTimeFormatOptions);

  it.each([
    ["an unknown id", "Venus/Maxwell"],
    ["an empty string", ""],
    ["a padded id", " UTC"],
    ["a number", 42],
    ["null", null],
    ["an object", { zone: "UTC" }],
  ])("skips a damaged fallback (%s) and takes the device zone", (_, fallback) => {
    expect(displayTimeZone("Mars/Olympus_Mons", fallback)).toBe(browserTimeZone());
    expect(isKnownTimeZone(displayTimeZone("Mars/Olympus_Mons", fallback))).toBe(true);
  });

  it("takes UTC when the device zone is damaged too", () => {
    deviceIs("Broken/Device_Zone");
    expect(displayTimeZone("Mars/Olympus_Mons", "Venus/Maxwell")).toBe("UTC");
    expect(displayTimeZone("Mars/Olympus_Mons")).toBe("UTC");
  });

  it("takes UTC when the device reports no zone or throws", () => {
    deviceIs(undefined);
    expect(displayTimeZone("Mars/Olympus_Mons")).toBe("UTC");
    vi.restoreAllMocks();
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementation(() => { throw new Error("no Intl"); });
    expect(displayTimeZone(null)).toBe("UTC");
  });

  it("keeps the order: a known zone first, then a known fallback, then the device", () => {
    deviceIs("Asia/Tbilisi");
    expect(displayTimeZone("America/New_York", "UTC")).toBe("America/New_York");
    expect(displayTimeZone("Mars/Olympus_Mons", "America/New_York")).toBe("America/New_York");
    expect(displayTimeZone("Mars/Olympus_Mons", "Venus/Maxwell")).toBe("Asia/Tbilisi");
  });
});

// FIX-01: a trade's time follows the Journal's own day fallback (UTC), never the device zone
describe("journalTimeZone", () => {
  afterEach(() => { vi.restoreAllMocks(); });
  it("keeps a known profile zone", () => {
    for (const zone of ["UTC", "Asia/Tbilisi", "America/New_York"]) expect(journalTimeZone(zone)).toBe(zone);
  });
  it("reads an unknown or damaged zone as UTC whatever the device zone is", () => {
    vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockReturnValue({ timeZone: "Asia/Tbilisi" } as Intl.ResolvedDateTimeFormatOptions);
    for (const zone of ["Mars/Olympus_Mons", "", null, 42, " UTC"]) expect(journalTimeZone(zone)).toBe("UTC");
  });
});
