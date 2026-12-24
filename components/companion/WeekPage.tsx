"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, TrendingDown, TrendingUp } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { useApp } from "@/lib/context";
import { insightMessages } from "@/lib/companion/insight-messages";
import { findPatterns, MIN_GROUP, PATTERN_DAYS, weekSum, type Pattern } from "@/lib/companion/insights";
import { addDaysToKey, mondayOfKey } from "@/lib/day-key";
import { formatString } from "@/lib/i18n";
import { addItem, CHECKLIST_TEXT, DAILY_RULES, itemRef, repeatItem, rulesFull } from "@/lib/journal/checklist";
import { useJournal } from "@/lib/journal/context";
import { dayMessages } from "@/lib/journal/day-messages";
import { resultDay } from "@/lib/journal/overview";
import type { DayPlanStore } from "@/lib/journal/use-day-plan";
import { block, chip, ChipButton, Head, IconButton, Pick, signed, type PageProps } from "./parts";

const tone = (v: number) => (v > 0 ? "text-success" : v < 0 ? "text-danger" : "text-tx");

/** The sum of a week and what repeats in the last months: only counting over the Journal's own records. */
export function WeekPage({ t, facts, leave, day }: PageProps & { day: DayPlanStore }) {
  const { lang, dict, showToast } = useApp();
  const { trades, strategies, weekPlans } = useJournal();
  const m = insightMessages(lang), zone = day.timezone, today = mondayOfKey(day.date);
  const [view, setView] = useState<"week" | "patterns">("week"), [picked, setPicked] = useState<string | null>(null);
  const monday = picked ?? today, half = Math.floor(facts.now / 1_800_000) * 1_800_000 + 1_800_000;
  const first = useMemo(() => trades.reduce((min, x) => { const d = mondayOfKey(resultDay(x, zone)); return d < min ? d : min; }, today), [trades, zone, today]);
  const week = useMemo(() => weekSum(trades, day.plans, weekPlans, zone, monday), [trades, day.plans, weekPlans, zone, monday]);
  const patterns = useMemo(() => (view === "patterns" ? findPatterns(trades, day.plans, zone, half) : null), [view, trades, day.plans, zone, half]);
  const mistakes = dict.journal.mistakes as Record<string, string>, emotions = dict.journal.emotions as Record<string, string>;
  const date = (d: string, long = false) => new Intl.DateTimeFormat(lang === "ru" ? "ru-RU" : "en-GB", { day: "numeric", month: long ? "long" : "short", timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
  const r = (v: number) => `${signed(v)} R`;

  const nameOf = (p: Pattern) =>
    p.kind === "session" ? t.sessions[p.key] ?? p.key : p.kind === "weekday" ? t.weekdays[Number(p.key)] : p.kind === "strategy" ? strategies.find((s) => s.id === p.key)?.name || m.otherName
      : p.kind === "mistake" ? mistakes[p.key] ?? p.key : p.kind === "emotion" ? emotions[p.key] ?? p.key : p.key;
  const ruleOf = (p: Pattern) => (p.gap < 0 ? formatString(m.rules[p.kind], { x: nameOf(p) }).slice(0, CHECKLIST_TEXT) : "");
  const add = async (text: string) => {
    const out = await day.write((plan) => (plan.checklist.some((i) => i.text === text) ? plan : addItem(plan, text)));
    showToast(out === "saved" ? m.added : dayMessages(lang)[out]);
  };
  const makeDaily = async (text: string) => {
    if (day.plan && rulesFull(day.plan)) return showToast(formatString(dayMessages(lang).list.dailyFull, { n: DAILY_RULES }));
    const out = await day.write((plan) => { const i = plan.checklist.findIndex((x) => x.text === text); return i < 0 ? null : repeatItem(plan, itemRef(plan.checklist[i], i), true); });
    showToast(out === "saved" ? m.dailyDone : dayMessages(lang)[out]);
  };
  const row = (label: string, value: React.ReactNode, color?: string) => <div key={label} className="flex items-baseline justify-between gap-3"><dt className="text-xs text-mu">{label}</dt><dd className={cn("text-right text-sm font-semibold tabular-nums", color)}>{value}</dd></div>;
  const list = (rows: Pattern[], title: string, up: boolean) => rows.length > 0 && (
    <React.Fragment key={title}>
      <Head>{title}</Head>
      <ul className="space-y-1.5">
        {rows.map((p) => {
          const rule = ruleOf(p), mine = rule ? day.plan?.checklist.find((i) => i.text === rule) : undefined;
          return (
            <li key={`${p.kind}|${p.key}`} data-pattern={p.kind} data-key={p.key} className={cn(block, "space-y-1.5")}>
              <p className="flex items-start gap-2 font-semibold">{up ? <TrendingUp size={16} className="mt-0.5 shrink-0 text-success" aria-hidden="true" /> : <TrendingDown size={16} className="mt-0.5 shrink-0 text-danger" aria-hidden="true" />}<span className="min-w-0 break-words">{formatString(m.names[p.kind], { x: nameOf(p) })}</span></p>
              <p className="text-xs text-mu">{formatString(m.row, { avg: signed(p.avg), n: p.n, rest: signed(p.restAvg), restN: p.restN })} {p.steady ? m.steady : m.early}.</p>
              {rule && (mine ? <div className="flex flex-wrap items-center gap-2"><p className="text-xs text-mu" role="status">{mine.daily ? m.hasDaily : m.has}</p>{!mine.daily && <ChipButton disabled={!day.can} onClick={() => void makeDaily(rule)}>{m.daily}</ChipButton>}</div> : <ChipButton disabled={!day.can} onClick={() => void add(rule)}>{m.add}</ChipButton>)}
            </li>
          );
        })}
      </ul>
    </React.Fragment>
  );

  return (
    <div className="space-y-2" data-testid="companion-week" data-week={monday}>
      <div role="group" aria-label={m.tabs.label} className="grid grid-cols-2 gap-1.5"><Pick on={view === "week"} onClick={() => setView("week")}>{m.tabs.week}</Pick><Pick on={view === "patterns"} onClick={() => setView("patterns")}>{m.tabs.patterns}</Pick></div>
      {view === "week" && <>
        <section aria-label={m.tabs.week} className={cn(block, "space-y-2.5")}>
          <div className="flex items-center gap-1">
            <IconButton label={m.prev} disabled={monday <= first} className="disabled:opacity-30" onClick={() => setPicked(addDaysToKey(monday, -7))}><ChevronLeft size={16} aria-hidden="true" /></IconButton>
            <div className="min-w-0 flex-1 text-center" role="status"><p className="text-xs text-mu">{monday === today ? `${m.thisWeek}, ` : ""}{date(week.monday)} – {date(week.sunday)}</p>
              <p className={cn("text-lg font-semibold tabular-nums", week.closed > week.unknown && tone(week.netR))} data-testid="companion-week-r">{week.closed === 0 ? <span className="text-sm">{m.empty}</span> : week.closed > week.unknown ? r(week.netR) : "–"}</p></div>
            <IconButton label={m.next} disabled={monday >= today} className="disabled:opacity-30" onClick={() => { const next = addDaysToKey(monday, 7); setPicked(next >= today ? null : next); }}><ChevronRight size={16} aria-hidden="true" /></IconButton>
          </div>
          <dl className="space-y-1.5">
            {week.closed > 0 && row(m.closed, week.closed)}{week.closed > 0 && row(m.wins, `${week.wins} / ${week.closed}`)}{row(m.entries, week.entries)}
            {week.before !== null && row(m.before, r(week.before), tone(week.before))}
            {week.best && row(m.best, `${date(week.best.date)}, ${r(week.best.r)}`)}{week.worst && row(m.worst, `${date(week.worst.date)}, ${r(week.worst.r)}`)}
            {row(m.planned, week.planned)}{row(m.closedDays, week.closedDays)}{week.unfilled > 0 && row(m.unfilled, week.unfilled)}
          </dl>
          {week.unknown > 0 && <p className="text-xs text-mu">{formatString(m.unknown, { n: week.unknown })}</p>}
          {week.followed.yes + week.followed.partly + week.followed.no > 0 && <p className="text-xs text-mu">{formatString(m.followed, week.followed)}</p>}
          {week.unfilled > 0 && <Link href="/journal?tab=trades" onClick={leave} className={chip()}>{m.toTrades}</Link>}
        </section>
        {week.closed > 0 && <><Head>{m.mistakes}</Head><section className={block}>{week.mistakes.length === 0 ? <p className="text-xs text-mu">{m.noMistakes}</p> : <dl className="space-y-1.5">{week.mistakes.slice(0, 4).map((x) => row(mistakes[x.id] ?? x.id, formatString(m.mistakeRow, { n: x.n, r: signed(x.r) })))}</dl>}</section></>}
        <Head>{m.lessons}</Head>
        <section className={cn(block, "space-y-1.5")}>{week.lessons.length === 0 ? <p className="text-xs text-mu">{m.noLessons}</p> : week.lessons.map((x) => <p key={x.date} className="break-words text-sm"><span className="text-xs text-mu">{date(x.date)}: </span>{x.text}</p>)}</section>
        {(week.goals.length > 0 || week.tasks || week.summary) && <><Head>{m.goals}</Head><section className={cn(block, "space-y-1.5 text-sm")}>
          {week.goals.length > 0 && <ul className="list-disc space-y-1 pl-4">{week.goals.map((g, i) => <li key={i} className="break-words">{g}</li>)}</ul>}
          {week.tasks && <p className="text-xs text-mu">{formatString(m.tasks, week.tasks)}</p>}
          {week.summary && <p className="break-words"><span className="block text-xs text-mu">{m.summary}</span>{week.summary}</p>}
        </section></>}
        <Link href={`/journal?tab=plan&view=week${monday === today ? "" : `&date=${monday}`}`} onClick={leave} className={chip()} data-testid="companion-week-plan">{m.toWeek}</Link>
      </>}
      {patterns && <>
        <p className="px-1 text-xs text-mu" role="status">{formatString(m.from, { days: PATTERN_DAYS, n: patterns.n })}. {patterns.unknown > 0 && formatString(m.unknownAll, { n: patterns.unknown })}</p>
        {patterns.found.length === 0 && <p className={cn(block, "text-sm")} data-testid="companion-patterns-none">{patterns.n < MIN_GROUP * 2 ? formatString(m.few, { min: MIN_GROUP }) : m.none}</p>}
        {list(patterns.found.filter((p) => p.gap > 0).slice(0, 5), m.up, true)}
        {list(patterns.found.filter((p) => p.gap < 0).slice(0, 5), m.down, false)}
        <p className="px-1 text-[11px] text-mu">{m.note}</p>
      </>}
    </div>
  );
}
