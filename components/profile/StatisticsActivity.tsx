"use client";

import React, { useId, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { formatString } from "@/lib/i18n";
import { profileActivity, activityCalendarPage } from "@/lib/profile-activity";
import type { ProfileJournalPeriod } from "@/lib/journal/profile-evidence";
import styles from "./ActivityCalendar.module.css";

const action = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-3 text-xs text-vi hover:bg-s2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi disabled:opacity-40 disabled:hover:bg-transparent";
const shades = ["border-line bg-s2/70", "border-vi/30 bg-vi/15", "border-vi/50 bg-vi/30", "border-vi/80 bg-vi/50"];

/** Read-only saved game-day observations. Owner/period remount is controlled by StatsTab. */
export function StatisticsActivity({ period, timezone, asOf }: { period: ProfileJournalPeriod; timezone: string; asOf: string }) {
  const { dict, lang } = useApp(), t = dict.profile.statisticsV2, c = dict.profile.activityCalendar;
  const { gameState } = useGame();
  const data = profileActivity(gameState.dailyStats, period, timezone, asOf);
  const [metric, setMetric] = useState<"quests" | "xp">("quests");
  const [pageIndex, setPageIndex] = useState(0), [selectedDate, setSelectedDate] = useState<string | null>(null);
  const titleId = useId(), legendId = useId();
  const page = data ? activityCalendarPage(gameState.dailyStats, data, metric, pageIndex, period === "7d" ? 7 : period === "30d" ? 30 : 28) : null;
  const days = page?.days ?? [], selected = days.find(day => day.date === selectedDate) ?? days[days.length - 1];
  const date = (key: string, short = false) => new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", ...(short ? {} : { year: "numeric" }), timeZone: "UTC" }).format(new Date(`${key}T12:00:00Z`));
  const number = (value: number) => new Intl.NumberFormat(lang).format(value);
  const valueLabel = (value: number | null) => value === null ? t.noData : formatString(metric === "xp" ? c.xpValue : c.questsValue, { n: number(value) });
  const total = data?.[metric];
  return <section className="min-w-0 space-y-3 rounded-xl border border-line bg-s1/70 p-3" aria-labelledby={titleId} data-testid="statistics-activity">
    <header className="flex flex-wrap items-center justify-between gap-2"><h2 id={titleId} className="text-sm font-semibold">{t.activity}</h2>
      <div role="group" aria-label={t.activity} className="flex gap-1">{(["quests", "xp"] as const).map(value => <button key={value} type="button" aria-pressed={metric === value} onClick={() => setMetric(value)} className={`${action} ${metric === value ? "bg-vi/15 text-tx" : "text-mu"}`}>{value === "quests" ? t.quests : t.questXP}</button>)}</div>
    </header>
    <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs"><strong className="min-w-0 break-words text-xl tabular-nums" data-testid="statistics-activity-value">{total?.value === null || !total ? "—" : number(total.value)}</strong><span className="text-mu">{page && total && formatString(c.coverage, { known: total.known, total: page.totalDays })}</span></div>
    {days.length > 0 && <>
      <div className="flex items-center justify-between gap-2 text-xs text-mu" data-testid="activity-date-range">
        {page!.pageCount > 1 && <button type="button" className={action} aria-label={t.previous} disabled={page!.page === page!.pageCount - 1} onClick={() => setPageIndex(page!.page + 1)}><ChevronLeft size={16} aria-hidden="true"/></button>}
        <span className="min-w-0 flex-1 text-center">{date(days[0].date)} – {date(days[days.length - 1].date)}</span>
        {page!.pageCount > 1 && <button type="button" className={action} aria-label={t.next} disabled={page!.page === 0} onClick={() => setPageIndex(page!.page - 1)}><ChevronRight size={16} aria-hidden="true"/></button>}
      </div>
      <div className={styles.calendar}>
        <div className={`${styles.days} ${period === "7d" ? styles.week : ""}`} role="group" aria-label={c.days} aria-describedby={legendId} data-testid="statistics-activity-grid">
          {days.map(day => <button type="button" key={day.date} onClick={() => setSelectedDate(day.date)} aria-pressed={selected?.date === day.date}
            aria-label={formatString(t.day, { date: date(day.date), value: valueLabel(day.value) })} data-date={day.date} data-value={day.value === null ? "unknown" : day.value} data-level={day.level === null ? "unknown" : day.level}
            className={`${styles.cell} border text-tx transition-colors hover:border-vi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi ${selected?.date === day.date ? "ring-1 ring-vi" : ""} ${day.level === null ? "border-dashed border-line bg-transparent" : shades[day.level]}`}>
            <span className="text-[10px] leading-tight">{date(day.date, true)}</span><span className={`${styles.value} text-xs font-semibold`}>{day.value === null ? "—" : number(day.value)}</span>
          </button>)}
        </div>
      </div>
      <p role="status" aria-live="polite" className="min-h-8 text-xs leading-4 text-mu" data-testid="activity-selected-day">{selected && `${date(selected.date)} · ${valueLabel(selected.value)}`}</p>
    </>}
    {!data ? <p role="status" className="py-4 text-sm text-mu">{c.unavailable}</p> : !data.recordedDays && <p className="py-2 text-xs text-mu">{c.empty}</p>}
    <div id={legendId} className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[10px] text-mu" data-testid="activity-legend">
      <span className="inline-flex items-center gap-1"><span aria-hidden="true" className="h-3 w-3 rounded border border-dashed border-line"/>{c.unknown}</span>
      <span className="inline-flex items-center gap-1"><span aria-hidden="true" className="h-3 w-3 rounded border border-line bg-s2"/>{c.zero}</span>
      <span className="inline-flex items-center gap-1">{c.less}{[1,2,3].map(level => <span key={level} aria-hidden="true" className={`h-3 w-3 rounded border ${shades[level]}`}/>)}{c.more}</span>
    </div>
    <details className="text-xs text-mu"><summary className="flex min-h-11 cursor-pointer items-center rounded text-vi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">{t.sources}</summary><div className="space-y-2 pt-1"><p>{t.activityHint}</p><p>{c.method}</p><p>{c.dates}</p><p>{c.retention}</p></div></details>
  </section>;
}
