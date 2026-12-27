import { describe, expect, it } from "vitest";
import { EXCHANGE_HOLIDAYS, HOLIDAYS_UNTIL, NYSE_EARLY_CLOSES } from "./holidays";
import {
  ALL_SESSIONS, forexClosure, isForexOpen, isHolidayAt, killzoneDefs, londonNewYorkOverlap, nextForexClose, nextForexOpen, occurrences, sessionDefs,
  statusFromList, upcomingEvents, wallAt, type SessionId, type WindowDef,
} from "./sessions";
import { marketState, nyseState } from "./market-hours";

const utc = (iso: string) => Date.parse(iso);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 16);
const S = sessionDefs();
const KZ = killzoneDefs();
/** Local dates of the window's city on which it happens, from `day` on. */
const daysOf = (def: WindowDef, day: string) => occurrences(def, utc(`${day}T12:00:00Z`)).map((o) => { const w = wallAt(o.start, def.zone); return `${w.mo}-${w.d}`; });

describe("the lists of holidays", () => {
  const all = [...Object.values(EXCHANGE_HOLIDAYS), NYSE_EARLY_CLOSES];
  it("real weekdays, in order, without repeats, inside the covered time; Christmas and New Year everywhere but Tokyo's Christmas", () => {
    for (const list of all) {
      expect([...new Set(list)].sort()).toEqual([...list]);
      for (const d of list) {
        expect(new Date(`${d}T12:00:00Z`).toISOString().slice(0, 10)).toBe(d);
        expect([0, 6]).not.toContain(new Date(`${d}T12:00:00Z`).getUTCDay());
        expect(d >= "2026-12-25" && d <= HOLIDAYS_UNTIL).toBe(true);
      }
    }
    for (const [id, list] of Object.entries(EXCHANGE_HOLIDAYS)) {
      expect(list).toContain("2027-01-01");
      expect(list.includes("2026-12-25")).toBe(id !== "jp");
    }
  });

  // A reminder, on purpose: when this fails, add next year's dates from the official pages named in holidays.ts.
  it("reach at least two months ahead", () => {
    expect(utc(HOLIDAYS_UNTIL)).toBeGreaterThan(Date.now() + 60 * 86_400_000);
  });
});

describe("Christmas and New Year's Day: the whole forex market is closed", () => {
  it("Friday 25 December 2026: closed from Thursday 17:00 New York until Sunday 17:00", () => {
    expect(forexClosure(utc("2026-12-24T21:59:00Z"))).toBeNull();
    expect(forexClosure(utc("2026-12-24T22:00:00Z"))).toBe("christmas");
    expect(forexClosure(utc("2026-12-25T15:00:00Z"))).toBe("christmas");
    expect(forexClosure(utc("2026-12-25T22:00:00Z"))).toBe("weekend");
    expect(isForexOpen(utc("2026-12-27T21:59:00Z"))).toBe(false);
    expect(isForexOpen(utc("2026-12-27T22:00:00Z"))).toBe(true);
    expect(iso(nextForexClose(utc("2026-12-22T12:00:00Z")))).toBe("2026-12-24T22:00");
    expect(iso(nextForexOpen(utc("2026-12-25T12:00:00Z")))).toBe("2026-12-27T22:00");
  });

  it("no session, killzone or overlap is open at any minute of the closure", () => {
    for (let t = utc("2026-12-24T22:00:00Z"); t < utc("2026-12-27T22:00:00Z"); t += 30 * 60_000) {
      for (const def of [...ALL_SESSIONS.map((id) => S[id]), ...KZ]) expect(statusFromList(def.id, occurrences(def, t), t)).toMatchObject({ state: "closed", weekend: true });
      expect(londonNewYorkOverlap(t).some((o) => o.start <= t && t < o.end)).toBe(false);
    }
  });

  it("New Year's Day 2027 the same way; the evening before New York closes at 17:00, not at 18:00", () => {
    expect(forexClosure(utc("2027-01-01T12:00:00Z"))).toBe("newYear");
    expect(iso(nextForexOpen(utc("2027-01-01T12:00:00Z")))).toBe("2027-01-03T22:00");
    const thursday = occurrences(S.newyork, utc("2026-12-31T16:00:00Z")).find((o) => iso(o.start).startsWith("2026-12-31"))!;
    expect(iso(thursday.end)).toBe("2026-12-31T22:00");
  });

  it("in the middle of a week it opens again the same evening (Tuesday 25 December 2029), also after the lists end", () => {
    expect(forexClosure(utc("2029-12-25T15:00:00Z"))).toBe("christmas");
    expect(iso(nextForexClose(utc("2029-12-24T12:00:00Z")))).toBe("2029-12-24T22:00");
    expect(iso(nextForexOpen(utc("2029-12-25T12:00:00Z")))).toBe("2029-12-25T22:00");
    expect(iso(nextForexClose(utc("2029-12-25T22:00:00Z")))).toBe("2029-12-28T22:00");
    // New York and Chicago do not «open» for the last hour of their evening
    for (const id of ["newyork", "chicago"] as const) expect(daysOf(S[id], "2029-12-24")).not.toContain("12-25");
  });

  it("on a Saturday or Sunday nothing changes: the usual weekend", () => {
    expect(forexClosure(utc("2027-12-25T12:00:00Z"))).toBe("weekend");
    expect(iso(nextForexOpen(utc("2027-12-25T12:00:00Z")))).toBe("2027-12-26T22:00");
  });
});

describe("a holiday of one city: only its session rests", () => {
  it("Monday 28 December 2026: London, Sydney and Wellington rest, the market is open", () => {
    const noon = utc("2026-12-28T12:00:00Z");
    expect(isForexOpen(noon)).toBe(true);
    expect(isHolidayAt(S.london, noon)).toBe(true);
    expect(statusFromList("london", occurrences(S.london, noon), noon)).toMatchObject({ state: "closed", weekend: false, next: { start: utc("2026-12-29T08:00:00Z") } });
    expect(statusFromList("frankfurt", occurrences(S.frankfurt, noon), noon).state).toBe("open");
    const at = utc("2026-12-28T08:00:00Z"); // 03:00 New York: the London killzone rests with London
    expect(statusFromList("londonKz", occurrences(KZ[0], at), at).state).toBe("closed");
    expect(londonNewYorkOverlap(noon)[0].start).toBe(utc("2026-12-29T14:30:00Z"));
    const [first] = upcomingEvents(ALL_SESSIONS.map((id) => S[id]), utc("2026-12-27T13:00:00Z"), 1);
    expect(`${first.id}@${iso(first.at)}`).toBe("asia@2026-12-27T23:00");
  });

  it("each city by its own list", () => {
    const rests: Record<SessionId, string> = {
      asia: "2027-05-03", london: "2027-08-30", newyork: "2027-11-25", chicago: "2027-11-25", sydney: "2027-01-26", wellington: "2027-06-25",
      hongkong: "2027-10-01", frankfurt: "2027-03-29",
    };
    for (const id of ALL_SESSIONS) {
      const [, m, d] = rests[id].split("-").map(Number);
      expect(daysOf(S[id], rests[id]), id).not.toContain(`${m}-${d}`);
    }
    // Thanksgiving in the USA: London works; ANZAC Day's Monday is a trading day in Sydney, not in Wellington
    expect(daysOf(S.london, "2027-11-25")).toContain("11-25");
    expect(daysOf(S.sydney, "2027-04-26")).toContain("4-26");
    expect(daysOf(S.wellington, "2027-04-26")).not.toContain("4-26");
  });

  it("the longest pause still has a next opening: Tokyo from 30 December to 4 January", () => {
    const t = utc("2026-12-30T12:00:00Z");
    expect(iso(occurrences(S.asia, t).find((o) => o.start > t)!.start)).toBe("2027-01-03T23:00");
  });
});

describe("open / closed next to the chart", () => {
  it("NYSE: closed on its holidays, short on the day after Thanksgiving", () => {
    expect(nyseState(utc("2026-12-25T16:00:00Z"))).toEqual({ open: false, changeAt: utc("2026-12-28T14:30:00Z") });
    expect(nyseState(utc("2027-01-18T12:00:00Z"))).toEqual({ open: false, changeAt: utc("2027-01-19T14:30:00Z") });
    expect(nyseState(utc("2027-11-24T22:00:00Z"))).toEqual({ open: false, changeAt: utc("2027-11-26T14:30:00Z") });
    expect(nyseState(utc("2027-11-26T17:00:00Z"))).toEqual({ open: true, changeAt: utc("2027-11-26T18:00:00Z") });
    expect(nyseState(utc("2027-11-26T18:00:00Z"))).toEqual({ open: false, changeAt: utc("2027-11-29T14:30:00Z") });
  });
  it("forex and CFD close on Christmas; crypto does not", () => {
    const christmas = utc("2026-12-25T12:00:00Z");
    for (const kind of ["forex", "cfd"] as const) expect(marketState(kind, christmas)).toEqual({ open: false, changeAt: utc("2026-12-27T22:00:00Z") });
    expect(marketState("crypto", christmas).open).toBe(true);
  });
});
