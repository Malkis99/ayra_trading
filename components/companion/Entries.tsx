"use client";

import React, { useState } from "react";
import { ArrowRight, Check, Trash2 } from "lucide-react";
import { cn } from "@/components/ui/cn";
import { useApp } from "@/lib/context";
import { formatString } from "@/lib/i18n";
import { addEntry, changeEntry, ENTRIES_A_DAY, ENTRY_TEXT, moveEntry, readEntry, type DeskEntry, type EntryKind } from "@/lib/companion/desk";
import { addDaysToKey } from "@/lib/day-key";
import { moreMessages } from "@/lib/companion/more-messages";
import type { CompanionMessages } from "@/lib/companion/messages";
import type { CompanionStore } from "@/lib/companion/use-companion";
import type { WindowMessages } from "@/lib/companion/window-messages";
import { chip, IconButton, newId, ring } from "./parts";

export const DOT: Record<EntryKind, string> = { plan: "bg-vi", goal: "bg-[#F2B84B]", note: "bg-mu" };
interface Props { t: CompanionMessages; w: WindowMessages; store: CompanionStore; day: string; /** The person's calendar day now. */ today: string }

/** Own entries of one day, ticked and removed in place: the same list on «Today» and in the calendar. */
export function EntryList({ t, w, store, day, today, entries }: Props & { entries: DeskEntry[] }) {
  const { showToast, lang } = useApp();
  const m = moreMessages(lang), to = day < today ? today : addDaysToKey(day, 1), later = day < today ? m.move.today : m.move.tomorrow;
  const c = w.calendar, save = (ok: boolean) => { if (!ok) showToast(t.look.failed); };
  const move = (id: string) => { let gone = false; save(store.updateDesk((d) => { const next = moveEntry(d, day, id, to); gone = !!next; return next ?? d; })); if (!gone) showToast(m.brief.full); };
  return (
    <ul className="space-y-1">
      {entries.map((e) => (
        <li key={e.id} className="flex items-center gap-1.5 rounded-sm bg-s2/60 pl-1" data-testid="companion-entry">
          <button type="button" aria-pressed={e.done} aria-label={`${c.done}: ${e.text}`} onClick={() => save(store.updateDesk((d) => changeEntry(d, day, e.id, { done: !e.done })))} className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-sm md:h-8 md:w-8", ring)}>
            <span className={cn("grid h-[18px] w-[18px] place-items-center rounded-full border", e.done ? "border-success bg-success text-ink" : "border-mu")}>{e.done && <Check size={12} strokeWidth={3} aria-hidden="true" />}</span>
          </button>
          <i className={cn("h-1.5 w-1.5 shrink-0 rounded-full", DOT[e.kind])} aria-hidden="true" />
          <span className={cn("min-w-0 flex-1 break-words py-1.5", e.done && "text-mu line-through")}><span className="sr-only">{c.kinds[e.kind]}: </span>{e.at && <b className="mr-1.5 tabular-nums">{e.at}</b>}{e.text}</span>
          {!e.done && e.kind !== "note" && day >= addDaysToKey(today, -31) && <IconButton label={`${later}: ${e.text}`} onClick={() => move(e.id)}><ArrowRight size={14} aria-hidden="true" /></IconButton>}
          <IconButton label={`${c.remove}: ${e.text}`} onClick={() => save(store.updateDesk((d) => changeEntry(d, day, e.id, null)))}><Trash2 size={14} aria-hidden="true" /></IconButton>
        </li>
      ))}
    </ul>
  );
}

/** One line for a new entry; without a kind of its own, a time makes it a plan and the rest is a note. */
export function EntryForm({ t, w, store, day, kind, hint }: Props & { kind?: EntryKind; hint: string }) {
  const { showToast } = useApp();
  const c = w.calendar, [text, setText] = useState(""), parsed = readEntry(text), full = (store.desk.days[day] ?? []).length >= ENTRIES_A_DAY;
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!parsed.text || full) return;
    if (store.updateDesk((d) => addEntry(d, day, { id: newId("e"), kind: kind ?? (parsed.at ? "plan" : "note"), ...parsed, done: false }))) setText("");
    else showToast(t.look.failed);
  };
  return (
    <form onSubmit={add} className="space-y-2">
      <div className="flex gap-1.5">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={ENTRY_TEXT + 8} aria-label={kind ? c.kinds[kind] : c.quick} placeholder={c.placeholder} data-testid="companion-entry-text" className="min-h-[44px] min-w-0 flex-1 rounded-sm border border-edge bg-field px-3 text-base text-tx placeholder:text-mu focus:border-vi focus:outline-none md:min-h-[36px] md:text-[13px]" />
        <button type="submit" disabled={!parsed.text || full} className={chip(true)} data-testid="companion-entry-add">{c.add}</button>
      </div>
      <p className="text-[11px] text-mu">{full ? formatString(c.limit, { n: ENTRIES_A_DAY }) : hint}</p>
    </form>
  );
}
