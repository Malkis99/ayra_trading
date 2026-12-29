import { addDaysToKey, isDayKey } from "@/lib/day-key";
import { clean, HHMM } from "./model";

/**
 * The companion's desk: own calendar entries, alarms, one timer and the numbers of its calculators. Pure functions over
 * one saved record of the account space on this device (lib/storage/companion.ts). Nothing here is reward evidence.
 */
export const ENTRY_KINDS = ["plan", "goal", "note"] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];
export interface DeskEntry { id: string; kind: EntryKind; text: string; /** "HH:MM" or empty. */ at: string; done: boolean }
export interface DeskAlarm { id: string; at: string; label: string; /** 0 = Monday; empty: once. */ days: number[]; on: boolean; made: number; /** The day it last rang. */ last: string }
export interface DeskTimer { kind: "focus" | "timer"; end: number; total: number }
export interface CompanionDesk {
  days: Record<string, DeskEntry[]>;
  alarms: DeskAlarm[];
  timer: DeskTimer | null;
  snooze: { at: number; label: string } | null;
  /** The last sums of the calculator, the newest first. */
  sums: string[];
  /** Money for a move of 1.0 in price on 1 lot, as the person set it for an instrument. */
  point: Record<string, number>;
}
export const EMPTY_DESK: CompanionDesk = { days: {}, alarms: [], timer: null, snooze: null, sums: [], point: {} };

export const ENTRY_TEXT = 200, ENTRIES_A_DAY = 20, ENTRY_DAYS = 400, ALARM_LIMIT = 12, ALARM_TEXT = 60, SUM_LIMIT = 4;
const ID = /^[\w-]{1,64}$/;
const obj = (v: unknown) => (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
const ms = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
const weekdays = (v: unknown) => (Array.isArray(v) ? Array.from(new Set(v.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))).sort() : []);

const entry = (raw: unknown): DeskEntry | null => {
  const e = obj(raw), text = clean(e.text, ENTRY_TEXT);
  if (!text || typeof e.id !== "string" || !ID.test(e.id) || !ENTRY_KINDS.includes(e.kind as EntryKind)) return null;
  return { id: e.id, kind: e.kind as EntryKind, text, at: typeof e.at === "string" && HHMM.test(e.at) ? e.at : "", done: e.done === true };
};
const byPlace = (a: DeskEntry, b: DeskEntry) => ENTRY_KINDS.indexOf(a.kind) - ENTRY_KINDS.indexOf(b.kind) || (a.at || "99").localeCompare(b.at || "99");

export function normalizeDesk(raw: unknown): CompanionDesk {
  const v = obj(raw), t = obj(v.timer), z = obj(v.snooze);
  const days: CompanionDesk["days"] = {};
  // the newest days stay when the record is full
  for (const key of Object.keys(obj(v.days)).filter(isDayKey).sort().slice(-ENTRY_DAYS)) {
    const list = obj(v.days)[key];
    const seen = new Set<string>();
    const good = (Array.isArray(list) ? list : []).map(entry).filter((e): e is DeskEntry => !!e && !seen.has(e.id) && !!seen.add(e.id)).slice(0, ENTRIES_A_DAY).sort(byPlace);
    if (good.length) days[key] = good;
  }
  const seenAlarm = new Set<string>();
  const alarms = (Array.isArray(v.alarms) ? v.alarms : []).flatMap((raw): DeskAlarm[] => {
    const a = obj(raw);
    if (typeof a.id !== "string" || !ID.test(a.id) || typeof a.at !== "string" || !HHMM.test(a.at)) return [];
    if (seenAlarm.has(a.id)) return [];
    seenAlarm.add(a.id);
    return [{ id: a.id, at: a.at, label: clean(a.label, ALARM_TEXT), days: weekdays(a.days), on: a.on === true, made: ms(a.made), last: isDayKey(a.last) ? a.last : "" }];
  }).slice(0, ALARM_LIMIT);
  const point = Object.fromEntries(Object.entries(obj(v.point)).filter(([k, n]) => /^[A-Z0-9._/-]{1,16}$/.test(k) && ms(n) > 0).slice(0, 60)) as Record<string, number>;
  return {
    days, alarms, point,
    timer: (t.kind === "focus" || t.kind === "timer") && ms(t.end) && ms(t.total) ? { kind: t.kind, end: ms(t.end), total: ms(t.total) } : null,
    snooze: ms(z.at) ? { at: ms(z.at), label: clean(z.label, ALARM_TEXT) } : null,
    sums: (Array.isArray(v.sums) ? v.sums : []).filter((x): x is string => typeof x === "string" && x.length <= 240).slice(0, SUM_LIMIT),
  };
}

// ---- calendar entries ----
/** «14:30 London open» becomes an entry with a time. */
export function readEntry(raw: string): { at: string; text: string } {
  const m = /^\s*(\d{1,2})[:.](\d{2})\s+(?=\S)/.exec(raw), at = m ? `${m[1].padStart(2, "0")}:${m[2]}` : "";
  return m && HHMM.test(at) ? { at, text: clean(raw.slice(m[0].length), ENTRY_TEXT) } : { at: "", text: clean(raw, ENTRY_TEXT) };
}
export const addEntry = (desk: CompanionDesk, day: string, e: DeskEntry): CompanionDesk => ({ ...desk, days: { ...desk.days, [day]: [...(desk.days[day] ?? []), e] } });
export const changeEntry = (desk: CompanionDesk, day: string, id: string, patch: Partial<DeskEntry> | null): CompanionDesk => ({
  ...desk, days: { ...desk.days, [day]: (desk.days[day] ?? []).flatMap((e) => (e.id !== id ? [e] : patch ? [{ ...e, ...patch }] : [])) },
});

/** Moves an unfinished entry to another day; null when it is gone or that day is full. */
export function moveEntry(desk: CompanionDesk, from: string, id: string, to: string): CompanionDesk | null {
  const e = desk.days[from]?.find((x) => x.id === id);
  if (!e || from === to || (desk.days[to]?.length ?? 0) >= ENTRIES_A_DAY) return null;
  return addEntry(changeEntry(desk, from, id, null), to, { ...e, done: false });
}
const open = (e: DeskEntry) => !e.done && e.kind !== "note";
export const unfinished = (desk: CompanionDesk | undefined, day: string): DeskEntry[] => (desk?.days[day] ?? []).filter(open);
/** What stayed open on the last days before `day`, the newest day first. */
export function leftOver(desk: CompanionDesk | undefined, day: string, back = 7): { day: string; back: number; entry: DeskEntry }[] {
  return Array.from({ length: back }, (_, i) => i + 1).flatMap((n) => { const key = addDaysToKey(day, -n); return unfinished(desk, key).map((entry) => ({ day: key, back: n, entry })); });
}

// ---- alarms and the timer ----
/** A page in the background is woken once a minute, so a little later still counts as in time. */
const LATE_MIN = 3;
export interface Ring { key: string; label: string; at: string; late: boolean }
/** What should ring now, and the desk after it. */
export function tick(desk: CompanionDesk, f: { now: number; day: string; minute: number; weekday: number; madeDay: (made: number) => { day: string; minute: number } }): { desk: CompanionDesk; rings: Ring[]; timer: DeskTimer | null } {
  const rings: Ring[] = [];
  const alarms = desk.alarms.map((a) => {
    const [h, m] = a.at.split(":").map(Number), due = h * 60 + m, late = f.minute - due;
    if (!a.on || a.last === f.day || late < 0 || (a.days.length > 0 && !a.days.includes(f.weekday))) return a;
    const made = f.madeDay(a.made);
    if (made.day === f.day && made.minute >= due) return a; // set for the next day
    rings.push({ key: a.id, label: a.label, at: a.at, late: late > LATE_MIN });
    return { ...a, last: f.day, on: a.days.length > 0 };
  });
  const over = desk.timer && f.now >= desk.timer.end ? desk.timer : null;
  const again = desk.snooze && f.now >= desk.snooze.at ? desk.snooze : null;
  if (again) rings.push({ key: "snooze", label: again.label, at: "", late: f.now - again.at > LATE_MIN * 60_000 });
  if (!rings.length && !over) return { desk, rings, timer: null };
  return { desk: { ...desk, alarms, timer: over ? null : desk.timer, snooze: again ? null : desk.snooze }, rings, timer: over };
}

// ---- the calculator ----
/** Plain arithmetic: numbers, + − × ÷ ^ % and brackets. 200+10% is 220, as on every pocket calculator. Never runs text as code. */
export function count(raw: string): string {
  let t = raw.replace(/[\s\u00a0]/g, "").replace(/×/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/,/g, ".").replace(/=+$/, "");
  if (!t || t.length > 200 || !/^[\d.+\-*/()%^]+$/.test(t)) return "";
  const share = /^(.*[\d)])([+-])(\d+(?:\.\d+)?)%$/.exec(t);
  if (share && share[1].split("(").length === share[1].split(")").length) t = `(${share[1]})*(1${share[2]}${share[3]}/100)`;
  let i = 0;
  const take = (c: string) => (t[i] === c ? (i++, true) : false);
  const atom = (): number => {
    let v: number;
    if (take("(")) { v = sum(); if (!take(")")) throw new Error(); }
    else {
      const m = /^(\d+(\.\d*)?|\.\d+)/.exec(t.slice(i));
      if (!m) throw new Error();
      i += m[0].length;
      v = Number(m[0]);
    }
    while (take("%")) v /= 100;
    return v;
  };
  const unary = (): number => (take("-") ? -unary() : take("+") ? unary() : power());
  const power = (): number => {
    const a = atom();
    if (!take("^")) return a;
    const b = unary();
    if (Math.abs(b) > 64 || Math.abs(a) > 1e6) throw new Error();
    return a ** b;
  };
  const product = (): number => { let v = unary(); for (;;) { if (take("*")) v *= unary(); else if (take("/")) v /= unary(); else return v; } };
  const sum = (): number => { let v = product(); for (;;) { if (take("+")) v += product(); else if (take("-")) v -= product(); else return v; } };
  try {
    const v = sum();
    if (i !== t.length || !Number.isFinite(v) || Math.abs(v) > 1e15) return "";
    const [whole, part = ""] = Math.abs(v).toFixed(8).split("."), rest = part.replace(/0+$/, "");
    const text = whole.replace(/\B(?=(\d{3})+$)/g, " ") + (rest && `.${rest}`);
    return v < 0 && text !== "0" ? `-${text}` : text;
  } catch {
    return "";
  }
}

// ---- risk and lots ----
/** Usual contracts; brokers differ, so the person checks the number once and it is kept. */
export const POINT_VALUE: Record<string, number> = { EURUSD: 100_000, GBPUSD: 100_000, XAUUSD: 100, NAS100: 1, US30: 1, BTCUSD: 1 };
export interface Lots { lots: number; loss: number; long: boolean; distance: number; rr: number | null; win: number | null; targetWrong: boolean }
/** Lots for a chosen risk, rounded down to 0.01 so that the loss is never above it. */
export function lotsFor(q: { risk?: number; entry?: number; stop?: number; target?: number; value?: number }): Lots | null {
  const { risk, entry, stop, target, value } = q;
  if (!risk || risk <= 0 || entry === undefined || stop === undefined || entry === stop || !value || value <= 0) return null;
  const far = Math.abs(entry - stop), lots = Math.floor((risk / (far * value)) * 100 + 1e-6) / 100, long = stop < entry;
  const right = target !== undefined && target !== entry && target > entry === long;
  return { lots, loss: lots * far * value, long, distance: Number(far.toFixed(5)), rr: right ? Math.abs(target - entry) / far : null, win: right ? lots * Math.abs(target - entry) * value : null, targetWrong: target !== undefined && !right };
}
