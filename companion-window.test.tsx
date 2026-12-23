// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { AppStorage } from "@/lib/storage";
import { COMPANION_DESK_KEY, companionStorage, parseCompanionDesk } from "@/lib/storage/companion";
import { addEntry, ALARM_LIMIT, changeEntry, count, EMPTY_DESK, ENTRIES_A_DAY, lotsFor, normalizeDesk, readEntry, tick, type CompanionDesk } from "@/lib/companion/desk";
import { ACCENTS, DEFAULT_COMPANION, DEFAULT_WINDOW, EMPTY_STATE, normalizeCompanion, normalizeWindow, PAGES } from "@/lib/companion/model";
import { candidates, pickNudge, setMute, type NudgeFacts } from "@/lib/companion/nudges";
import { partOf, PLACE_IDS, PLACES, tourOf } from "@/lib/companion/places";
import { armTo, bodyAt, bubbleAt, overlap, pointAt, standBy, type Box } from "@/lib/companion/walk";
import { spanText, windowEn, windowRu } from "@/lib/companion/window-messages";
import { alongAt, edgeOf, nearestEdge } from "@/components/companion/screen";
import { Companion } from "@/components/companion/Companion";
import { onCompanionAsk, openCompanion, showPlaces } from "@/components/companion/ui-event";

const DAY = "2026-12-23", NOW = Date.UTC(2026, 11, 23, 12);
beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("the calculator", () => {
  it.each([
    ["2+2*2", "6"], ["200+10%", "220"], ["200-10%", "180"], ["50%", "0.5"], ["10%*200", "20"], ["(1250+30%)*2", "2 500.6"], ["1,5×2", "3"], ["2^10", "1 024"], ["-3+5", "2"], ["10÷4", "2.5"], ["7−9", "-2"], ["1000000/3", "333 333.33333333"], ["0.1+0.2", "0.3"], ["2^-1", "0.5"], ["-2^2", "-4"],
  ])("%s is %s", (text, out) => expect(count(text)).toBe(out));
  it("answers nothing to broken or unsafe input", () => {
    for (const bad of ["", "2+", "(2", "1/0", "alert(1)", "2**3**", "9^99", "constructor", "1..2", ")(", "2".repeat(201)]) expect(count(bad), bad).toBe("");
  });
});

describe("risk and lots", () => {
  it("rounds the lots down, so the loss is never above the chosen risk", () => {
    const out = lotsFor({ risk: 300, entry: 2650, stop: 2645.5, target: 2662, value: 100 })!;
    expect(out.lots).toBe(0.66);
    expect(out.loss).toBeLessThanOrEqual(300);
    expect(out).toMatchObject({ long: true, targetWrong: false });
    expect(out.rr).toBeCloseTo(2.667, 2);
  });
  it("knows a sale, a wrong side of the target, a risk that is too small and missing numbers", () => {
    expect(lotsFor({ risk: 100, entry: 1.1, stop: 1.105, target: 1.09, value: 100_000 })).toMatchObject({ long: false, lots: 0.2, targetWrong: false });
    expect(lotsFor({ risk: 100, entry: 10, stop: 9, target: 8, value: 1 })).toMatchObject({ targetWrong: true, rr: null, win: null });
    expect(lotsFor({ risk: 1, entry: 2650, stop: 2600, value: 100 })!.lots).toBe(0);
    for (const q of [{}, { risk: 100, entry: 1, value: 1 }, { risk: 100, entry: 1, stop: 1, value: 1 }, { risk: 0, entry: 1, stop: 2, value: 1 }, { risk: 5, entry: 1, stop: 2 }]) expect(lotsFor(q)).toBeNull();
  });
});

describe("alarms and the timer", () => {
  const f = (minute: number, day = DAY) => ({ now: NOW, day, minute, weekday: 2, madeDay: (made: number) => ({ day: made === 1 ? "2026-12-20" : DAY, minute: made }) });
  const desk = (p: Partial<CompanionDesk["alarms"][number]> = {}): CompanionDesk => ({ ...EMPTY_DESK, alarms: [{ id: "a", at: "12:00", label: "x", days: [], on: true, made: 1, last: "", ...p }] });
  it("rings once at its time, a single one then turns off, a weekly one stays", () => {
    expect(tick(desk(), f(719)).rings).toEqual([]);
    const once = tick(desk(), f(720));
    expect(once.rings).toEqual([{ key: "a", label: "x", at: "12:00", late: false }]);
    expect(once.desk.alarms[0]).toMatchObject({ on: false, last: DAY });
    expect(tick(once.desk, f(721)).rings).toEqual([]); // another tab finds nothing
    const weekly = tick(desk({ days: [2] }), f(720));
    expect(weekly.desk.alarms[0].on).toBe(true);
    expect(tick(weekly.desk, f(725)).rings).toEqual([]);
    expect(tick(desk({ days: [3] }), f(720)).rings).toEqual([]);
  });
  it("says that it was missed instead of ringing hours later, and waits for tomorrow when it was set after its time", () => {
    expect(tick(desk(), f(900)).rings[0].late).toBe(true);
    expect(tick(desk({ made: 800 }), f(900)).rings).toEqual([]);
  });
  it("ends the timer and the five more minutes", () => {
    const d: CompanionDesk = { ...EMPTY_DESK, timer: { kind: "focus", end: NOW, total: 1 }, snooze: { at: NOW, label: "again" } };
    const out = tick(d, f(720));
    expect(out.timer?.kind).toBe("focus");
    expect(out.rings.map((r) => r.label)).toEqual(["again"]);
    expect(out.desk).toMatchObject({ timer: null, snooze: null });
    expect(tick({ ...d, timer: { ...d.timer!, end: NOW + 1 }, snooze: null }, f(720)).desk.timer).not.toBeNull();
  });
});

describe("the saved desk and window", () => {
  it("repairs a damaged record and keeps within its limits", () => {
    expect(normalizeDesk("x")).toEqual(EMPTY_DESK);
    const d = normalizeDesk({ days: { [DAY]: Array.from({ length: 40 }, (_, i) => ({ id: `e${i}`, kind: "note", text: "t" })), bad: [{ id: "a", kind: "plan", text: "t" }] }, alarms: [...Array.from({ length: 30 }, (_, i) => ({ id: `a${i}`, at: "10:00", on: true })), { id: "z", at: "25:00" }], point: { XAUUSD: 100, "<b>": 1, EURUSD: -1 }, timer: { kind: "boom", end: 1, total: 1 }, sums: [1, "1+1 = 2"] });
    expect(Object.keys(d.days)).toEqual([DAY]);
    expect(d.days[DAY]).toHaveLength(ENTRIES_A_DAY);
    expect(d.alarms).toHaveLength(ALARM_LIMIT);
    expect(d).toMatchObject({ point: { XAUUSD: 100 }, timer: null, sums: ["1+1 = 2"] });
  });
  it("reads a time at the start of an entry, sorts by kind and time, ticks and removes", () => {
    expect(readEntry("9.05 London")).toEqual({ at: "09:05", text: "London" });
    expect(readEntry("25:10 x")).toEqual({ at: "", text: "25:10 x" });
    let d = addEntry(EMPTY_DESK, DAY, { id: "b", kind: "plan", text: "b", at: "15:00", done: false });
    d = normalizeDesk(addEntry(addEntry(d, DAY, { id: "n", kind: "note", text: "n", at: "", done: false }), DAY, { id: "a", kind: "plan", text: "a", at: "09:00", done: false }));
    expect(d.days[DAY].map((e) => e.id)).toEqual(["a", "b", "n"]);
    expect(changeEntry(d, DAY, "a", { done: true }).days[DAY][0].done).toBe(true);
    expect(normalizeDesk(changeEntry(normalizeDesk({ days: { [DAY]: [d.days[DAY][0]] } }), DAY, "a", null)).days).toEqual({});
  });
  it("is written to the active space only", () => {
    const owner = AppStorage.getActiveSpaceId();
    expect(companionStorage.updateDesk(owner, (d) => ({ ...d, sums: ["1+1 = 2"] }))).toBe(true);
    expect(companionStorage.updateDesk("someone-else", () => EMPTY_DESK)).toBe(false);
    expect(parseCompanionDesk(companionStorage.readDesk(owner)).sums).toEqual(["1+1 = 2"]);
    expect(Object.keys(localStorage).some((k) => k.endsWith(COMPANION_DESK_KEY))).toBe(true);
  });
  it("keeps every choice of the window valid and never hides all its pages", () => {
    expect(normalizeWindow(null)).toEqual(DEFAULT_WINDOW);
    expect(normalizeWindow({ edge: "middle", along: 7, accent: "red", hide: [...PAGES, "limit", "x"] })).toEqual({ ...DEFAULT_WINDOW, hide: PAGES.filter((p) => p !== "now").concat("limit" as never) });
    // a record saved before the window existed
    expect(normalizeCompanion({ on: true, skin: "owl" })).toMatchObject({ skin: "owl", walk: true, chat: true, spot: null, win: DEFAULT_WINDOW });
  });
  it("has readable white words on every button colour", () => {
    const light = (rgb: string) => rgb.split(" ").map((v) => Number(v) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    for (const [text, button] of Object.values(ACCENTS)) {
      expect(1.05 / (light(button) + 0.05)).toBeGreaterThan(4.5);
      expect((light(text) + 0.05) / (light("23 19 31") + 0.05)).toBeGreaterThan(4.5);
    }
  });
});

describe("own entries as reminders", () => {
  const facts = (p: Partial<NudgeFacts> = {}): NudgeFacts => ({ now: NOW, day: DAY, minute: 720, weekday: 2, trading: true, rest: false, hasPlan: true, unreviewed: 0, questsOpen: 0, limitPct: null, session: null, news: null, ...p });
  const met = { ...EMPTY_STATE, met: true };
  it("speaks at the hour of an entry, also on a quiet day, and about tomorrow in the evening", () => {
    const entries = [{ id: "e", text: "Review", at: "12:00" }, { id: "l", text: "Later", at: "13:00" }];
    expect(candidates(DEFAULT_COMPANION, met, facts({ entries })).map((n) => n.key)).toEqual(["entry:e"]);
    expect(pickNudge(DEFAULT_COMPANION, setMute(met, DAY, true), facts({ entries }))?.actions).toEqual(["tick", "later"]);
    const tomorrow = { n: 2, text: "London" };
    expect(candidates(DEFAULT_COMPANION, met, facts({ tomorrow }))).toEqual([]);
    expect(pickNudge(DEFAULT_COMPANION, met, facts({ tomorrow, minute: 1200 }))?.id).toBe("tomorrow");
  });
});

describe("walks and pointing", () => {
  const size = { w: 76, h: 91 }, screen: Box = { left: 6, top: 62, right: 1434, bottom: 890 };
  it("moves straight on the ground, in an arc through the air, and ends exactly at the place", () => {
    const a = { x: 0, y: 500 }, b = { x: 200, y: 500 };
    expect(pointAt(a, b, 0.5, false)).toEqual({ x: 100, y: 500 });
    expect(pointAt(a, b, 0.5, true).y).toBeLessThan(470);
    expect(pointAt(a, b, 1, true).x).toBe(200);
    expect(pointAt(a, b, 1, true).y).toBeCloseTo(500, 6);
  });
  it.each<[string, Box]>([
    ["a card on the left", { left: 200, top: 300, right: 700, bottom: 500 }], ["a card on the right", { left: 900, top: 300, right: 1430, bottom: 500 }], ["a wide card", { left: 10, top: 300, right: 1430, bottom: 420 }], ["a wide card at the bottom", { left: 10, top: 700, right: 1430, bottom: 885 }], ["a small button at the top", { left: 180, top: 10, right: 280, bottom: 46 }],
  ])("stands beside %s without covering it and points at it", (_, target) => {
    const { at, aim } = standBy(target, size, screen), body = bodyAt(at, size), arm = armTo(at, aim, size);
    expect(overlap(body, target)).toBe(false);
    expect(body.left).toBeGreaterThanOrEqual(screen.left);
    expect(body.right).toBeLessThanOrEqual(screen.right);
    expect(aim.x).toBeGreaterThanOrEqual(target.left);
    expect(aim.x).toBeLessThanOrEqual(target.right);
    expect(aim.y).toBeGreaterThanOrEqual(target.top);
    expect(aim.y).toBeLessThanOrEqual(target.bottom);
    expect(arm.left).toBe(aim.x < at.x);
    expect(Math.abs(arm.angle)).toBeLessThanOrEqual(86);
  });
  it("stays on the screen even when the place takes all of it, and the words do not hide a place when there is room", () => {
    const { at } = standBy(screen, size, screen);
    expect(overlap(bodyAt(at, size), screen)).toBe(true);
    const target = { left: 200, top: 300, right: 700, bottom: 500 }, body = bodyAt(standBy(target, size, screen).at, size), p = bubbleAt(body, { w: 290, h: 130 }, screen, target);
    expect(overlap({ left: p.x, top: p.y, right: p.x + 290, bottom: p.y + 130 }, target)).toBe(false);
  });
  it("hides as little as possible of a place that takes the whole height, and never the figure", () => {
    const target = { left: 240, top: 58, right: 1335, bottom: 890 }, body = bodyAt(standBy(target, size, screen).at, size), p = bubbleAt(body, { w: 290, h: 130 }, screen, target);
    const r = { left: p.x, top: p.y, right: p.x + 290, bottom: p.y + 130 };
    expect(overlap(r, body)).toBe(false);
    expect(Math.min(r.right, target.right) - Math.max(r.left, target.left)).toBeLessThan(150);
  });
  it("draws one pointing arm for every character", () => {
    for (const skin of ["fox", "bot", "octo", "owl"] as const) {
      const { getAllByTestId } = render(<Companion skin={skin} point={20} />);
      expect(getAllByTestId("companion-pointing")).toHaveLength(1);
      cleanup();
    }
  });
});

describe("the edge of the window", () => {
  it("goes to the nearest edge, but not back and forth in a corner", () => {
    expect(nearestEdge(10, 400, 1440, 900, "right")).toBe("left");
    expect(nearestEdge(1400, 870, 1440, 900, "right")).toBe("right");
    expect(nearestEdge(720, 5, 1440, 900, "left")).toBe("top");
    expect(alongAt(0, 0.1, 400, 900)).toBe(0);
    expect(alongAt(900, 0.1, 400, 900)).toBe(1);
    expect(edgeOf({ edge: "left" }, true)).toBe("bottom");
    expect(edgeOf({ edge: "top" }, true)).toBe("top");
  });
});

describe("places of the site", () => {
  it("knows the part of every page and has words for each place in both languages", () => {
    expect(partOf("/journal")).toBe("/journal");
    expect(partOf("/academy/risk/lesson")).toBe("/academy");
    expect(partOf("/legal/terms")).toBeNull();
    for (const id of PLACE_IDS) {
      expect(tourOf(partOf(PLACES[id].path.split("?")[0]))).toContain(id);
      for (const w of [windowRu, windowEn]) { expect(w.guide.places[id][0].length).toBeGreaterThan(2); expect(w.guide.parts[partOf(PLACES[id].path.split("?")[0])!]).toBeTruthy(); }
    }
  });
  it("answers what was asked before the window's code arrived, once", () => {
    const answer = vi.fn();
    openCompanion("look");
    const off = onCompanionAsk(answer);
    showPlaces(["plan"]);
    off();
    expect(answer.mock.calls).toEqual([[{ tab: "look" }], [{ places: ["plan"] }]]);
  });
});

describe("texts of the window", () => {
  const flat = (v: unknown, path = ""): [string, string][] => (typeof v === "string" ? [[path, v]] : Object.entries(v as object).flatMap(([k, x]) => flat(x, `${path}.${k}`)));
  it("has the same places to fill in both languages, no Latin letters in Russian and no Cyrillic in English", () => {
    const ru = flat(windowRu), en = Object.fromEntries(flat(windowEn));
    expect(ru.map(([p]) => p).sort()).toEqual(Object.keys(en).sort());
    for (const [path, text] of ru) {
      expect((text.match(/\{\w+\}/g) ?? []).sort(), path).toEqual((en[path].match(/\{\w+\}/g) ?? []).sort());
      expect(text.replace(/\{\w+\}|\bR\b|AYRA/g, ""), path).not.toMatch(/[A-Za-z]/);
      expect(en[path], path).not.toMatch(/[А-Яа-яЁё]/);
      expect(text, path).not.toMatch(/—|должен|обязан|гарант|сигнал/i);
    }
  });
  it("names a span of time", () => {
    expect(spanText(windowEn, 80 * 60_000)).toBe("1 h 20 min");
    expect(spanText(windowRu, 45 * 60_000)).toBe("45 мин");
    expect(spanText(windowEn, 60 * 3_600_000)).toBe("3 d");
  });
});
