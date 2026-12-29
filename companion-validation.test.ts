// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { AppStorage } from "@/lib/storage";
import {
  companionStorage,
  saveTradeDraft,
  COMPANION_SYNC_KEY,
  TRADE_DRAFT_KEY,
} from "@/lib/storage/companion";
import { normalizeCompanion, normalizeState } from "@/lib/companion/model";
import { normalizeDesk } from "@/lib/companion/desk";

describe("normalizeCompanion: spot rejects arrays and scalars", () => {
  it("spot: [] → null", () => {
    expect(normalizeCompanion({ spot: [] }).spot).toBeNull();
  });
  it("spot: [0.2, 0.4] → null", () => {
    expect(normalizeCompanion({ spot: [0.2, 0.4] }).spot).toBeNull();
  });
  it("spot: string → null", () => {
    expect(normalizeCompanion({ spot: "angle" }).spot).toBeNull();
  });
  it("spot object is clamped and numbers preserved", () => {
    expect(normalizeCompanion({ spot: { x: 0.2, y: 5 } }).spot).toEqual({ x: 0.2, y: 1 });
  });
});

describe("normalizeState: arrays ignored, non-finite dropped", () => {
  it("later: [] → {}", () => {
    expect(normalizeState({ later: [] }).later).toEqual({});
  });
  it("later: [5, 10] → {}", () => {
    expect(normalizeState({ later: [5, 10] }).later).toEqual({});
  });
  it("said: [1] → {}", () => {
    expect(normalizeState({ said: [1] }).said).toEqual({});
  });
  it("later keeps finite numbers, drops NaN/Infinity/strings", () => {
    expect(normalizeState({ later: { a: 5, b: NaN, c: "7" } }).later).toEqual({ a: 5 });
  });
});

describe("normalizeDesk: dedupe alarms and day entries by id", () => {
  it("alarms keep the first occurrence of an id", () => {
    const desk = normalizeDesk({
      alarms: [
        { id: "a1", at: "10:00", on: true },
        { id: "a1", at: "11:00", on: true },
      ],
    });
    expect(desk.alarms).toEqual([
      { id: "a1", at: "10:00", label: "", days: [], on: true, made: 0, last: "" },
    ]);
  });
  it("day entries keep the first occurrence of an id", () => {
    const desk = normalizeDesk({
      days: {
        "2026-12-23": [
          { id: "e1", kind: "plan", text: "first", at: "", done: false },
          { id: "e1", kind: "plan", text: "second", at: "", done: false },
        ],
      },
    });
    expect(desk.days["2026-12-23"]).toEqual([
      { id: "e1", kind: "plan", text: "first", at: "", done: false },
    ]);
  });
});

describe("companion storage: JSON.stringify never throws", () => {
  const owner = AppStorage.getActiveSpaceId();

  beforeEach(() => localStorage.clear());

  it("writeSync with a cyclic object returns false and stores nothing", () => {
    const c: Record<string, unknown> = {};
    c.self = c;
    expect(companionStorage.writeSync(owner, c)).toBe(false);
    expect(AppStorage.getItem(COMPANION_SYNC_KEY)).toBeNull();
  });

  it("saveTradeDraft with a cyclic object returns failed and stores nothing", () => {
    const c: Record<string, unknown> = {};
    c.self = c;
    expect(saveTradeDraft(owner, c)).toBe("failed");
    expect(AppStorage.getItem(TRADE_DRAFT_KEY)).toBeNull();
  });

  it("saveTradeDraft overwrites broken JSON draft with saved", () => {
    AppStorage.setItem(TRADE_DRAFT_KEY, "{broken");
    expect(saveTradeDraft(owner, { instrument: "EURUSD" })).toBe("saved");
    expect(JSON.parse(AppStorage.getItem(TRADE_DRAFT_KEY)!)).toEqual({ instrument: "EURUSD" });
  });

  it("saveTradeDraft overwrites an array draft with saved", () => {
    AppStorage.setItem(TRADE_DRAFT_KEY, "[]");
    expect(saveTradeDraft(owner, { instrument: "EURUSD" })).toBe("saved");
    expect(JSON.parse(AppStorage.getItem(TRADE_DRAFT_KEY)!)).toEqual({ instrument: "EURUSD" });
  });

  it("saveTradeDraft keeps a valid object draft unchanged", () => {
    AppStorage.setItem(TRADE_DRAFT_KEY, '{"instrument":"XAUUSD"}');
    expect(saveTradeDraft(owner, { instrument: "EURUSD" })).toBe("kept");
    expect(AppStorage.getItem(TRADE_DRAFT_KEY)).toBe('{"instrument":"XAUUSD"}');
  });
});
