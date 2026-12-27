"use client";

import React, { useState } from "react";
import { useApp } from "@/lib/context";
import { formatDate, formatString } from "@/lib/i18n";
import { addDaysToKey } from "@/lib/day-key";
import { addEntry, ALARM_LIMIT, ENTRIES_A_DAY, ENTRY_TEXT } from "@/lib/companion/desk";
import type { CompanionMessages } from "@/lib/companion/messages";
import { REMINDER_LIMIT } from "@/lib/companion/model";
import { moreMessages } from "@/lib/companion/more-messages";
import type { PlaceId } from "@/lib/companion/places";
import { placeByName, readLine, type Said } from "@/lib/companion/say";
import type { CompanionStore } from "@/lib/companion/use-companion";
import type { WindowMessages } from "@/lib/companion/window-messages";
import { chip, newId } from "./parts";

/** One line for everything: a task, an alarm, a timer, a reminder, a sum or a place. What will happen is shown first. */
export function SayLine({ t, w, store, day, show }: { t: CompanionMessages; w: WindowMessages; store: CompanionStore; day: string; show: (id: PlaceId) => void }) {
  const { lang, showToast } = useApp();
  const l = moreMessages(lang).line, [text, setText] = useState(""), said = readLine(text, day), place = said?.do === "open" ? placeByName(w, said.find) : null;
  const dayName = (key: string) => (key === day ? l.today : key === addDaysToKey(day, 1) ? l.tomorrow : formatDate(lang, new Date(`${key}T12:00:00Z`), { day: "numeric", month: "long", timeZone: "UTC" }));
  const will = (x: Said) => x.do === "entry" ? formatString(l.entry, { day: dayName(x.day), text: `${x.at} ${x.text}`.trim() }) : x.do === "alarm" ? formatString(l.alarm, { at: x.at }) + (x.label && `, ${x.label}`) : x.do === "timer" ? formatString(l[x.kind], { n: x.min })
    : x.do === "daily" ? formatString(l.daily, { at: x.at, text: x.text }) : x.do === "sum" ? formatString(l.sum, { result: x.result }) : place ? formatString(l.open, { place: w.guide.places[place][0] }) : l.nowhere;
  const run = (e: React.FormEvent) => {
    e.preventDefault();
    if (!said || (said.do === "open" && !place)) return;
    if (said.do === "open") { setText(""); return show(place!); }
    if (said.do === "sum") return setText(said.result.replace(/ /g, ""));
    const { desk, settings } = store;
    if (said.do === "entry" ? (desk.days[said.day]?.length ?? 0) >= ENTRIES_A_DAY : said.do === "alarm" ? desk.alarms.length >= ALARM_LIMIT : said.do === "daily" && settings.reminders.length >= REMINDER_LIMIT) return showToast(l.limit);
    const now = Date.now(), ok = said.do === "entry" ? store.updateDesk((d) => addEntry(d, said.day, { id: newId("e"), kind: said.at || said.day !== day ? "plan" : "note", at: said.at, text: said.text, done: false }))
      : said.do === "alarm" ? store.updateDesk((d) => ({ ...d, alarms: [...d.alarms, { id: newId("a"), at: said.at, label: said.label, days: [], on: true, made: now, last: "" }] }))
        : said.do === "timer" ? store.updateDesk((d) => ({ ...d, timer: { kind: said.kind, end: now + said.min * 60_000, total: said.min * 60_000 } }))
          : store.update({ reminders: [...settings.reminders, { id: newId("r"), text: said.text, at: said.at, days: [] }] });
    if (!ok) return showToast(t.look.failed);
    setText("");
    if (said.do !== "entry" || said.day !== day) showToast(said.do === "timer" ? l.started : `${l.saved}. ${will(said)}`);
  };
  return (
    <form onSubmit={run} className="space-y-2" data-testid="companion-say">
      <div className="flex gap-1.5">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={ENTRY_TEXT + 40} aria-label={l.label} placeholder={l.placeholder} enterKeyHint="done" autoComplete="off" data-testid="companion-entry-text" className="min-h-[44px] min-w-0 flex-1 rounded-sm border border-edge bg-field px-3 text-base text-tx placeholder:text-mu focus:border-vi focus:outline-none md:min-h-[36px] md:text-[13px]" />
        <button type="submit" disabled={!said || (said.do === "open" && !place)} className={chip(true)} data-testid="companion-entry-add">{l.run}</button>
      </div>
      <p className="min-h-[2.6em] break-words text-[11px] text-mu" role="status" data-testid="companion-will">{said ? <span className="text-vi">{will(said)}</span> : l.hint}</p>
    </form>
  );
}
