"use client";

import React, { useEffect, useMemo, useState } from "react";
import { AlarmClock, BookOpen, Calculator, CalendarDays, CandlestickChart, Copy, Delete, ListChecks, ListTodo, MapPin, NotebookPen, PlusCircle, Repeat, Scale, Search, Settings, ShieldHalf, Timer, Trash2, Wind, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Input, Toggle, toLocalDateTime } from "@/components/ui";
import { cn } from "@/components/ui/cn";
import { useApp } from "@/lib/context";
import { formatString } from "@/lib/i18n";
import { useJournal } from "@/lib/journal/context";
import { defaultAccountId } from "@/lib/journal/preferences";
import { saveTradeDraft } from "@/lib/storage/companion";
import { parseNumber, riskMoney } from "@/lib/companion/gate";
import { ALARM_LIMIT, ALARM_TEXT, count, lotsFor, POINT_VALUE, type DeskTimer } from "@/lib/companion/desk";
import { clockOf } from "@/lib/market/sessions";
import { isHere, PLACE_IDS, PLACES, type PlaceId } from "@/lib/companion/places";
import { spanText } from "@/lib/companion/window-messages";
import { block, cash, chip, ChipButton, Gauge, Head, IconButton, newId, Pick, ring, type PageProps } from "./parts";

const TILES: [keyof PageProps["w"]["tools"]["names"], LucideIcon][] = [
  ["gate", ListChecks], ["risk", Scale], ["reserve", ShieldHalf], ["list", ListTodo], ["calc", Calculator], ["alarm", AlarmClock], ["focus", Timer], ["breath", Wind], ["reminders", Repeat], ["trade", PlusCircle], ["note", NotebookPen], ["diary", BookOpen], ["calendar", CalendarDays], ["market", CandlestickChart], ["settings", Settings],
];
const field = "min-h-[44px] w-full min-w-0 rounded-sm border border-edge bg-field px-3 text-base text-tx placeholder:text-mu focus:border-vi focus:outline-none md:min-h-[36px] md:text-[13px]";

/** Everything the companion can do, with one search over the tools and the places of the site. */
export function ToolsPage({ w, store, go, leave, show }: PageProps) {
  const { setAddTradeModalOpen, setNoteModalOpen } = useApp();
  const [find, setFind] = useState("");
  const x = w.tools, q = find.trim().toLowerCase(), has = (...s: string[]) => s.join(" ").toLowerCase().includes(q);
  const tiles = TILES.filter(([id]) => !q || has(x.names[id], x.words[id]));
  const places = q ? PLACE_IDS.filter((id) => has(...w.guide.places[id])) : [];
  const open = (id: (typeof TILES)[number][0]) => {
    if (id === "trade" || id === "note") { leave(); return id === "trade" ? setAddTradeModalOpen(true) : setNoteModalOpen(true); }
    go(id === "settings" ? "look" : id === "list" ? "day" : id);
  };
  const timer = store.desk.timer;
  return (
    <div className="space-y-2" data-testid="companion-tools">
      <label className="relative block">
        <Search size={15} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-mu" />
        <input value={find} onChange={(e) => setFind(e.target.value)} aria-label={x.find} placeholder={x.find} className={cn(field, "pl-9")} data-testid="companion-find" />
      </label>
      {timer && <button type="button" onClick={() => go("focus")} className={cn(block, ring, "flex w-full items-center gap-2 text-left")}><Timer size={15} className="text-vi" aria-hidden="true" /><Left end={timer.end}>{(ms) => formatString(x.soon, { what: w.focus[timer.kind], left: spanText(w, ms) })}</Left></button>}
      <ul className="grid grid-cols-3 gap-2">
        {tiles.map(([id, Icon]) => (
          <li key={id}><button type="button" onClick={() => open(id)} data-tool={id} className={cn("flex min-h-[64px] w-full flex-col justify-between gap-1.5 rounded-[11px] bg-s1 p-2.5 text-left transition-colors hover:bg-s2", ring)}><Icon size={17} className="text-vi" aria-hidden="true" /><span className="break-words text-xs font-semibold leading-tight">{x.names[id]}</span></button></li>
        ))}
      </ul>
      {places.length > 0 && <><Head>{x.places}</Head><ul className="space-y-1">{places.map((id) => <li key={id}><PlaceRow id={id} w={w} show={show} /></li>)}</ul></>}
      {!tiles.length && !places.length && <p className={cn(block, "text-mu")}>{x.nothing}</p>}
    </div>
  );
}
export function PlaceRow({ id, w, show }: { id: PlaceId } & Pick<PageProps, "w" | "show">) {
  const [name, about] = w.guide.places[id];
  const cls = cn("flex min-h-[48px] w-full items-center gap-2.5 rounded-[10px] bg-s1 px-3 py-1.5 text-left transition-colors hover:bg-s2", ring);
  const inside = <><MapPin size={16} className="shrink-0 text-vi" aria-hidden="true" /><span className="min-w-0"><span className="block font-semibold">{name}</span><span className="block text-xs text-mu">{about}</span></span></>;
  // another page opens by a link, so an unsaved form there still asks first
  return isHere(id) ? <button type="button" onClick={() => show(id)} data-place={id} className={cls}>{inside}</button> : <Link href={PLACES[id].path} onClick={() => show(id)} data-place={id} className={cls}>{inside}</Link>;
}

/** A second clock for what counts down. */
export function Left({ end, children }: { end: number; children: (ms: number) => React.ReactNode }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const x = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(x); }, []);
  return <>{children(Math.max(0, end - now))}</>;
}

/** Risk and lots: arithmetic over the person's own numbers, never advice. */
export function RiskTool({ t, w, store, leave }: PageProps) {
  const { lang, showToast, setAddTradeModalOpen } = useApp();
  const { accounts, trades, preferences, lastSelectedAccountId, lastSelectedInstrument } = useJournal();
  const r = w.risk, { desk, updateDesk, owner } = store;
  const active = accounts.filter((a) => !a.archivedAt), account = active.find((a) => a.id === defaultAccountId(preferences, lastSelectedAccountId, active)) ?? active[0], cur = account?.currency ?? "USD";
  const names = useMemo(() => Array.from(new Set([lastSelectedInstrument?.toUpperCase() ?? "", ...Object.keys(desk.point), ...Object.keys(POINT_VALUE)].filter(Boolean))).slice(0, 9), [desk.point, lastSelectedInstrument]);
  const known = (name: string) => desk.point[name] ?? POINT_VALUE[name];
  const [instrument, setInstrument] = useState(names[0] ?? "EURUSD");
  const [form, setForm] = useState({ entry: "", stop: "", target: "", risk: "", value: String(known(names[0]) ?? "") });
  const key = instrument.trim().toUpperCase(), q = { entry: parseNumber(form.entry), stop: parseNumber(form.stop), target: parseNumber(form.target), risk: parseNumber(form.risk), value: parseNumber(form.value) };
  const out = lotsFor(q);
  const choose = (name: string) => { setInstrument(name); const v = known(name.trim().toUpperCase()); if (v) setForm((f) => ({ ...f, value: String(v) })); };
  const keep = () => { if (q.value && /^[A-Z0-9._/-]{1,16}$/.test(key) && q.value !== known(key) && !updateDesk((d) => ({ ...d, point: { ...d.point, [key]: q.value! } }))) showToast(t.look.failed); };
  const put = (k: keyof typeof form, label: string, more?: object) => <Input label={label} inputMode="decimal" autoComplete="off" value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} data-testid={`companion-risk-${k}`} {...more} />;
  const record = () => {
    if (!out || !account) return;
    const text = (n?: number) => (n === undefined ? "" : String(n));
    const saved = saveTradeDraft(owner, {
      activeTradeId: newId("tr"), accountId: account.id, instrument: key, direction: out.long ? "long" : "short", openedAt: toLocalDateTime(new Date()), closedAt: "", pnlInput: "", rInput: "", rMode: "auto", riskPercentInput: "",
      entryPrice: text(q.entry), exitPrice: "", stopLoss: text(q.stop), takeProfit: text(q.target), size: text(out.lots), fees: "", riskAmount: String(Math.round(out.loss * 100) / 100), session: "", emotions: [], entryReason: "", mistakes: [], executionRating: 0, notes: "", strategyId: "", ruleChecks: {}, attachmentIds: [],
    });
    if (saved === "failed") return showToast(t.gate.draftFailed);
    if (saved === "kept") showToast(t.gate.draftKept);
    leave();
    setAddTradeModalOpen(true);
  };
  return (
    <div className="space-y-2.5" data-testid="companion-risk">
      <div className="flex flex-wrap gap-1.5">{names.map((n) => <Pick key={n} on={key === n} onClick={() => choose(n)}>{n}</Pick>)}</div>
      <div className="grid grid-cols-2 gap-2.5">
        <Input label={r.instrument} value={instrument} maxLength={16} autoComplete="off" onChange={(e) => choose(e.target.value)} data-testid="companion-risk-instrument" />
        {put("risk", formatString(r.risk, { cur }))}{put("entry", r.entry)}{put("stop", r.stop)}{put("target", r.target)}{put("value", formatString(r.value, { cur }), { onBlur: keep })}
      </div>
      {account && riskMoney(account, trades, 1) !== undefined && <div className="flex flex-wrap gap-1.5">{[0.25, 0.5, 1].map((pct) => <Pick key={pct} on={false} onClick={() => setForm({ ...form, risk: String(Math.round(riskMoney(account, trades, pct)! * 100) / 100) })}>{formatString(r.share, { pct })}</Pick>)}</div>}
      <section role="status" className={cn(block, "space-y-2")} data-testid="companion-risk-result">
        {!out ? <p className="text-mu">{r.fill}</p> : (
          <>
            <p className="flex items-baseline gap-2"><b className="text-3xl tabular-nums">{out.lots.toFixed(2)}</b><span className="text-mu">{r.lots}</span><span className={cn("ml-auto font-semibold", out.long ? "text-success" : "text-danger")}>{out.long ? r.buy : r.sell}</span></p>
            <dl className="grid grid-cols-3 gap-2 text-xs">
              {([[r.loss, cash(out.loss, cur, lang)], [r.win, out.win === null ? "–" : cash(out.win, cur, lang)], [r.rr, out.rr === null ? "–" : `1 : ${Math.round(out.rr * 100) / 100}`]] as const).map(([k, v]) => <div key={k}><dt className="text-mu">{k}</dt><dd className="text-sm font-semibold tabular-nums">{v}</dd></div>)}
            </dl>
            {out.lots < 0.01 && <p className="text-danger">{r.small}</p>}
            {out.targetWrong && <p className="text-danger">{r.side}</p>}
            {account && out.lots >= 0.01 && <ChipButton strong onClick={record}>{r.record}</ChipButton>}
          </>
        )}
      </section>
      <p className="px-1 text-[11px] text-mu">{r.valueHint}</p>
      <p className="px-1 text-[11px] text-mu">{r.note}</p>
    </div>
  );
}

const KEYS = ["7", "8", "9", "÷", "C", "4", "5", "6", "×", "←", "1", "2", "3", "−", "(", "0", ".", "%", "+", ")"];
export function CalcTool({ t, w, store }: PageProps) {
  const { showToast } = useApp();
  const c = w.calc, { desk, updateDesk } = store;
  const [text, setText] = useState("");
  const result = count(text);
  const equals = () => {
    if (!result) return;
    const sum = `${text.trim()} = ${result}`;
    if (!updateDesk((d) => ({ ...d, sums: [sum, ...d.sums.filter((x) => x !== sum)] }))) showToast(t.look.failed);
    setText(result.replace(/ /g, ""));
  };
  const press = (k: string) => (k === "C" ? setText("") : k === "←" ? setText((x) => x.slice(0, -1)) : setText((x) => x + k));
  const copy = (value: string) => { navigator.clipboard?.writeText(value.replace(/ /g, "")).then(() => showToast(c.copied), () => undefined); };
  return (
    <div className="space-y-2" data-testid="companion-calc">
      <div className={cn(block, "space-y-1")}>
        <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === "=") { e.preventDefault(); equals(); } }} inputMode="decimal" autoComplete="off" maxLength={200} aria-label={c.field} placeholder="0" className="w-full bg-transparent text-right text-lg text-tx placeholder:text-mu focus:outline-none" data-testid="companion-calc-text" />
        <div className="flex items-center justify-end gap-1"><output className="min-h-[36px] min-w-0 break-all text-right text-2xl font-semibold tabular-nums" data-testid="companion-calc-result">{result || (text.trim().length > 1 && !/[+\-−×÷*/^(.,]$/.test(text.trim()) ? <span className="text-xs font-normal text-mu">{c.wrong}</span> : "")}</output>{result && <IconButton label={c.copy} onClick={() => copy(result)}><Copy size={15} aria-hidden="true" /></IconButton>}</div>
      </div>
      <div className="grid grid-cols-5 gap-1.5">
        {KEYS.map((k) => <button key={k} type="button" onClick={() => press(k)} aria-label={k === "←" ? c.back : k === "C" ? c.clear : undefined} className={cn("grid h-12 place-items-center rounded-[10px] text-base font-semibold transition-colors md:h-10", ring, /[\d.]/.test(k) ? "bg-s1 hover:bg-s2" : "bg-s2 text-vi hover:brightness-125")}>{k === "←" ? <Delete size={17} aria-hidden="true" /> : k}</button>)}
      </div>
      <ChipButton strong onClick={equals} disabled={!result} className="w-full" data-testid="companion-calc-equals">{c.equals}</ChipButton>
      {desk.sums.length > 0 && <><Head>{c.last}</Head><ul className="space-y-1">{desk.sums.map((x) => <li key={x}><button type="button" onClick={() => setText(x.split(" = ")[0])} className={cn("min-h-[44px] w-full break-all rounded-[10px] bg-s1 px-3 py-1.5 text-right tabular-nums hover:bg-s2 md:min-h-[34px]", ring)}>{x}</button></li>)}</ul></>}
    </div>
  );
}

export function AlarmTool({ t, w, store, facts }: PageProps) {
  const { showToast } = useApp();
  const a = w.alarm, { desk, updateDesk } = store;
  const [at, setAt] = useState("09:00"), [label, setLabel] = useState(""), [days, setDays] = useState<number[]>([]);
  const full = desk.alarms.length >= ALARM_LIMIT;
  const save = (ok: boolean) => { if (!ok) showToast(t.look.failed); return ok; };
  const set = (time: string, on: number[] = [], name = label) => save(updateDesk((d) => ({ ...d, alarms: [...d.alarms, { id: newId("a"), at: time, label: name.trim(), days: on, on: true, made: Date.now(), last: "" }] })));
  return (
    <div className="space-y-2" data-testid="companion-alarm">
      <form onSubmit={(e) => { e.preventDefault(); if (!full && set(at, days)) { setLabel(""); setDays([]); } }} className={cn(block, "space-y-2.5")}>
        <div className="flex gap-2.5"><Input label={a.time} type="time" required value={at} onChange={(e) => setAt(e.target.value)} containerClassName="w-[140px] shrink-0" data-testid="companion-alarm-time" /><Input label={a.label} value={label} maxLength={ALARM_TEXT} placeholder={a.placeholder} onChange={(e) => setLabel(e.target.value)} containerClassName="min-w-0 flex-1" data-testid="companion-alarm-label" /></div>
        <div className="grid grid-cols-7 gap-1" role="group" aria-label={t.reminders.days}>{t.weekdays.map((d, i) => <Pick key={d} on={days.includes(i)} onClick={() => setDays((x) => (x.includes(i) ? x.filter((y) => y !== i) : [...x, i]))} className={cn("px-0", !days.includes(i) && "bg-s2")}>{d}</Pick>)}</div>
        <div className="flex flex-wrap items-center gap-1.5"><button type="submit" disabled={full || !at} className={chip(true)} data-testid="companion-alarm-add">{a.add}</button><span className="text-xs text-mu">{days.length ? "" : a.once}</span></div>
      </form>
      <div className="flex flex-wrap gap-1.5">{[15, 30, 60].map((m, i) => <ChipButton key={m} disabled={full} onClick={() => set(clockOf(Date.now() + m * 60_000, facts.zone))}>{a.quick[i]}</ChipButton>)}</div>
      {desk.alarms.length === 0 ? <p className="px-1 text-mu">{a.empty}</p> : (
        <ul className="space-y-1">
          {[...desk.alarms].sort((x, y) => x.at.localeCompare(y.at)).map((x) => (
            <li key={x.id} className="flex items-center gap-2.5 rounded-[10px] bg-s1 py-1 pl-3 pr-1" data-testid="companion-alarm-row">
              <b className={cn("text-lg tabular-nums", !x.on && "text-mu")}>{x.at}</b>
              <span className="min-w-0 flex-1"><span className="block break-words">{x.label}</span><span className="block text-xs text-mu">{x.days.length === 7 ? t.reminders.everyDay : x.days.length ? x.days.map((d) => t.weekdays[d]).join(", ") : a.once}</span></span>
              <Toggle label={<span className="sr-only">{`${a.on}: ${x.at}`}</span>} checked={x.on} onChange={(on) => save(updateDesk((d) => ({ ...d, alarms: d.alarms.map((y) => (y.id === x.id ? { ...y, on, made: Date.now(), last: "" } : y)) })))} />
              <IconButton label={`${a.remove}: ${x.at}`} onClick={() => save(updateDesk((d) => ({ ...d, alarms: d.alarms.filter((y) => y.id !== x.id) })))}><Trash2 size={15} aria-hidden="true" /></IconButton>
            </li>
          ))}
        </ul>
      )}
      <p className="px-1 text-[11px] text-mu">{a.siteOnly} {full && formatString(a.limit, { n: ALARM_LIMIT })}</p>
    </div>
  );
}

export function FocusTool({ t, w, store }: PageProps) {
  const { showToast } = useApp();
  const f = w.focus, { desk, updateDesk } = store, timer = desk.timer;
  const [own, setOwn] = useState("");
  const set = (next: DeskTimer | null) => { if (!updateDesk((d) => ({ ...d, timer: next }))) showToast(t.look.failed); };
  const start = (kind: DeskTimer["kind"], min: number) => set({ kind, end: Date.now() + min * 60_000, total: min * 60_000 });
  const minutes = parseNumber(own), good = minutes !== undefined && minutes >= 1 && minutes <= 600;
  if (timer)
    return (
      <div className={cn(block, "flex flex-col items-center gap-3 py-5")} data-testid="companion-focus">
        <Left end={timer.end}>{(ms) => { const s = Math.ceil(ms / 1000); return <><Gauge value={ms / timer.total} text={`${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`} size={150} /><p className="text-mu">{f[timer.kind]}, {f.left} {spanText(w, ms)}</p></>; }}</Left>
        <ChipButton onClick={() => set(null)}>{f.stop}</ChipButton>
      </div>
    );
  return (
    <div className="space-y-2.5" data-testid="companion-focus">
      {([["focus", [15, 25, 50, 90]], ["timer", [5, 10, 15, 30, 60]]] as const).map(([kind, list]) => (
        <div key={kind} className={cn(block, "space-y-2")}>
          <h3 className="font-semibold">{f[kind]}</h3>
          <div className="flex flex-wrap gap-1.5">{list.map((m) => <ChipButton key={m} strong={kind === "focus" && m === 25} onClick={() => start(kind, m)} data-minutes={m}>{formatString(f.min, { n: m })}</ChipButton>)}</div>
          {kind === "focus" && <p className="text-xs text-mu">{f.hint}</p>}
        </div>
      ))}
      <form onSubmit={(e) => { e.preventDefault(); if (good) start("timer", minutes); }} className="flex items-end gap-2"><Input label={f.own} inputMode="numeric" value={own} onChange={(e) => setOwn(e.target.value)} containerClassName="w-32" /><button type="submit" disabled={!good} className={chip(true)}>{f.start}</button></form>
    </div>
  );
}
