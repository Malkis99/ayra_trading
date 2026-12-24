"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Check, ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { addDaysToKey, mondayOfKey, weekdayOfKey } from "@/lib/day-key";
import { formatDate, formatString } from "@/lib/i18n";
import { useJournal } from "@/lib/journal/context";
import { getLocalDateString } from "@/lib/journal/stats";
import { addEntry, changeEntry, ENTRIES_A_DAY, ENTRY_KINDS, ENTRY_TEXT, readEntry, type EntryKind } from "@/lib/companion/desk";
import { block, chip, ChipButton, IconButton, newId, Pick, ring, signed, type PageProps } from "./parts";

const DOT: Record<EntryKind, string> = { plan: "bg-vi", goal: "bg-[#F2B84B]", note: "bg-mu" };
/** A calendar day without a time zone, for its name only. */
const noon = (key: string) => new Date(`${key}T12:00:00Z`);

/** Month of own plans, goals and notes, with the results of the journal behind them. */
export function CalendarPage({ t, w, store, facts, leave }: PageProps) {
  const { lang, showToast } = useApp();
  const { gameState } = useGame();
  const { trades, plans } = useJournal();
  const c = w.calendar, { desk, updateDesk } = store, zone = gameState.profile?.timezone;
  const [day, setDay] = useState(facts.day);
  const [month, setMonth] = useState(facts.day.slice(0, 7));
  const [kind, setKind] = useState<EntryKind>("plan");
  const [text, setText] = useState("");
  const results = useMemo(() => {
    const out: Record<string, { r: number; n: number }> = {};
    for (const x of trades) if (x.status === "closed") {
      const o = (out[getLocalDateString(new Date(x.openedAt), zone)] ??= { r: 0, n: 0 });
      o.n += 1;
      o.r += x.rMultiple ?? 0;
    }
    return out;
  }, [trades, zone]);
  const first = mondayOfKey(`${month}-01`), last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate();
  const cells = Array.from({ length: weekdayOfKey(`${month}-01`) + last > 35 ? 42 : 35 }, (_, i) => addDaysToKey(first, i));
  const turn = (n: number) => setMonth(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)) - 1 + n, 1)).toISOString().slice(0, 7));
  const entries = desk.days[day] ?? [], full = entries.length >= ENTRIES_A_DAY, parsed = readEntry(text);
  const save = (ok: boolean) => { if (!ok) showToast(t.look.failed); return ok; };
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (parsed.text && !full && save(updateDesk((d) => addEntry(d, day, { id: newId("e"), kind, ...parsed, done: false })))) setText("");
  };
  const result = results[day], hasPlan = plans.some((p) => p.date === day);
  const title = formatDate(lang, noon(day), { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  return (
    <div className="space-y-2" data-testid="companion-calendar">
      <div className="flex items-center gap-1">
        <IconButton label={c.prev} onClick={() => turn(-1)}><ChevronLeft size={17} aria-hidden="true" /></IconButton>
        <p className="min-w-0 flex-1 truncate text-center font-semibold first-letter:uppercase" aria-live="polite">{formatDate(lang, noon(`${month}-15`), { month: "long", year: "numeric", timeZone: "UTC" })}</p>
        <IconButton label={c.next} onClick={() => turn(1)}><ChevronRight size={17} aria-hidden="true" /></IconButton>
        <ChipButton onClick={() => { setDay(facts.day); setMonth(facts.day.slice(0, 7)); }}>{c.today}</ChipButton>
      </div>
      <div>
        <div className="mb-1 grid grid-cols-7 text-center text-[11px] text-mu" aria-hidden="true">{t.weekdays.map((x) => <span key={x}>{x}</span>)}</div>
        <div className="grid grid-cols-7 gap-0.5">
          {cells.map((key) => {
            const mine = key.startsWith(month), on = key === day, r = results[key], list = desk.days[key] ?? [];
            return (
              <button key={key} type="button" aria-pressed={on} data-day={key} onClick={() => { setDay(key); if (!mine) setMonth(key.slice(0, 7)); }}
                aria-label={[formatDate(lang, noon(key), { day: "numeric", month: "long", timeZone: "UTC" }), key === facts.day && c.isToday, list.length > 0 && c.has, r && formatString(c.result, { r: signed(r.r), n: r.n })].filter(Boolean).join(", ")}
                className={cn("flex h-11 flex-col items-start justify-between rounded-sm px-1.5 py-1 text-xs tabular-nums transition-colors md:h-9", ring, !mine && "opacity-40", on ? "bg-pri text-white" : r && r.r > 0 ? "bg-success/15" : r && r.r < 0 ? "bg-danger/15" : "bg-s1 hover:bg-s2", key === facts.day && "outline outline-1 -outline-offset-1 outline-vi")}>
                {Number(key.slice(8))}
                <span className="flex h-1.5 gap-[3px]">{ENTRY_KINDS.filter((k) => list.some((e) => e.kind === k)).map((k) => <i key={k} className={cn("h-1.5 w-1.5 rounded-full", on ? "bg-white" : DOT[k], list.every((e) => e.kind !== k || e.done) && "opacity-40")} />)}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className={cn(block, "space-y-2.5")}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <h3 className="font-semibold first-letter:uppercase">{title}{day === facts.day ? `, ${c.isToday}` : ""}</h3>
          <span className="text-xs text-mu">{result ? formatString(c.result, { r: signed(result.r), n: result.n }) : hasPlan ? c.hasPlan : c.noPlan}</span>
        </div>
        {entries.length === 0 ? <p className="text-xs text-mu">{c.empty}</p> : (
          <ul className="space-y-1">
            {entries.map((e) => (
              <li key={e.id} className="flex items-center gap-1.5 rounded-sm bg-s2/60 pl-1" data-testid="companion-entry">
                <button type="button" aria-pressed={e.done} aria-label={`${c.done}: ${e.text}`} onClick={() => save(updateDesk((d) => changeEntry(d, day, e.id, { done: !e.done })))} className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-sm md:h-8 md:w-8", ring)}>
                  <span className={cn("grid h-[18px] w-[18px] place-items-center rounded-full border", e.done ? "border-success bg-success text-ink" : "border-mu")}>{e.done && <Check size={12} strokeWidth={3} aria-hidden="true" />}</span>
                </button>
                <i className={cn("h-1.5 w-1.5 shrink-0 rounded-full", DOT[e.kind])} aria-hidden="true" />
                <span className={cn("min-w-0 flex-1 break-words py-1.5", e.done && "text-mu line-through")}><span className="sr-only">{c.kinds[e.kind]}: </span>{e.at && <b className="mr-1.5 tabular-nums">{e.at}</b>}{e.text}</span>
                <IconButton label={`${c.remove}: ${e.text}`} onClick={() => save(updateDesk((d) => changeEntry(d, day, e.id, null)))}><Trash2 size={14} aria-hidden="true" /></IconButton>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={add} className="space-y-2">
          <div className="flex gap-1.5">{ENTRY_KINDS.map((k) => <Pick key={k} on={kind === k} onClick={() => setKind(k)} className={kind === k ? "" : "bg-s2"}>{c.kinds[k]}</Pick>)}</div>
          <div className="flex gap-1.5">
            <input value={text} onChange={(e) => setText(e.target.value)} maxLength={ENTRY_TEXT + 8} aria-label={c.kinds[kind]} placeholder={c.placeholder} data-testid="companion-entry-text" className="min-h-[44px] min-w-0 flex-1 rounded-sm border border-edge bg-field px-3 text-base text-tx placeholder:text-mu focus:border-vi focus:outline-none md:min-h-[36px] md:text-[13px]" />
            <button type="submit" disabled={!parsed.text || full} className={chip(true)} data-testid="companion-entry-add">{c.add}</button>
          </div>
          <p className="text-[11px] text-mu">{full ? formatString(c.limit, { n: ENTRIES_A_DAY }) : c.hint}</p>
        </form>
      </div>
      <Link href="/journal?tab=plan" onClick={leave} className={chip()}>{c.dayPlan}</Link>
    </div>
  );
}
