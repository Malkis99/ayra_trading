import { addDaysToKey } from "./day-key";
import { defaultReportFilters, reportRange } from "./journal/reports";
import type { ProfileJournalPeriod } from "./journal/profile-evidence";
import type { DailyStatRecord } from "./stats";

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const validKey = (key: string) => /^\d{4}-\d{2}-\d{2}$/.test(key) && Number.isFinite(Date.parse(`${key}T12:00:00Z`)) && new Date(`${key}T12:00:00Z`).toISOString().slice(0, 10) === key;

/** Saved game-day observations only. Missing days are not zeros; never reconstruct a reward ledger. */
export function profileActivity(records: Record<string, DailyStatRecord>, period: ProfileJournalPeriod, timezone: string, asOf: string) {
  const now = new Date(asOf);
  if (!Number.isFinite(now.getTime())) return null;
  try { new Intl.DateTimeFormat("en", { timeZone: timezone }).format(now); } catch { return null; }
  const range = reportRange({ ...defaultReportFilters(), period }, now, timezone);
  const days = Object.entries(records).filter(([key]) => validKey(key) && key <= range.to && (!range.from || key >= range.from)).sort(([a], [b]) => a.localeCompare(b));
  const values = (field: "totalQuestsCompleted" | "xpGained") => {
    const rows = days.flatMap(([, row]) => finite(row?.[field]) ? [row[field]] : []);
    return { value: rows.length ? rows.reduce((sum, n) => sum + n, 0) : null, known: rows.length };
  };
  return { from: range.from || days[0]?.[0] || null, to: range.to, recordedDays: days.length, quests: values("totalQuestsCompleted"), xp: values("xpGained") };
}

export function activityWindow(records: Record<string, DailyStatRecord>, to: string, from: string | null, count: number, metric: "quests" | "xp") {
  return Array.from({ length: count }, (_, index) => {
    const date = addDaysToKey(to, index + 1 - count), row = records[date];
    const n = row?.[metric === "xp" ? "xpGained" : "totalQuestsCompleted"];
    return { date, value: (!from || date >= from) && finite(n) ? n : null };
  });
}

/** Presentation-only paging over the existing activityWindow; totals remain profileActivity's responsibility. */
export function activityCalendarPage(records: Record<string, DailyStatRecord>, data: NonNullable<ReturnType<typeof profileActivity>>, metric: "quests" | "xp", requestedPage: number, pageSize: number) {
  const totalDays = data.from ? Math.round((Date.parse(`${data.to}T12:00:00Z`) - Date.parse(`${data.from}T12:00:00Z`)) / 86400000) + 1 : 0;
  const pageCount = Math.ceil(totalDays / pageSize);
  const page = Math.max(0, Math.min(pageCount - 1, Math.floor(requestedPage)));
  const count = Math.max(0, Math.min(pageSize, totalDays - page * pageSize));
  const end = addDaysToKey(data.to, -page * pageSize);
  const days = activityWindow(records, end, data.from, count, metric);
  const maximum = Math.max(0, ...days.map(day => day.value ?? 0));
  return { page, pageCount, totalDays, days: days.map(day => ({ ...day,
    // Relative visual intensity within this page; never a score, target or reward rule.
    level: day.value === null ? null : day.value === 0 ? 0 : Math.max(1, Math.ceil((day.value / maximum) * 3)),
  })) };
}
