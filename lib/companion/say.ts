import { addDaysToKey, isDayKey, weekdayOfKey } from "@/lib/day-key";
import { ALARM_TEXT, count, ENTRY_TEXT, readEntry } from "./desk";
import { clean, HHMM, REMINDER_TEXT } from "./model";
import { PLACE_IDS, type PlaceId } from "./places";

/**
 * One line in plain words, Russian or English, becomes an action (docs/companion-08.md). Fixed patterns, not a model:
 * nothing is sent anywhere, and what will happen is shown before the person presses the button.
 */
export type Said =
  | { do: "entry"; day: string; at: string; text: string }
  | { do: "alarm"; at: string; label: string }
  | { do: "timer"; kind: "focus" | "timer"; min: number }
  | { do: "daily"; at: string; text: string }
  | { do: "sum"; result: string }
  | { do: "open"; find: string };

const time = (h: string, m?: string) => { const at = `${h.padStart(2, "0")}:${m ?? "00"}`; return HHMM.test(at) ? at : ""; };
const WEEKDAYS = [["в понедельник", "monday"], ["во вторник", "tuesday"], ["в среду", "wednesday"], ["в четверг", "thursday"], ["в пятницу", "friday"], ["в субботу", "saturday"], ["в воскресенье", "sunday"]];
const DAY_WORDS: Record<string, number> = { "сегодня": 0, today: 0, "завтра": 1, tomorrow: 1, "послезавтра": 2 };
const DAY = new RegExp(`^(?:(?:напомни|запиши|добавь|запланируй|remind me|add|plan)\\s+)?(?:мне\\s+)?(?:на\\s+|on\\s+)?(${[...Object.keys(DAY_WORDS), ...WEEKDAYS.flat(), "\\d{1,2}\\.\\d{1,2}(?=[\\s:,])"].join("|")})[:,]?\\s+(.+)$`, "i");

function dayOf(word: string, today: string): string {
  const w = word.toLowerCase();
  if (w in DAY_WORDS) return addDaysToKey(today, DAY_WORDS[w]);
  const week = WEEKDAYS.findIndex((x) => x.includes(w));
  if (week >= 0) return addDaysToKey(today, ((week - weekdayOfKey(today) + 6) % 7) + 1); // the next one, never today
  const [d, m] = w.split(".").map((x) => x.padStart(2, "0"));
  const key = [0, 1].map((n) => `${Number(today.slice(0, 4)) + n}-${m}-${d}`).find((k) => k >= today && isDayKey(k) && new Date(`${k}T12:00:00Z`).toISOString().slice(0, 10) === k);
  return key ?? "";
}

export function readLine(raw: string, today: string): Said | null {
  const t = raw.replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "");
  if (!t) return null;
  let m = /^(?:(?:поставь|заведи|включи|set|an?)\s+)*(?:будильник|разбуди(?:\s+меня)?|alarm|wake me(?:\s+up)?)\s+(?:(?:на|в|at|for)\s+)?(\d{1,2})(?:[:. ](\d{2}))?(?:\s+(.+))?$/i.exec(t);
  if (m && time(m[1], m[2])) return { do: "alarm", at: time(m[1], m[2]), label: clean(m[3], ALARM_TEXT) };
  m = /^(?:(?:поставь|запусти|включи|start|set|an?)\s+)*(таймер|фокус|timer|focus)\s+(?:(?:на|for)\s+)?(\d{1,3})\s*(ч|час[а-я]*|h|hours?|м|мин[а-я]*|m|min(?:utes?)?)?$/i.exec(t);
  if (m) {
    const min = Number(m[2]) * (/^(ч|h)/i.test(m[3] ?? "") ? 60 : 1);
    return min >= 1 && min <= 600 ? { do: "timer", kind: /^(фокус|focus)$/i.test(m[1]) ? "focus" : "timer", min } : null;
  }
  m = /^(?:(?:напоминай|напомни|remind me)\s+)?(?:мне\s+)?(?:каждый день|ежедневно|every day|daily)\s+(?:(?:в|at)\s+)?(\d{1,2})[:.](\d{2})\s+(.+)$/i.exec(t);
  if (m && time(m[1], m[2])) return { do: "daily", at: time(m[1], m[2]), text: clean(m[3], REMINDER_TEXT) };
  m = /^(?:открой|покажи|где|open|show|where is)\s+(.{2,40})$/i.exec(t);
  if (m) return { do: "open", find: m[1] };
  if (/\d\s*[+\-−*/×÷^%]\s*[\d(]?/.test(t) && /^[\d\s.,+\-−*/×÷^%()=]+$/.test(t)) { const result = count(t); if (result) return { do: "sum", result }; }
  m = DAY.exec(t);
  const day = m ? dayOf(m[1], today) : today;
  if (!day) return null;
  const e = readEntry((m ? m[2] : t).replace(/^(?:в|at)\s+(?=\d{1,2}[:.]\d{2}\s)/i, ""));
  return e.text ? { do: "entry", day, at: e.at, text: clean(e.text, ENTRY_TEXT) } : null;
}

/** A name of a place in any form: «отчёты» and «отчёт» find the same one. */
export function placeByName(w: { guide: { places: Record<PlaceId, readonly string[]> } }, find: string): PlaceId | null {
  const q = find.toLowerCase().replace(/ё/g, "е"), stem = q.length > 5 ? q.slice(0, -2) : q;
  const names = PLACE_IDS.map((id) => [id, w.guide.places[id][0].toLowerCase().replace(/ё/g, "е")] as const);
  return (names.find(([, n]) => n === q) ?? names.find(([, n]) => n.startsWith(stem)) ?? names.find(([, n]) => n.includes(stem)))?.[0] ?? null;
}
