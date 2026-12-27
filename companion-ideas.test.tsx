import { describe, expect, it } from "vitest";
import { addEntry, EMPTY_DESK, ENTRIES_A_DAY, leftOver, moveEntry, unfinished, type CompanionDesk, type DeskEntry } from "@/lib/companion/desk";
import { DEFAULT_COMPANION, EMPTY_STATE, KEEP_DAYS, type CompanionState } from "@/lib/companion/model";
import { moreEn, moreRu } from "@/lib/companion/more-messages";
import { candidates, daysInRow, markDone, pickNudge, type NudgeFacts } from "@/lib/companion/nudges";
import { placeByName, readLine } from "@/lib/companion/say";
import { windowEn, windowRu } from "@/lib/companion/window-messages";
import { addDaysToKey } from "@/lib/day-key";

const DAY = "2026-12-23", NOW = Date.UTC(2026, 11, 23, 9); // Wednesday
const e = (id: string, p: Partial<DeskEntry> = {}): DeskEntry => ({ id, kind: "plan", text: id, at: "", done: false, ...p });
const desk = (days: CompanionDesk["days"]): CompanionDesk => ({ ...EMPTY_DESK, days });
const facts = (p: Partial<NudgeFacts> = {}): NudgeFacts => ({ now: NOW, day: DAY, minute: 540, weekday: 2, trading: false, rest: false, hasPlan: true, unreviewed: 0, questsOpen: 0, limitPct: null, session: null, news: null, ...p });
const met: CompanionState = { ...EMPTY_STATE, met: true };
const ids = (p: Partial<NudgeFacts>) => candidates(DEFAULT_COMPANION, met, facts(p)).map((n) => n.id);

describe("what is not done goes on", () => {
  it("moves an entry once and never into a full day", () => {
    const d = desk({ "2026-12-22": [e("a"), e("b", { done: true }), e("c", { kind: "note" })] });
    const next = moveEntry(d, "2026-12-22", "a", DAY)!;
    expect(next.days[DAY]).toEqual([e("a")]);
    expect(next.days["2026-12-22"].map((x) => x.id)).toEqual(["b", "c"]);
    expect(moveEntry(next, "2026-12-22", "a", DAY)).toBeNull();
    expect(moveEntry(desk({ ...d.days, [DAY]: Array.from({ length: ENTRIES_A_DAY }, (_, i) => e(`x${i}`)) }), "2026-12-22", "a", DAY)).toBeNull();
    expect(moveEntry(d, "2026-12-22", "a", "2026-12-22")).toBeNull();
  });
  it("finds open plans and goals of the last week, the newest first; notes and done ones stay where they are", () => {
    const d = desk({ "2026-12-15": [e("old")], "2026-12-20": [e("goal", { kind: "goal" })], "2026-12-22": [e("a"), e("b", { done: true }), e("c", { kind: "note" })], [DAY]: [e("t")] });
    expect(leftOver(d, DAY).map((x) => [x.entry.id, x.back])).toEqual([["a", 1], ["goal", 3]]);
    expect(unfinished(d, DAY).map((x) => x.id)).toEqual(["t"]);
    expect(leftOver(undefined, DAY)).toEqual([]);
  });
  it("says it at the right time of the day", () => {
    const old = { id: "a", day: "2026-12-22", back: 1, text: "a" }, undone = { n: 2, text: "a" };
    expect(ids({ old })).toEqual(["old"]);
    expect(ids({ old, minute: 6 * 60 })).toEqual([]);
    expect(ids({ undone, minute: 20 * 60 })).toEqual([]);
    expect(ids({ undone, old, minute: 21 * 60 })).toEqual(["close"]);
    expect(ids({ brief: true })).toEqual(["brief"]);
    expect(ids({ brief: true, minute: 12 * 60 })).toEqual([]);
    expect(ids({ brief: true, rest: true })).toEqual([]);
    expect(pickNudge(DEFAULT_COMPANION, { ...met, said: { [`${DAY}|brief`]: 1 } }, facts({ brief: true }))).toBeNull(); // once a day
  });
  it("announces an own entry a quarter of an hour before, then at its time", () => {
    const entries = [{ id: "x", text: "Лондон", at: "09:15" }];
    expect(ids({ entries, minute: 9 * 60 - 1 })).toEqual([]);
    const soon = candidates(DEFAULT_COMPANION, met, facts({ entries }))[0];
    expect([soon.id, soon.params.min]).toEqual(["soon", 15]);
    expect(ids({ entries, minute: 9 * 60 + 15 })).toEqual(["entry"]);
    expect(pickNudge(DEFAULT_COMPANION, { ...met, mute: DAY }, facts({ entries }))?.id).toBe("soon"); // asked for by the person
  });
});

describe("days in a row", () => {
  const every = { id: "r", days: [] }, work = { id: "r", days: [0, 1, 2, 3, 4] };
  const done = (...days: string[]) => ({ done: days.map((d) => `${d}|r`) });
  it("counts planned days only, and today breaks nothing yet", () => {
    expect(daysInRow(done("2026-12-21", "2026-12-22"), every, DAY)).toBe(2);
    expect(daysInRow(done("2026-12-21", "2026-12-22", DAY), every, DAY)).toBe(3);
    expect(daysInRow(done("2026-12-20", "2026-12-22"), every, DAY)).toBe(1);
    expect(daysInRow(done("2026-12-18", "2026-12-21", "2026-12-22"), work, DAY)).toBe(3); // over a weekend
    expect(daysInRow(done(), every, DAY)).toBe(0);
  });
  it("keeps the ticks for a hundred days, unticks one and drops what is older", () => {
    const old = addDaysToKey(DAY, -KEEP_DAYS - 1), s = markDone({ ...met, done: [`${old}|r`, "2026-12-22|r"] }, DAY, "r");
    expect(s.done).toEqual(["2026-12-22|r", `${DAY}|r`]);
    expect(markDone(s, DAY, "r", false).done).toEqual(["2026-12-22|r"]);
  });
});

describe("one line in plain words", () => {
  const say = (t: string) => readLine(t, DAY);
  it("understands tasks with a day and a time", () => {
    expect(say("Разобрать сделки")).toEqual({ do: "entry", day: DAY, at: "", text: "Разобрать сделки" });
    expect(say("в 14:30 Лондон")).toEqual({ do: "entry", day: DAY, at: "14:30", text: "Лондон" });
    expect(say("завтра 14:30 разобрать сделки")).toEqual({ do: "entry", day: "2026-12-24", at: "14:30", text: "разобрать сделки" });
    expect(say("Напомни мне завтра в 9:05 план")).toEqual({ do: "entry", day: "2026-12-24", at: "09:05", text: "план" });
    expect(say("в понедельник итог недели")).toEqual({ do: "entry", day: "2026-12-28", at: "", text: "итог недели" });
    expect(say("в среду отдых")).toMatchObject({ day: "2026-12-30" }); // today is Wednesday: the next one
    expect(say("05.01 экзамен")).toMatchObject({ day: "2027-01-05", text: "экзамен" });
    expect(say("tomorrow 14:30 review")).toEqual({ do: "entry", day: "2026-12-24", at: "14:30", text: "review" });
    expect(say("31.02 нет такого дня")).toBeNull();
    expect(say("завтрак в 9")).toMatchObject({ day: DAY, text: "завтрак в 9" }); // a word that only begins like a day
  });
  it("understands alarms, timers, habits, sums and places", () => {
    expect(say("поставь будильник на 7:30")).toEqual({ do: "alarm", at: "07:30", label: "" });
    expect(say("alarm 7 gym")).toEqual({ do: "alarm", at: "07:00", label: "gym" });
    expect(say("таймер 25")).toEqual({ do: "timer", kind: "timer", min: 25 });
    expect(say("фокус на 1 час")).toEqual({ do: "timer", kind: "focus", min: 60 });
    expect(say("focus for 50 min")).toEqual({ do: "timer", kind: "focus", min: 50 });
    expect(say("таймер 900")).toBeNull();
    expect(say("каждый день в 21:00 дневник")).toEqual({ do: "daily", at: "21:00", text: "дневник" });
    expect(say("1500*2%")).toEqual({ do: "sum", result: "30" });
    expect(say("открой отчёты")).toEqual({ do: "open", find: "отчёты" });
    for (const none of ["", "   ", "..."]) expect(say(none)).toBeNull();
    expect(say("будильник 27:00")).toMatchObject({ do: "entry" }); // no such time: kept as words, never lost
  });
  it("finds a place by its name in both languages", () => {
    expect(placeByName(windowRu, "отчеты")).toBe("reports");
    expect(placeByName(windowEn, "reports")).toBe("reports");
    expect(placeByName(windowRu, "космодром")).toBeNull();
  });
  it("keeps a new entry in its day", () => { expect(addEntry(EMPTY_DESK, DAY, e("a")).days[DAY]).toHaveLength(1); });
});

it("texts: the same places to fill in, no Latin letters in Russian, no pressure", () => {
  const flat = (v: unknown, path = ""): [string, string][] => (typeof v === "string" ? [[path, v]] : Object.entries(v as object).flatMap(([k, x]) => flat(x, `${path}.${k}`)));
  const ru = flat(moreRu), en = Object.fromEntries(flat(moreEn));
  expect(ru.map(([p]) => p).sort()).toEqual(Object.keys(en).sort());
  for (const [path, text] of ru) {
    expect((text.match(/\{\w+\}/g) ?? []).sort(), path).toEqual((en[path].match(/\{\w+\}/g) ?? []).sort());
    expect(text.replace(/\{\w+\}|AYRA/g, ""), path).not.toMatch(/[A-Za-z]/);
    expect(en[path], path).not.toMatch(/[А-Яа-яЁё]/);
    expect(text, path).not.toMatch(/—|должен|обязан|гарант|сигнал|стыд|провал/i);
  }
});
