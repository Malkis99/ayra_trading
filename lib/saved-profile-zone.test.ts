import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppStorage } from "@/lib/storage";
import { savedProfileTimezone } from "./saved-profile-zone";

// DATA INTEGRITY FIX-01: the saved zone is checked as stored, before any normalization. Damage refuses (null), never
// «UTC»; only a compatible old profile without the field takes the existing fallback (migrateState's).
const KEY = "ayra_demo_v1";
const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const store = (game: unknown) => localStorage.setItem(KEY, typeof game === "string" ? game : JSON.stringify(game));
beforeEach(() => { localStorage.clear(); AppStorage.setUserId(null); });
afterEach(() => { AppStorage.setUserId(null); });

describe("savedProfileTimezone: the raw saved value decides", () => {
  it("a valid IANA zone is returned as saved", () => {
    store({ profile: { timezone: "Asia/Tbilisi" } });
    expect(savedProfileTimezone()).toBe("Asia/Tbilisi");
    store({ profile: { timezone: "UTC" } });
    expect(savedProfileTimezone()).toBe("UTC");
  });

  it("an old profile without the field takes the existing fallback: the legacy zone, else the device zone", () => {
    store({ name: "Trader" });
    expect(savedProfileTimezone()).toBe(deviceZone);
    store({ profile: { minorMode: false } });
    expect(savedProfileTimezone()).toBe(deviceZone);
    store({ timezone: "America/New_York" });
    expect(savedProfileTimezone()).toBe("America/New_York");
    store({ profile: {}, timezone: "Europe/Berlin" });
    expect(savedProfileTimezone()).toBe("Europe/Berlin");
  });

  for (const [name, zone] of [
    ["a number", 3], ["a boolean", true], ["an array", ["UTC"]], ["an object", { id: "UTC" }], ["null", null],
    ["an empty string", ""], ["an unknown zone", "Mars/Olympus_Mons"], ["a padded zone", " UTC"],
  ] as const) {
    it(`a saved zone that is ${name} is refused (null), not turned into UTC`, () => {
      store({ profile: { timezone: zone } });
      expect(savedProfileTimezone()).toBeNull();
    });
    it(`a legacy top-level zone that is ${name} (old profile) is refused too`, () => {
      store({ timezone: zone });
      expect(savedProfileTimezone()).toBeNull();
    });
  }

  for (const [name, profile] of [["a string", "UTC"], ["an array", []], ["null", null], ["a number", 1]] as const) {
    it(`a damaged profile (${name}) is refused`, () => {
      store({ profile });
      expect(savedProfileTimezone()).toBeNull();
    });
  }

  for (const [name, raw] of [["no saved game", undefined], ["broken JSON", "{\"profile\":"], ["a JSON array", "[]"], ["JSON null", "null"], ["a JSON string", "\"UTC\""]] as const) {
    it(`${name} is refused`, () => {
      if (raw !== undefined) store(raw);
      expect(savedProfileTimezone()).toBeNull();
    });
  }

  it("reading never changes the stored JSON", () => {
    const raw = JSON.stringify({ profile: { timezone: 7 }, xp: 10 });
    store(raw);
    savedProfileTimezone();
    expect(localStorage.getItem(KEY)).toBe(raw);
  });
});
