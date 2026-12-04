import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppStorage } from "./index";
import { profileScrollStorage } from "./profile-scroll";
import { profileScrollKey } from "@/lib/profile-scroll";

beforeEach(() => { sessionStorage.clear(); vi.spyOn(AppStorage, "getActiveSpaceId").mockReturnValue("guest"); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("tab-local Profile scroll repository", () => {
  it("retains existing keys, reload positions and known zero without changing product storage", () => {
    const localBefore = { ...localStorage };
    const key = profileScrollKey("guest", "stats", true);
    sessionStorage.setItem(key, "600");
    expect(profileScrollStorage.read("guest", "stats", true)).toBe(600);
    profileScrollStorage.write("guest", "stats", true, 0);
    expect(sessionStorage.getItem(key)).toBe("0");
    expect(profileScrollStorage.read("guest", "stats", true)).toBe(0);
    expect({ ...localStorage }).toEqual(localBefore);
  });
  it("isolates tabs, modes and owners and rejects stale-owner reads/writes", () => {
    profileScrollStorage.write("guest", "stats", true, 600);
    expect(profileScrollStorage.read("guest", "coins", true)).toBe(0);
    expect(profileScrollStorage.read("guest", "stats", false)).toBe(0);
    vi.mocked(AppStorage.getActiveSpaceId).mockReturnValue("account:A");
    expect(profileScrollStorage.read("guest", "stats", true)).toBe(0);
    profileScrollStorage.write("guest", "stats", true, 12);
    profileScrollStorage.write("account:A", "stats", true, 100);
    expect(sessionStorage.getItem(profileScrollKey("guest", "stats", true))).toBe("600");
    expect(profileScrollStorage.read("account:A", "stats", true)).toBe(100);
    vi.mocked(AppStorage.getActiveSpaceId).mockReturnValue("account:B");
    expect(profileScrollStorage.read("account:B", "stats", true)).toBe(0);
  });
  it.each([NaN, Infinity, -1])("rejects invalid position %s", position => {
    profileScrollStorage.write("guest", "stats", true, position);
    expect(sessionStorage.length).toBe(0);
  });
  it("remains safe when storage is restricted", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    expect(profileScrollStorage.read("guest", "stats", true)).toBe(0);
    expect(() => profileScrollStorage.write("guest", "stats", true, 600)).not.toThrow();
  });
  it("does not access browser storage on the server", () => {
    vi.stubGlobal("window", undefined);
    expect(profileScrollStorage.read("guest", "stats", true)).toBe(0);
    expect(() => profileScrollStorage.write("guest", "stats", true, 600)).not.toThrow();
  });
});
