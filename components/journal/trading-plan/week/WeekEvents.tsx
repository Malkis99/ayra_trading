"use client";

import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { useApp } from "@/lib/context";
import { formatString } from "@/lib/i18n";
import type { WeekEventItem } from "@/lib/journal/types";
import { WEEK_PLAN_LIMITS, weekDays } from "@/lib/journal/week-plan";
import { addButton, removeButton } from "./WeekTextList";

type Props = { weekStartDate: string; todayStr: string; items: WeekEventItem[]; onChange: (items: WeekEventItem[]) => void };

/** Key events of the week, entered by hand: day, optional time, description. */
export function WeekEvents({ weekStartDate, todayStr, items, onChange }: Props) {
  const { dict, lang } = useApp(), t = dict.journal.weekPlan;
  const days = weekDays(weekStartDate);
  const dayName = new Intl.DateTimeFormat(lang === "ru" ? "ru-RU" : "en-US", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  const full = items.length >= WEEK_PLAN_LIMITS.events;
  const patch = (id: string, change: Partial<WeekEventItem>) => onChange(items.map(item => (item.id === id ? { ...item, ...change } : item)));
  return (
    <div className="space-y-3">
      {items.length === 0 && <p className="text-sm text-mu">{t.empty}</p>}
      {items.map((item, idx) => (
        <div key={item.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 border-b border-line/40 pb-3 last:border-0 last:pb-0 sm:grid-cols-[9rem_7rem_minmax(0,1fr)_auto] sm:border-0 sm:pb-0 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:border-b lg:pb-3 lg:last:border-0 lg:last:pb-0 xl:grid-cols-[9rem_7rem_minmax(0,1fr)_auto] xl:border-0 xl:pb-0">
          <select value={item.date} onChange={e => patch(item.id, { date: e.target.value })} aria-label={`${t.eventDay} ${idx + 1}`} className="input min-w-0 text-xs">
            {days.map(day => <option key={day} value={day}>{dayName.format(new Date(`${day}T12:00:00Z`))}</option>)}
          </select>
          <input type="time" value={item.time ?? ""} onChange={e => patch(item.id, { time: e.target.value || undefined })} aria-label={`${t.eventTime} ${idx + 1}`} className="input min-w-0 text-xs" />
          <input
            type="text"
            value={item.text}
            maxLength={WEEK_PLAN_LIMITS.eventText}
            onChange={e => patch(item.id, { text: e.target.value.slice(0, WEEK_PLAN_LIMITS.eventText) })}
            aria-label={`${t.eventText} ${idx + 1}`}
            placeholder={t.eventPlaceholder}
            className="input col-span-2 min-w-0 text-xs sm:col-span-1 lg:col-span-2 xl:col-span-1"
          />
          <button type="button" onClick={() => onChange(items.filter(other => other.id !== item.id))} aria-label={formatString(t.removeEvent, { n: idx + 1 })} className={`${removeButton} justify-self-end`}>
            <Trash2 size={16} aria-hidden="true" />
          </button>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={full} onClick={() => onChange([...items, { id: crypto.randomUUID(), date: days.includes(todayStr) ? todayStr : weekStartDate, text: "" }])} className={addButton}>
          <Plus size={16} aria-hidden="true" />
          <span>{t.addEvent}</span>
        </button>
        {full && <span className="text-xs text-mu">{formatString(t.limitReached, { max: WEEK_PLAN_LIMITS.events })}</span>}
      </div>
    </div>
  );
}
