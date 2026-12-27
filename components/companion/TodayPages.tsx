"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Check, Trash2 } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { cn } from "@/components/ui/cn";
import { Character } from "@/components/Character";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { xpForNextLevel } from "@/lib/game";
import { TITLES_CATALOG, titleDisplayName } from "@/lib/titles";
import { formatNumber, formatString } from "@/lib/i18n";
import { clockOf } from "@/lib/market/sessions";
import { normalizeReminder, REMINDER_LIMIT, REMINDER_TEXT } from "@/lib/companion/model";
import type { CompanionMessages } from "@/lib/companion/messages";
import { candidates, daysInRow, markDone, plannedOn, reminderDone, type Nudge, type NudgeAction } from "@/lib/companion/nudges";
import type { CompanionStore as Store } from "@/lib/companion/use-companion";
import type { CompanionFacts } from "@/lib/companion/use-facts";
import { useJournal } from "@/lib/journal/context";
import { dayMessages } from "@/lib/journal/day-messages";
import { dayStatus, readiness, READY_STEPS } from "@/lib/journal/trading-day";
import type { DayPlanStore } from "@/lib/journal/use-day-plan";
import { NudgeActions, nudgeText } from "./NudgeParts";
import { EntryList } from "./Entries";
import { SayLine } from "./SayLine";
import { moreMessages } from "@/lib/companion/more-messages";
import type { CompanionTab } from "./ui-event";
import type { PlaceId } from "@/lib/companion/places";
import { addDaysToKey } from "@/lib/day-key";
import { block, ChipButton, Head } from "./parts";
import type { WindowMessages } from "@/lib/companion/window-messages";

/** The person first: their own character, name, title and level, exactly as on the profile. */
function PersonCard({ t, onClose }: { t: CompanionMessages; onClose: () => void }) {
  const { dict, lang } = useApp();
  const { gameState } = useGame();
  const next = xpForNextLevel(gameState.level);
  const title = TITLES_CATALOG.find((x) => x.id === gameState.selectedTitle) || TITLES_CATALOG[0];
  return (
    <Link href="/profile" onClick={onClose} aria-label={`${t.now.profile}: ${gameState.name}`} data-testid="companion-person" className="flex items-center gap-3 rounded-[11px] bg-s1 p-3 transition-colors hover:bg-s2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">
      <span aria-hidden="true" className="grid h-14 w-12 shrink-0 place-items-center overflow-hidden rounded-sm bg-pri/20"><Character appearance={gameState.profile.appearance} equipment={gameState.equipment} size="avatar" /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-serif text-base font-bold text-tx">{gameState.name}</span>
        <span className="block truncate text-xs font-semibold text-vi">{titleDisplayName(dict, title.id)}</span>
        <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-s2"><span className="block h-full rounded-full bg-gradient-to-r from-pri to-vi" style={{ width: `${Math.min(100, Math.round((gameState.xp / next) * 100))}%` }} /></span>
        <span className="mt-1 flex flex-wrap justify-between gap-x-3 text-[11px] text-mu"><span>{formatString(t.now.level, { level: gameState.level })}</span><span className="tabular-nums">{formatString(t.now.xp, { xp: formatNumber(lang, gameState.xp), next: formatNumber(lang, next) })}</span></span>
      </span>
    </Link>
  );
}

function Fact({ label, value, href, onClose, warn }: { label: string; value: string; href: string; onClose: () => void; warn?: boolean }) {
  return (
    <Link href={href} onClick={onClose} className="min-w-0 rounded-[11px] bg-s1 p-2.5 transition-colors hover:bg-s2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">
      <span className="block text-[11px] text-mu">{label}</span>
      <span className={cn("block break-words text-sm font-semibold", warn ? "text-danger" : "text-tx")}>{value}</span>
    </Link>
  );
}

/** The trading day in one line: its status, the focus and what is still to prepare. */
function DayCard({ day, onDay, streak }: { day: DayPlanStore; onDay: () => void; /** «Days with a plan in a row»; empty: nothing to say. */ streak: string }) {
  const { lang } = useApp();
  const { trades } = useJournal();
  const m = dayMessages(lang), status = dayStatus(day.plan) ?? "prep", steps = readiness(day.plan, trades.filter((x) => x.status === "open").length), n = READY_STEPS.filter((s) => steps[s]).length;
  return (
    <section aria-label={m.title} data-testid="companion-day-card" data-status={status} className="flex items-center gap-3 rounded-[11px] bg-s1 p-3">
      <span className="min-w-0 flex-1"><span className="block text-[11px] text-mu">{m.title}</span><span className="block font-semibold">{m.status[status]}</span><span className="block break-words text-xs text-mu">{day.plan?.day?.focus || (n === READY_STEPS.length ? m.readyAll : formatString(m.ready, { n, all: READY_STEPS.length }))}</span>{streak && <span className="mt-0.5 block text-xs text-success" data-testid="companion-plan-days">{streak}</span>}</span>
      <ChipButton strong onClick={onDay} data-testid="companion-day-open">{m.open}</ChipButton>
    </section>
  );
}

export function NowTab({ t, w, store, facts, onAction, onClose, day, onDay, go, show }: { t: CompanionMessages; w: WindowMessages; store: Store; facts: CompanionFacts; onAction: (a: NudgeAction, n: Nudge) => void; onClose: () => void; day: DayPlanStore; onDay: () => void; go: (tab: CompanionTab) => void; show: (id: PlaceId) => void }) {
  const { gameState } = useGame();
  const { lang, showToast } = useApp();
  const more = moreMessages(lang), due = store.settings.reminders.filter((r) => plannedOn(r, facts.day));
  const n = t.now, { settings, state } = store;
  const list = candidates(settings, { ...state, met: true }, facts);
  const time = (at: number) => clockOf(at, facts.zone);
  const open = facts.openSessions[0];
  const session = open ? formatString(n.sessionOpen, { name: facts.openSessions.map((s) => t.sessions[s.id]).join(", "), time: time(Math.min(...facts.openSessions.map((s) => s.end))) })
    : facts.trading && facts.session ? formatString(n.sessionNext, { name: t.sessions[facts.session.id], time: time(facts.session.at) }) : n.sessionNone;
  return (
    <div className="space-y-3">
      <PersonCard t={t} onClose={onClose} />
      <div className="grid grid-cols-2 gap-2">{([["brief", more.brief.title], ["mine", more.mine.title]] as const).map(([id, name]) => <ChipButton key={id} onClick={() => go(id)} data-testid={`companion-${id}-open`} className="w-full">{name}</ChipButton>)}</div>
      <DayCard day={day} onDay={onDay} streak={facts.pulse.planDays > 1 ? formatString(w.planDays, { n: facts.pulse.planDays }) : ""} />
      <section aria-label={n.next} className="space-y-2" data-testid="companion-today">
        <h3 className="px-1 text-xs text-mu">{n.next}</h3>
        {list.length === 0 ? <p className="rounded-[11px] bg-s1 p-3 text-mu">{n.nothing}</p> : (
          <ul className="space-y-2">{list.map((x) => <li key={x.key} className="space-y-2 rounded-[11px] border-l-[3px] border-vi bg-s1 p-3" data-nudge={x.id}><p className="break-words text-sm text-tx">{nudgeText(t, x, settings, gameState.name)}</p><NudgeActions nudge={{ ...x, actions: x.actions.filter((a) => a !== "later") }} t={t} onAction={onAction} /></li>)}</ul>
        )}
      </section>
      {due.length > 0 && (
        <section aria-label={more.habit.today} className="space-y-1.5" data-testid="companion-due">
          <Head>{more.habit.today}</Head>
          <div className="flex flex-wrap gap-1.5">
            {due.map((r) => { const done = reminderDone(state, facts.day, r.id); return <ChipButton key={r.id} strong={done} aria-pressed={done} onClick={() => { if (!store.updateState((s) => markDone(s, facts.day, r.id, !done))) showToast(t.look.failed); }}>{done && <Check size={14} className="mr-1.5 shrink-0" aria-hidden="true" />}<span className="min-w-0 break-words text-left">{r.at} {r.text}</span></ChipButton>; })}
          </div>
        </section>
      )}
      <section aria-label={w.calendar.quick} className="space-y-1.5" data-testid="companion-quick">
        <Head>{w.calendar.quick}</Head>
        <div className={cn(block, "space-y-2")}>
          {(store.desk.days[facts.day] ?? []).length > 0 && <EntryList t={t} w={w} store={store} day={facts.day} today={facts.day} entries={store.desk.days[facts.day]} />}
          <SayLine t={t} w={w} store={store} day={facts.day} show={show} />
        </div>
      </section>
      <div className="grid grid-cols-2 gap-2">
        <Fact label={n.plan} value={facts.hasPlan ? n.planYes : n.planNo} href="/journal?tab=plan" onClose={onClose} />
        <Fact label={n.quests} value={facts.rest ? n.questsRest : formatString(n.questsDone, { done: facts.questsDone, total: facts.questsTotal })} href="/quests" onClose={onClose} />
        <Fact label={n.trades} value={String(facts.tradesToday)} href="/journal?tab=trades" onClose={onClose} />
        {facts.limitPct !== null ? <Fact label={n.limit} value={formatString(n.limitUsed, { pct: Math.round(facts.limitPct) })} href="/journal?tab=accounts" onClose={onClose} warn={facts.limitPct >= 80} /> : <Fact label={n.review} value={String(facts.unreviewed)} href="/journal?tab=trades" onClose={onClose} />}
        <Fact label={n.session} value={session} href="/market" onClose={onClose} />
        <Fact label={n.news} value={facts.news ? formatString(n.newsAt, { title: facts.news.title, time: time(facts.news.at) }) : facts.newsStatus === "ready" ? n.newsNone : facts.newsStatus === "unknown" ? n.newsUnknown : n.newsLoading} href="/market?tab=calendar" onClose={onClose} />
      </div>
    </div>
  );
}

export function RemindersTab({ t, store, facts }: { t: CompanionMessages; store: Store; facts: CompanionFacts }) {
  const { showToast, lang } = useApp();
  const h = moreMessages(lang).habit;
  const r = t.reminders, { settings, state, update, updateState } = store;
  const [text, setText] = useState(""), [at, setAt] = useState("09:00"), [days, setDays] = useState<number[]>([]);
  const next = normalizeReminder({ id: `r_${Date.now().toString(36)}_${settings.reminders.length}`, text, at, days });
  const check = (saved: boolean) => { if (!saved) showToast(t.look.failed); };
  const full = settings.reminders.length >= REMINDER_LIMIT;
  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!next || full) return;
    if (!update({ reminders: [...settings.reminders, next] })) return showToast(t.look.failed);
    setText("");
    setDays([]);
  };
  return (
    <div className="space-y-3" data-testid="companion-reminders">
      <form onSubmit={add} className="space-y-3 rounded-[11px] bg-s1 p-3">
        <Input label={r.text} value={text} maxLength={REMINDER_TEXT} placeholder={r.placeholder} onChange={(e) => setText(e.target.value)} data-testid="companion-reminder-text" />
        <div className="flex flex-wrap items-end gap-3">
          <Input label={r.time} type="time" value={at} onChange={(e) => setAt(e.target.value)} containerClassName="w-32" data-testid="companion-reminder-time" />
          <div role="group" aria-label={r.days} className="min-w-0 flex-1 basis-56">
            <p className="mb-1.5 text-xs font-semibold text-tx" aria-hidden="true">{r.days}: <span className="font-normal text-mu">{days.length ? [...days].sort().map((d) => t.weekdays[d]).join(", ") : r.everyDay}</span></p>
            <div className="grid grid-cols-7 gap-1">
              {t.weekdays.map((d, i) => <button key={d} type="button" aria-pressed={days.includes(i)} onClick={() => setDays((x) => (x.includes(i) ? x.filter((y) => y !== i) : [...x, i]))} className={cn("min-h-[44px] rounded-sm border text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi", days.includes(i) ? "border-vi bg-vi/20 text-tx" : "border-edge bg-field text-mu hover:text-tx")}>{d}</button>)}
            </div>
          </div>
        </div>
        <Button type="submit" disabled={!next || full} data-testid="companion-reminder-add">{r.add}</Button>
        <p className="text-xs text-mu">{r.siteOnly} {full && formatString(r.limit, { n: REMINDER_LIMIT })}</p>
      </form>
      <section aria-label={r.title}>
        {settings.reminders.length === 0 ? <p className="text-sm text-mu">{r.empty}</p> : (
          <ul className="space-y-2">
            {[...settings.reminders].sort((a, b) => a.at.localeCompare(b.at)).map((x) => {
              const done = reminderDone(state, facts.day, x.id), row = daysInRow(state, x, facts.day);
              const week = Array.from({ length: 7 }, (_, i) => addDaysToKey(facts.day, i - 6)).filter((d) => plannedOn(x, d)).map((d) => reminderDone(state, d, x.id));
              return (
                <li key={x.id} className="flex items-center gap-2 rounded-[10px] bg-s1 p-1.5" data-testid="companion-reminder">
                  <button type="button" aria-pressed={done} aria-label={`${r.done}: ${x.text}`} title={r.done} onClick={() => check(updateState((s) => markDone(s, facts.day, x.id, !done)))} className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-sm border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi", done ? "border-success/60 bg-success/15 text-success" : "border-edge text-mu hover:text-tx")}><Check size={16} aria-hidden="true" /></button>
                  <span className="min-w-0 flex-1"><span className={cn("block break-words text-sm", done ? "text-mu" : "text-tx")}>{x.text}</span><span className="block text-[11px] text-mu">{x.at} · {x.days.length ? x.days.map((d) => t.weekdays[d]).join(", ") : r.everyDay}{row > 1 && <b className="ml-2 font-semibold text-success">{formatString(h.row, { n: row })}</b>}</span><span role="img" aria-label={formatString(h.week, { n: week.filter(Boolean).length })} className="mt-1 flex gap-1">{week.map((ok, i) => <i key={i} className={cn("h-1.5 w-1.5 rounded-full", ok ? "bg-success" : "bg-line")} />)}</span></span>
                  <button type="button" aria-label={`${r.remove}: ${x.text}`} title={r.remove} onClick={() => check(update({ reminders: settings.reminders.filter((y) => y.id !== x.id) }))} className="grid h-11 w-11 shrink-0 place-items-center rounded-sm text-mu hover:bg-s2 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi"><Trash2 size={16} aria-hidden="true" /></button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

