import type { Account, Note, Trade } from "./types";
import { dashboardFinance, financeBasis, type FinanceBasis } from "./dashboard-finance";
import { dashboardOutcomes, executionEvidence, type DashboardUnit } from "./dashboard";
import { addDaysToKey, dayKeyInZone, mondayOfKey, weekdayOfKey } from "@/lib/day-key";
import { normalizeInstrument } from "./calc";
import { readBacktest } from "./backtest";

export type ReportPeriod =
  | "today"
  | "yesterday"
  | "7d"
  | "30d"
  | "90d"
  | "week"
  | "month"
  | "year"
  | "all"
  | "custom";
export type ReportGroup =
  | "day"
  | "weekday"
  | "month"
  | "hour"
  | "duration"
  | "session"
  | "instrument"
  | "risk"
  | "strategy"
  | "account"
  | "direction"
  | "period";
export interface ReportFilters {
  accounts: string[];
  period: ReportPeriod;
  from: string;
  to: string;
  instrument: string;
  strategy: string;
  session: string;
  direction: string;
  source: string;
  verification: string;
  search: string;
}
export const defaultReportFilters = (): ReportFilters => ({
  accounts: [],
  period: "30d",
  from: "",
  to: "",
  instrument: "",
  strategy: "",
  session: "",
  direction: "",
  source: "",
  verification: "",
  search: "",
});
export const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export const reportInstrument = (value: unknown) =>
  normalizeInstrument(typeof value === "string" ? value : "");
/** A date without time/offset is not a confirmed instant. Never invent a midnight or device zone. */
export function reportInstant(value: unknown): number | null {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)
  )
    return null;
  if (!validDay(value.slice(0, 10))) return null;
  const at = Date.parse(value);
  return Number.isFinite(at) ? at : null;
}
export function reportTimezone(zone: string): string {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone }).format();
    return zone;
  } catch {
    return "UTC";
  }
}
export function validDay(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value + "T12:00Z")) &&
    new Date(value + "T12:00Z").toISOString().slice(0, 10) === value
  );
}
export function reportRange(f: ReportFilters, now: Date, timezone: string) {
  const today = dayKeyInZone(now, reportTimezone(timezone));
  const days = { "7d": 7, "30d": 30, "90d": 90 }[f.period as "7d"];
  if (f.period === "custom")
    return { from: f.from, to: f.to, valid: validDay(f.from) && validDay(f.to) && f.from <= f.to };
  const from = days
    ? addDaysToKey(today, 1 - days)
    : f.period === "yesterday"
      ? addDaysToKey(today, -1)
      : f.period === "today"
        ? today
        : f.period === "week"
          ? mondayOfKey(today)
          : f.period === "month"
            ? today.slice(0, 7) + "-01"
            : f.period === "year"
              ? today.slice(0, 4) + "-01-01"
              : "";
  return { from, to: f.period === "yesterday" ? from : today, valid: true };
}
/** Missing closedAt never becomes openedAt. Filtering is a read-only intersection; no stored row changes. */
export function reportTrades(
  trades: Trade[],
  f: ReportFilters,
  now: Date,
  timezone: string,
  names: Record<string, string> = {}
) {
  const zone = reportTimezone(timezone),
    range = reportRange(f, now, zone),
    query = f.search.trim().toLowerCase();
  if (!range.valid) return [];
  return trades
    .filter((t) => {
      const at = reportInstant(t.closedAt);
      if (t.deletedAt || t.status !== "closed" || at === null || at > now.getTime()) return false;
      const day = dayKeyInZone(new Date(at), zone);
      return (
        (!range.from || day >= range.from) &&
        day <= range.to &&
        (!f.accounts.length || f.accounts.includes(t.accountId)) &&
        (!f.instrument || reportInstrument(t.instrument) === normalizeInstrument(f.instrument)) &&
        (!f.strategy || (t.strategyId || "unknown") === f.strategy) &&
        (!f.session || (t.session || "unknown") === f.session) &&
        (!f.direction || t.direction === f.direction) &&
        (!f.source || t.source === f.source) &&
        (!f.verification || t.verification === f.verification) &&
        (!query ||
          [
            t.instrument,
            t.entryReason,
            t.notes,
            t.externalId,
            names[t.accountId],
            names[t.strategyId || ""],
            ...(t.mistakes || []),
            ...(t.emotions || []),
          ]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(query))
      );
    })
    .sort((a, b) => Date.parse(a.closedAt!) - Date.parse(b.closedAt!) || a.id.localeCompare(b.id));
}
export function reportDuration(t: Trade): number | null {
  const a = reportInstant(t.openedAt),
    b = reportInstant(t.closedAt);
  return a !== null && b !== null && b >= a ? (b - a) / 60000 : null;
}
export function riskBucket(t: Trade): string {
  const r = t.riskPercent;
  return !finite(r) || r < 0
    ? "unknown"
    : r < 0.25
      ? "lt025"
      : r < 0.5
        ? "025_05"
        : r < 1
          ? "05_1"
          : r <= 2
            ? "1_2"
            : "gt2";
}
export function reportGroupKey(t: Trade, group: ReportGroup, zone: string): string {
  const closed = dayKeyInZone(new Date(t.closedAt!), reportTimezone(zone));
  if (group === "day") return closed;
  if (group === "weekday") return String(weekdayOfKey(closed));
  if (group === "month") return closed.slice(0, 7);
  if (group === "period") return closed.slice(0, 4);
  if (group === "instrument") return normalizeInstrument(t.instrument) || "unknown";
  if (group === "strategy")
    return t.strategyId ? `${t.strategyId}@${t.strategyVersion ?? "unknown"}` : "unknown";
  if (group === "account") return t.accountId;
  if (group === "direction") return t.direction;
  if (group === "session") return t.session || "unknown";
  if (group === "risk") return riskBucket(t);
  if (group === "duration") {
    const d = reportDuration(t);
    return d === null
      ? "unknown"
      : d < 15
        ? "lt15"
        : d < 60
          ? "15_60"
          : d < 240
            ? "60_240"
            : d < 1440
              ? "240_1440"
              : "gte1440";
  }
  const at = reportInstant(t.openedAt);
  if (at === null || at > Date.parse(t.closedAt!)) return "unknown";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: reportTimezone(zone),
    hour: "2-digit",
    hourCycle: "h23",
  }).format(new Date(at));
}
function safeAverage(xs: number[]): number | null {
  const n = xs.reduce((a, b) => a + b, 0) / xs.length;
  return finite(n) ? n : null;
}
export function reportSummary(
  rows: Trade[],
  accounts: Account[],
  unit: DashboardUnit,
  zone: string,
  basis?: FinanceBasis
) {
  rows = [...rows].sort(
    (a, b) => Date.parse(a.closedAt!) - Date.parse(b.closedAt!) || a.id.localeCompare(b.id)
  );
  const finance = dashboardFinance(rows, accounts, unit, reportTimezone(zone), basis),
    r = dashboardFinance(rows, accounts, "R", reportTimezone(zone)),
    outcomes = dashboardOutcomes(rows);
  const known = finance.values.filter(finite),
    complete = rows.length > 0 && finance.known === rows.length && finite(finance.result);
  const durations = rows.map(reportDuration).filter(finite),
    risks = rows.map((t) => t.riskPercent).filter((v): v is number => finite(v) && v >= 0);
  let wins = 0,
    losses = 0,
    winStreak = 0,
    lossStreak = 0,
    peak = 0,
    running = 0,
    drawdown = 0;
  for (const [i, t] of rows.entries()) {
    wins = t.result === "win" ? wins + 1 : 0;
    losses = t.result === "loss" ? losses + 1 : 0;
    winStreak = Math.max(winStreak, wins);
    lossStreak = Math.max(lossStreak, losses);
    if (complete) {
      running += finance.values[i]!;
      peak = Math.max(peak, running);
      drawdown = Math.max(drawdown, peak - running);
    }
  }
  // Same-instant closes have no proven intra-instant ordering; do not manufacture a drawdown path.
  const ordered = new Set(rows.map((t) => Date.parse(t.closedAt!))).size === rows.length;
  const dd = complete && ordered && finite(drawdown) ? drawdown : null;
  const daily = new Map<string, { value: number; known: number; total: number }>();
  rows.forEach((t, i) => {
    const date = reportGroupKey(t, "day", zone),
      d = daily.get(date) || { value: 0, known: 0, total: 0 };
    d.total++;
    if (finite(finance.values[i])) {
      d.known++;
      d.value += finance.values[i]!;
    }
    daily.set(date, d);
  });
  const days = [...daily].map(([key, d]) => ({
    key,
    value: d.known === d.total && finite(d.value) ? d.value : null,
  }));
  const validDays = days.map((d) => d.value).filter(finite);
  return {
    finance,
    r,
    outcomes,
    evidence: executionEvidence(rows),
    complete,
    average: safeAverage(known),
    expectancy: complete ? safeAverage(known) : null,
    best: known.length ? known.reduce((a, b) => Math.max(a, b), -Infinity) : null,
    worst: known.length ? known.reduce((a, b) => Math.min(a, b), Infinity) : null,
    averageR: r.known && r.result !== null ? r.result / r.known : null,
    winStreak,
    lossStreak,
    drawdown: dd,
    recovery:
      dd !== null && dd > 0 && finance.result !== null
        ? finite(finance.result / dd)
          ? finance.result / dd
          : null
        : null,
    holding: safeAverage(durations),
    holdingKnown: durations.length,
    averageRisk: safeAverage(risks),
    maxRisk: risks.length ? risks.reduce((a, b) => Math.max(a, b), -Infinity) : null,
    riskKnown: risks.length,
    days,
    dayCount: days.length,
    winningDays: validDays.filter((v) => v > 0).length,
    losingDays: validDays.filter((v) => v < 0).length,
    flatDays: validDays.filter((v) => v === 0).length,
    knownDays: validDays.length,
    averageDay: safeAverage(validDays),
    bestDay: validDays.length ? validDays.reduce((a, b) => Math.max(a, b), -Infinity) : null,
    worstDay: validDays.length ? validDays.reduce((a, b) => Math.min(a, b), Infinity) : null,
  };
}
export function reportGroups(
  rows: Trade[],
  accounts: Account[],
  group: ReportGroup,
  unit: DashboardUnit,
  zone: string
) {
  const keys =
    group === "weekday"
      ? Array.from({ length: 7 }, (_, i) => String(i))
      : group === "hour"
        ? Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"))
        : group === "risk"
          ? ["lt025", "025_05", "05_1", "1_2", "gt2", "unknown"]
          : group === "duration"
            ? ["lt15", "15_60", "60_240", "240_1440", "gte1440", "unknown"]
            : [];
  const buckets = new Map<string, Trade[]>(keys.map((key) => [key, []]));
  for (const t of rows) {
    const key = reportGroupKey(t, group, zone),
      bucket = buckets.get(key);
    if (bucket) bucket.push(t);
    else buckets.set(key, [t]);
  }
  const basis = financeBasis(rows, accounts);
  return [...buckets]
    .sort(([a], [b]) => (keys.length ? keys.indexOf(a) - keys.indexOf(b) : a.localeCompare(b)))
    .map(([key, trades]) => ({
      key,
      trades,
      summary: reportSummary(trades, accounts, unit, zone, group === "account" ? undefined : basis),
    }));
}
export type ReportRow = ReturnType<typeof reportGroups>[number];
/** Rank every observed group; coverage and compatible units, never sample size, determine eligibility. */
export function reportRankings(groups: ReportRow[], unit: DashboardUnit) {
  const observed = groups.filter((row) => row.trades.length > 0);
  const complete = observed.filter(
    (row) => row.summary.complete && finite(row.summary.finance.result)
  );
  const comparable =
    unit === "R" || new Set(complete.map((row) => row.summary.finance.basis.currency)).size <= 1;
  const financial = comparable ? complete : [];
  return {
    best: [...financial].sort((a, b) => b.summary.finance.result! - a.summary.finance.result!)[0],
    worst: [...financial].sort((a, b) => a.summary.finance.result! - b.summary.finance.result!)[0],
    active: [...observed].sort((a, b) => b.trades.length - a.trades.length)[0],
    bestWR: observed
      .filter((row) => finite(row.summary.outcomes.winRate))
      .sort((a, b) => b.summary.outcomes.winRate! - a.summary.outcomes.winRate!)[0],
  };
}
/** RFC4180, lossless raw numbers, empty unknowns; formula-like text is escaped for spreadsheet consumers. */
export function reportsCSV(
  headers: string[],
  rows: (string | number | null | undefined)[][]
): string {
  const cell = (v: string | number | null | undefined) => {
    let s = v == null ? "" : String(v);
    if (typeof v === "string" && /^[\s]*[=+\-@]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };
  return "\uFEFF" + [headers, ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
}
/** Existing Notes contract only. Never synthesize trades or merge overlapping backtests into a fake history. */
export function reportBacktests(notes: Note[], f: ReportFilters, now: Date, zone: string) {
  const range = reportRange(f, now, zone);
  if (!range.valid || f.accounts.length || f.session || f.direction || f.source || f.verification)
    return [];
  return notes.flatMap((note) => {
    const b = readBacktest(note);
    if (
      note.deletedAt ||
      !b ||
      !validDay(b.periodFrom) ||
      !validDay(b.periodTo) ||
      b.periodFrom >= b.periodTo ||
      b.periodTo > dayKeyInZone(now, reportTimezone(zone)) ||
      b.periodTo > range.to ||
      (range.from && b.periodFrom < range.from) ||
      b.setups <= 0 ||
      b.wins + b.losses + b.breakeven !== b.setups
    )
      return [];
    if (
      (f.instrument && normalizeInstrument(b.instrument) !== normalizeInstrument(f.instrument)) ||
      (f.strategy && (b.strategyId || "unknown") !== f.strategy) ||
      (f.search &&
        ![note.title, b.instrument, b.setup]
          .join(" ")
          .toLowerCase()
          .includes(f.search.toLowerCase()))
    )
      return [];
    const complete =
      (!b.wins || (finite(b.avgWinR) && b.avgWinR >= 0)) &&
      (!b.losses || (finite(b.avgLossR) && b.avgLossR <= 0));
    const total = complete ? b.wins * (b.avgWinR || 0) + b.losses * (b.avgLossR || 0) : null;
    return [
      {
        note,
        result: b,
        winRate: b.wins / b.setups,
        averageR: total === null ? null : total / b.setups,
      },
    ];
  });
}
