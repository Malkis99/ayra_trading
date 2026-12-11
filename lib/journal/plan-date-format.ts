import { parseCivilDateTime } from "@/lib/date-time-input";

/** Calendar keys are civil dates. UTC is only the formatter's carrier, never the user's day boundary. */
export function formatPlanDate(key: string, lang: string): string {
  const date = parseCivilDateTime(key);
  if (!date) return "—";
  return dateFormatter(lang).format(date);
}
export function formatPlanRange(from: string, to: string, lang: string): string {
  const start = parseCivilDateTime(from), end = parseCivilDateTime(to);
  if (!start || !end) return "—";
  return from === to ? dateFormatter(lang).format(start) : dateFormatter(lang).formatRange(start, end);
}
function dateFormatter(lang: string) {
  return new Intl.DateTimeFormat(lang === "ru" ? "ru-RU" : "en-US", {
    timeZone: "UTC", day: "numeric", month: "short", year: "numeric",
  });
}
