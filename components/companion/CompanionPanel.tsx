"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Trash2 } from "lucide-react";
import { Button, Drawer, Input, Segmented, Tabs, Toggle } from "@/components/ui";
import { cn } from "@/components/ui/cn";
import { Character } from "@/components/Character";
import { useApp } from "@/lib/context";
import { useGame } from "@/lib/game-context";
import { xpForNextLevel } from "@/lib/game";
import { TITLES_CATALOG, titleDisplayName } from "@/lib/titles";
import { formatNumber, formatString } from "@/lib/i18n";
import { clockOf } from "@/lib/market/sessions";
import { COMPANION_MANNERS, COMPANION_OFTEN, normalizeReminder, REMINDER_LIMIT, REMINDER_TEXT, wearUnlocked, type CompanionManner, type CompanionMood, type CompanionOften, type CompanionSettings } from "@/lib/companion/model";
import { companionMessages, type CompanionMessages } from "@/lib/companion/messages";
import { candidates, markDone, reminderDone, setMute, type Nudge, type NudgeAction } from "@/lib/companion/nudges";
import { speak } from "@/lib/companion/speech";
import type { useCompanion } from "@/lib/companion/use-companion";
import type { CompanionFacts } from "@/lib/companion/use-facts";
import { Companion } from "./Companion";
import { CompanionLook } from "./CompanionLook";
import { GateTab } from "./GateTab";
import { companionName, NudgeActions, nudgeText } from "./NudgeParts";
import type { CompanionTab } from "./ui-event";

type Store = ReturnType<typeof useCompanion>;
const TABS: CompanionTab[] = ["now", "gate", "reminders", "look", "settings"];

/** The person first: their own character, name, title and level, exactly as on the profile. */
function PersonCard({ t, onClose }: { t: CompanionMessages; onClose: () => void }) {
  const { dict, lang } = useApp();
  const { gameState } = useGame();
  const next = xpForNextLevel(gameState.level);
  const title = TITLES_CATALOG.find((x) => x.id === gameState.selectedTitle) || TITLES_CATALOG[0];
  return (
    <Link href="/profile" onClick={onClose} aria-label={`${t.now.profile}: ${gameState.name}`} data-testid="companion-person" className="flex items-center gap-3 rounded-xl border border-line bg-s2/40 p-3 transition-colors hover:border-vi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">
      <span aria-hidden="true" className="grid h-14 w-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-pri/20"><Character appearance={gameState.profile.appearance} equipment={gameState.equipment} size="avatar" /></span>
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
    <Link href={href} onClick={onClose} className="min-w-0 rounded-xl border border-line bg-s2/40 p-2.5 transition-colors hover:border-vi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">
      <span className="block text-[11px] text-mu">{label}</span>
      <span className={cn("block break-words text-sm font-semibold", warn ? "text-danger" : "text-tx")}>{value}</span>
    </Link>
  );
}

function NowTab({ t, store, facts, onAction, onClose }: { t: CompanionMessages; store: Store; facts: CompanionFacts; onAction: (a: NudgeAction, n: Nudge) => void; onClose: () => void }) {
  const { gameState } = useGame();
  const n = t.now, { settings, state } = store;
  const list = candidates(settings, { ...state, met: true }, facts);
  const time = (at: number) => clockOf(at, facts.zone);
  const open = facts.openSessions[0];
  const session = open ? formatString(n.sessionOpen, { name: facts.openSessions.map((s) => t.sessions[s.id]).join(", "), time: time(Math.min(...facts.openSessions.map((s) => s.end))) })
    : facts.trading && facts.session ? formatString(n.sessionNext, { name: t.sessions[facts.session.id], time: time(facts.session.at) }) : n.sessionNone;
  return (
    <div className="space-y-4">
      <PersonCard t={t} onClose={onClose} />
      <section aria-label={n.next} className="space-y-2" data-testid="companion-today">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-mu">{n.next}</h3>
        {list.length === 0 ? <p className="text-sm text-mu">{n.nothing}</p> : (
          <ul className="space-y-2">{list.map((x) => <li key={x.key} className="space-y-2 rounded-xl border border-line bg-s1/70 p-3" data-nudge={x.id}><p className="break-words text-sm text-tx">{nudgeText(t, x, settings, gameState.name)}</p><NudgeActions nudge={{ ...x, actions: x.actions.filter((a) => a !== "later") }} t={t} onAction={onAction} /></li>)}</ul>
        )}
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

function RemindersTab({ t, store, facts }: { t: CompanionMessages; store: Store; facts: CompanionFacts }) {
  const { showToast } = useApp();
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
    <div className="space-y-4" data-testid="companion-reminders">
      <form onSubmit={add} className="space-y-3 rounded-xl border border-line bg-s2/40 p-3">
        <Input label={r.text} value={text} maxLength={REMINDER_TEXT} placeholder={r.placeholder} onChange={(e) => setText(e.target.value)} data-testid="companion-reminder-text" />
        <div className="flex flex-wrap items-end gap-3">
          <Input label={r.time} type="time" value={at} onChange={(e) => setAt(e.target.value)} containerClassName="w-32" data-testid="companion-reminder-time" />
          <div role="group" aria-label={r.days} className="min-w-0 flex-1 basis-56">
            <p className="mb-1.5 text-xs font-semibold text-tx" aria-hidden="true">{r.days}: <span className="font-normal text-mu">{days.length ? [...days].sort().map((d) => t.weekdays[d]).join(", ") : r.everyDay}</span></p>
            <div className="grid grid-cols-7 gap-1">
              {t.weekdays.map((d, i) => <button key={d} type="button" aria-pressed={days.includes(i)} onClick={() => setDays((x) => (x.includes(i) ? x.filter((y) => y !== i) : [...x, i]))} className={cn("min-h-[44px] rounded-lg border text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi", days.includes(i) ? "border-vi bg-vi/20 text-tx" : "border-edge bg-field text-mu hover:text-tx")}>{d}</button>)}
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
              const done = reminderDone(state, facts.day, x.id);
              return (
                <li key={x.id} className="flex items-center gap-2 rounded-xl border border-line bg-s1/70 p-2" data-testid="companion-reminder">
                  <button type="button" aria-pressed={done} aria-label={`${r.done}: ${x.text}`} title={r.done} onClick={() => check(updateState((s) => markDone(s, facts.day, x.id, !done)))} className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-lg border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi", done ? "border-success/60 bg-success/15 text-success" : "border-edge text-mu hover:text-tx")}><Check size={16} aria-hidden="true" /></button>
                  <span className="min-w-0 flex-1"><span className={cn("block break-words text-sm", done ? "text-mu" : "text-tx")}>{x.text}</span><span className="block text-[11px] text-mu">{x.at} · {x.days.length ? x.days.map((d) => t.weekdays[d]).join(", ") : r.everyDay}</span></span>
                  <button type="button" aria-label={`${r.remove}: ${x.text}`} title={r.remove} onClick={() => check(update({ reminders: settings.reminders.filter((y) => y.id !== x.id) }))} className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-mu hover:bg-s2 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi"><Trash2 size={16} aria-hidden="true" /></button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function SettingsTab({ t, store, facts }: { t: CompanionMessages; store: Store; facts: CompanionFacts }) {
  const { lang, showToast } = useApp();
  const s = t.settings, { settings, state, update, updateState } = store;
  const save = (patch: Partial<CompanionSettings>) => { if (!update(patch)) showToast(t.look.failed); };
  return (
    <div className="space-y-4" data-testid="companion-settings">
      <Segmented<CompanionManner> label={s.manner} value={settings.manner} onChange={(manner) => save({ manner })} options={COMPANION_MANNERS.map((value) => ({ value, label: t.manners[value], tone: "neutral" }))} />
      <Toggle label={s.talks} description={s.talksHint} checked={settings.talks} onChange={(talks) => save({ talks })} />
      {settings.talks && <Segmented<CompanionOften> label={s.often} value={settings.often} onChange={(often) => save({ often })} options={COMPANION_OFTEN.map((value) => ({ value, label: t.often[value], tone: "neutral" }))} />}
      <Toggle label={s.quiet} description={s.quietHint} checked={state.mute === facts.day} onChange={(on) => { if (!updateState((x) => setMute(x, facts.day, on))) showToast(t.look.failed); }} />
      <Toggle label={s.aloud} description={s.aloudHint} checked={settings.aloud} onChange={(aloud) => { save({ aloud }); if (aloud) speak(t.cheer[0], lang); }} />
      <Toggle label={s.on} description={s.onHint} checked={settings.on} onChange={(on) => save({ on })} />
    </div>
  );
}

export function CompanionPanel({ store, facts, tab, onTab, opening, onClose, onAction }: { store: Store; facts: CompanionFacts; tab: CompanionTab; opening: string | null; onTab: (t: CompanionTab) => void; onClose: () => void; onAction: (a: NudgeAction, n: Nudge) => void }) {
  const { lang } = useApp();
  const { gameState } = useGame();
  const t = companionMessages(lang);
  const { settings } = store;
  const [fits, setFits] = useState<boolean | null>(null);
  const [greeting, setGreeting] = useState(true);
  useEffect(() => { const x = setTimeout(() => setGreeting(false), 2600); return () => clearTimeout(x); }, []);
  const hour = Math.floor(facts.minute / 60);
  const hello = t.now.hello[hour < 5 ? 3 : hour < 12 ? 0 : hour < 18 ? 1 : 2];
  const mood: CompanionMood = tab === "gate" ? (fits === null ? "think" : fits ? "done" : "think") : greeting ? "talk" : "idle";
  return (
    <Drawer isOpen onClose={onClose} title={companionName(t, settings)} subtitle={t.subtitle} closeLabel={t.close} width="md" data-testid="companion-panel">
      <div className="space-y-4">
        <div className="flex items-end gap-3">
          <Companion skin={settings.skin} color={settings.color} wear={wearUnlocked(settings.wear, gameState.level) ? settings.wear : "none"} mood={mood} size={84} className="shrink-0" />
          <p className="mb-3 min-w-0 break-words rounded-2xl rounded-bl-sm border border-line bg-s2/60 px-3 py-2 text-sm text-tx">{tab === "look" ? t.about[settings.skin] : opening ?? formatString(hello, { name: gameState.name })}</p>
        </div>
        <Tabs idPrefix="companion" label={t.tabs.label} value={tab} onChange={onTab} items={TABS.map((id) => ({ id, label: t.tabs[id as keyof typeof t.tabs] }))} />
        <div role="tabpanel" id={`companion-panel-${tab}`} aria-labelledby={`companion-tab-${tab}`}>
          {tab === "now" && <NowTab t={t} store={store} facts={facts} onAction={onAction} onClose={onClose} />}
          {tab === "gate" && <GateTab t={t} owner={store.owner} facts={facts} onClose={onClose} onResult={setFits} />}
          {tab === "reminders" && <RemindersTab t={t} store={store} facts={facts} />}
          {tab === "look" && <CompanionLook />}
          {tab === "settings" && <SettingsTab t={t} store={store} facts={facts} />}
        </div>
      </div>
    </Drawer>
  );
}
