"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, CircleCheck, CircleDashed, Pencil, Repeat, Trash2 } from "lucide-react";
import { Checkbox } from "@/components/ui";
import { cn } from "@/components/ui/cn";
import { useApp } from "@/lib/context";
import { dayKeyInZone } from "@/lib/day-key";
import { formatString } from "@/lib/i18n";
import { addItem, CHECKLIST_TEXT, DAILY_RULES, itemRef, newDayPlan, removeItem, renameItem, repeatItem, rulesFull, tickItem } from "@/lib/journal/checklist";
import { useJournal } from "@/lib/journal/context";
import { dayMessages } from "@/lib/journal/day-messages";
import { closedOnDay, sumR } from "@/lib/journal/overview";
import { planShapeBroken } from "@/lib/journal/plan-validation";
import { planDayFacts } from "@/lib/journal/plan-workspace";
import { calculatePropMetrics } from "@/lib/journal/prop";
import {
  accountBalance, checkOpen, dayStatus, dayTrades, FOCUS_TEXT, lastLesson, LESSON_TEXT, readiness, READY_STEPS, setDayStatus, setFocus, setFollowed, setLesson, SETUPS, STREAK_FROM, LIMIT_FROM,
  toggleSetup, tradeGaps, tradesOf, type ReadyStep,
} from "@/lib/journal/trading-day";
import { chosenBias, type DayStatus, type PlanChecklistItem, type RiskLimit, type TradingPlan } from "@/lib/journal/types";
import type { DayPlanStore } from "@/lib/journal/use-day-plan";
import { clockOf } from "@/lib/market/sessions";
import { block, cash, chip, ChipButton, Head, IconButton, Pick, ring, signed, type PageProps } from "./parts";

export type DayStage = "pre" | "intra" | "post";
const STAGE: Record<DayStatus, DayStage> = { prep: "pre", active: "intra", paused: "intra", closed: "post" };
const STAGES: DayStage[] = ["pre", "intra", "post"];
const num = (v: number) => String(Math.round(v * 100) / 100);
const limitText = (l: RiskLimit | undefined, none: string) => (l ? `${num(l.value)}${l.type === "percent" ? "%" : " R"}` : none);

/** A field over a saved value: what is typed stays until it is really saved. */
function Field({ label, value, placeholder, max, disabled, save, testId }: { label: string; value: string; placeholder: string; max: number; disabled: boolean; save: (text: string) => Promise<boolean>; testId: string }) {
  const { lang } = useApp();
  const m = dayMessages(lang);
  const [draft, setDraft] = useState<string | null>(null);
  const dirty = draft !== null && draft.trim() !== value;
  const keep = async () => { if (draft !== null && dirty && (await save(draft))) setDraft((now) => (now === draft ? null : now)); };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void keep(); }} className="space-y-1.5">
      <label className="block text-xs text-mu">{label}
        <textarea rows={2} maxLength={max} disabled={disabled} placeholder={placeholder} value={draft ?? value} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void keep(); } }}
          data-testid={testId} className={cn("mt-1 w-full resize-none rounded-sm border border-line bg-s2 px-2.5 py-2 text-sm text-tx placeholder:text-mu/70", ring)} />
      </label>
      {dirty && <ChipButton strong type="submit" data-testid={`${testId}-save`}>{m.save}</ChipButton>}
    </form>
  );
}

/** The checklist of the day plan itself: the same items as in the Journal, changed one by one. */
function Checklist({ plan, day, change }: { plan: TradingPlan | null; day: DayPlanStore; change: (edit: (p: TradingPlan) => TradingPlan | null) => Promise<boolean> }) {
  const { lang, dict, showToast } = useApp();
  const m = dayMessages(lang).list, names = dict.journal.tradingPlan.checklistItems as Record<string, string>;
  const [text, setText] = useState(""), [daily, setDaily] = useState(false), [editing, setEditing] = useState<{ ref: string; text: string; daily: boolean } | null>(null);
  // a day without a plan shows what its plan will start with
  const shown = useMemo(() => plan ?? newDayPlan(day.date, undefined, day.plans), [plan, day.date, day.plans]), items: PlanChecklistItem[] = shown.checklist;
  const full = (want: boolean, was = false) => want && !was && rulesFull(shown) && (showToast(formatString(m.dailyFull, { n: DAILY_RULES })), true);
  const input = cn("min-h-[44px] min-w-0 flex-1 rounded-sm border border-line bg-s2 px-2.5 text-sm text-tx placeholder:text-mu/70 md:min-h-[34px]", ring);
  return (
    <div className="space-y-1.5" data-testid="companion-checklist">
      {items.length === 0 && <p className="text-xs text-mu">{m.empty}</p>}
      <ul>
        {items.map((item, i) => {
          const ref = itemRef(item, i), label = item.key ? names[item.key] ?? item.key : item.text ?? "";
          if (editing?.ref === ref)
            return (
              <li key={ref}><form className="flex flex-wrap gap-1.5 py-1" onSubmit={async (e) => { e.preventDefault(); if (full(editing.daily, item.daily)) return; if (await change((p) => { const next = renameItem(p, ref, editing.text); return next && (editing.daily === !!item.daily ? next : repeatItem(next, item.id ? ref : itemRef(next.checklist[i], i), editing.daily)); })) setEditing(null); }}>
                <input autoFocus aria-label={m.edit} maxLength={CHECKLIST_TEXT} value={editing.text} onChange={(e) => setEditing({ ...editing, text: e.target.value })} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); setEditing(null); } }} className={cn(input, "basis-full")} />
                <Pick on={editing.daily} className={cn(!editing.daily && "bg-s2")} onClick={() => setEditing({ ...editing, daily: !editing.daily })}>{m.daily}</Pick>
                <ChipButton strong type="submit" disabled={!editing.text.trim()}>{m.save}</ChipButton><ChipButton onClick={() => setEditing(null)}>{m.cancel}</ChipButton>
              </form></li>
            );
          return (
            <li key={ref} className="flex items-center" data-daily={!!item.daily} data-item={item.key ?? "own"} data-done={item.done}>
              <Checkbox label={label} checked={item.done} disabled={!day.can} onChange={(done: boolean) => void change((p) => tickItem(p, ref, done))} className="min-w-0 flex-1 [overflow-wrap:anywhere]" />
              {item.daily && <Repeat size={13} className="mx-1 shrink-0 text-vi" role="img" aria-label={m.dailyOn} />}
              {!item.key && day.can && <><IconButton label={`${m.edit}: ${label}`} onClick={() => setEditing({ ref, text: label, daily: !!item.daily })}><Pencil size={14} aria-hidden="true" /></IconButton><IconButton label={`${m.remove}: ${label}`} onClick={() => void change((p) => removeItem(p, ref))}><Trash2 size={14} aria-hidden="true" /></IconButton></>}
            </li>
          );
        })}
      </ul>
      {day.can && (
        <form className="flex flex-wrap gap-1.5" onSubmit={async (e) => { e.preventDefault(); const typed = text; if (!typed.trim() || full(daily)) return; if (await change((p) => addItem(p, typed, undefined, daily))) { setText((now) => (now === typed ? "" : now)); setDaily(false); } }}>
          <input aria-label={m.add} placeholder={m.placeholder} maxLength={CHECKLIST_TEXT} value={text} onChange={(e) => setText(e.target.value)} className={cn(input, "basis-full")} data-testid="companion-checklist-add" />
          <Pick on={daily} className={cn(!daily && "bg-s2")} onClick={() => setDaily(!daily)}>{m.daily}</Pick>
          <ChipButton type="submit" disabled={!text.trim()}>{m.addBtn}</ChipButton>
        </form>
      )}
      <p className="text-[11px] text-mu">{m.dailyHint} {m.same}</p>
    </div>
  );
}

/**
 * The trading day in three steps: before, during and after the session. Everything is the Journal's plan of that date and
 * the Journal's trades: this page keeps no copy, a change is written into the same record (docs/companion-02.md).
 */
export function DayPage({ w, facts, go, leave, day, asked }: PageProps & { day: DayPlanStore; /** The stage a remark leads to. */ asked: DayStage | null }) {
  const { lang, showToast } = useApp();
  const { accounts, trades, strategies } = useJournal();
  const m = dayMessages(lang), zone = day.timezone;
  const [picked, setPicked] = useState<string | null>(null), [chosen, setChosen] = useState<DayStage | null>(asked);
  const dates = useMemo(() => Array.from(new Set([...day.plans.filter((p) => p.date < day.date).map((p) => p.date), day.date])).sort(), [day.plans, day.date]);
  const date = picked && dates.includes(picked) ? picked : day.date, now = date === day.date, i = dates.indexOf(date);
  const past = day.plans.find((p) => p.date === date), plan = now ? day.plan : past && !planShapeBroken(past) ? past : null;
  const status = dayStatus(plan), current: DayStatus = status ?? "prep", stage = chosen ?? STAGE[current];
  const active = accounts.filter((a) => !a.archivedAt), open = trades.filter((x) => x.status === "open");
  const counted = tradesOf(trades, date, zone), mine = dayTrades(trades, date, zone), fact = plan ? planDayFacts(plan, trades, zone) : null;
  const closed = closedOnDay(trades, date, zone), result = sumR(closed);
  const steps = readiness(plan, open.length), ready = READY_STEPS.filter((s) => steps[s]).length;
  const none = "–", noText = m.limits.none;

  const change = async (edit: (p: TradingPlan) => TradingPlan | null): Promise<boolean> => {
    const out = await day.write(edit);
    if (out !== "saved") showToast(m[out]);
    return out === "saved";
  };
  const move = async (to: DayStatus) => { if (await change((p) => setDayStatus(p, to))) { setChosen(null); showToast(formatString(m.move.saved, { status: m.status[to] })); } };
  const off = !day.can; // writes wait for each other under the plan lock, so nothing is disabled (and loses the focus) meanwhile
  const planLink = <Link href={now ? "/journal?tab=plan" : `/journal?tab=plan&date=${date}`} onClick={leave} className={chip()} data-testid="companion-day-plan">{m.toPlan}</Link>;
  const row = (label: string, value: React.ReactNode, warn?: boolean) => <div key={label} className="flex items-baseline justify-between gap-3"><dt className="text-xs text-mu">{label}</dt><dd className={cn("min-w-0 break-words text-right text-sm font-semibold tabular-nums", warn ? "text-danger" : "text-tx")}>{value}</dd></div>;
  const position = (x: (typeof trades)[number]) => <li key={x.id} className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm"><span className="font-semibold">{x.instrument} <span className="font-normal text-mu">{x.direction === "long" ? m.long : m.short}</span></span><span className={cn("text-xs", typeof x.stopLoss === "number" ? "text-mu" : "text-danger")}>{typeof x.stopLoss === "number" ? formatString(m.stop, { price: x.stopLoss }) : m.noStop}</span></li>;
  const planFact = (
    <dl className="space-y-1.5" data-testid="companion-day-fact">
      {row(m.intra.trades, fact && fact.maxTrades !== null ? formatString(m.intra.used, { used: counted.length, max: fact.maxTrades }) : String(counted.length), !!fact?.isMaxTradesExceeded)}
      {row(m.post.result, closed.length > result.unknown ? `${signed(result.netR)} R` : none)}
      {row(m.limits.loss, limitText(plan?.limits?.maxDailyLoss, noText))}
      {row(m.post.list, plan ? formatString(m.intra.used, { used: plan.checklist.filter((x) => x.done).length, max: plan.checklist.length }) : none)}
    </dl>
  );

  const step = (id: ReadyStep, body: React.ReactNode) => (
    <section key={id} aria-label={m.steps[id]} data-step={id} data-ready={steps[id]} className={cn(block, "space-y-2")}>
      <h4 className="flex items-center gap-2 text-sm font-semibold">{steps[id] ? <CircleCheck size={16} className="shrink-0 text-success" aria-hidden="true" /> : <CircleDashed size={16} className="shrink-0 text-mu" aria-hidden="true" />}{m.steps[id]}</h4>
      {body}
    </section>
  );
  /** The tick of a step is the standard item of the same checklist. */
  const tick = (key: string) => {
    const item = plan ? plan.checklist.find((x) => x.key === key) : { done: false };
    return item && <Checkbox label={m.check} checked={item.done} disabled={off} onChange={(done: boolean) => void change((p) => tickItem(p, `key:${key}`, done))} />;
  };
  const news = (facts.newsList ?? []).filter((e) => e.at > facts.now && dayKeyInZone(new Date(e.at), facts.zone) === facts.day), lesson = lastLesson(day.plans, day.date);
  const setups = plan?.day?.setups ?? [], bias = plan ? chosenBias(plan.bias) : [], usable = strategies.filter((s) => !s.archivedAt || setups.includes(s.id));
  const before = (
    <>
      <p className="px-1 text-xs text-mu" role="status" data-testid="companion-day-ready">{ready === READY_STEPS.length ? m.readyAll : formatString(m.ready, { n: ready, all: READY_STEPS.length })}</p>
      {lesson && <section aria-label={m.focus.lesson} className={cn(block, "border-l-[3px] border-vi")}><p className="text-xs text-mu">{m.focus.lesson}</p><p className="break-words text-sm">{lesson.text}</p></section>}
      {step("news", <>
        {facts.newsStatus !== "ready" ? <p className="text-xs text-mu">{facts.newsStatus === "unknown" ? m.news.unknown : m.news.loading}</p> : news.length === 0 ? <p className="text-xs text-mu">{m.news.none}</p>
          : <ul className="space-y-1">{news.slice(0, 5).map((e) => <li key={e.id} className="flex gap-3 text-sm"><span className="shrink-0 tabular-nums text-mu">{clockOf(e.at, facts.zone)}</span><span className="min-w-0 break-words">{e.title}</span></li>)}</ul>}
        <div className="flex flex-wrap items-center justify-between gap-2">{tick("events_checked")}<Link href="/market?tab=calendar" onClick={leave} className={chip()}>{m.news.all}</Link></div>
      </>)}
      {step("limits", <>
        <dl className="space-y-1.5">
          {active.length === 0 && <p className="text-xs text-mu">{m.limits.noAccount}</p>}
          {active.map((a) => {
            const prop = a.type === "prop" ? calculatePropMetrics(a, trades, new Date(facts.now)) : null, balance = prop?.currentBalance ?? accountBalance(a, trades), left = prop?.dailyLoss?.remainingMoney;
            return row(a.name || m.limits.balance, <>{balance === null ? none : cash(balance, a.currency, lang)}{typeof left === "number" && <span className="block text-xs font-normal text-mu">{formatString(m.limits.left, { money: cash(Math.max(0, left), a.currency, lang) })}</span>}</>);
          })}
          {row(m.limits.risk, limitText(plan?.limits?.maxRiskPerTrade, noText))}{row(m.limits.loss, limitText(plan?.limits?.maxDailyLoss, noText))}{row(m.limits.trades, plan?.limits?.maxTrades ?? noText)}
        </dl>
        <div className="flex flex-wrap items-center justify-between gap-2">{tick("risk_limits_checked")}<Link href="/journal?tab=plan&focus=limits" onClick={leave} className={chip()}>{m.limits.edit}</Link></div>
      </>)}
      {step("open", open.length === 0 ? <p className="text-xs text-mu">{m.openNone}</p> : <>
        <ul className="space-y-1.5">{open.slice(0, 8).map(position)}</ul>
        {!steps.open && <ChipButton disabled={off} onClick={() => void change((p) => checkOpen(p))}>{m.checked}</ChipButton>}
      </>)}
      {step("focus", <>
        <Field label={m.focus.label} placeholder={m.focus.placeholder} max={FOCUS_TEXT} value={plan?.day?.focus ?? ""} disabled={!day.can} save={(text) => change((p) => setFocus(p, text))} testId="companion-day-focus" />
        <p className="text-xs text-mu">{m.focus.setups}</p>
        {usable.length === 0 ? <p className="text-xs text-mu">{m.focus.noSetups}</p> : <div className="flex flex-wrap gap-1.5" data-testid="companion-day-setups">{usable.map((s) => <Pick key={s.id} on={setups.includes(s.id)} disabled={off} className={cn(!setups.includes(s.id) && "bg-s2")} onClick={() => { if (!setups.includes(s.id) && setups.length >= SETUPS) return showToast(formatString(m.focus.full, { n: SETUPS })); void change((p) => toggleSetup(p, s.id)); }}>{s.name}</Pick>)}</div>}
        {bias.length > 0 && <p className="break-words text-xs text-mu">{m.focus.bias}: <b className="text-tx">{bias.map((b) => `${b.instrument} ${b.direction === "bullish" ? "↑" : b.direction === "bearish" ? "↓" : "↔"}`).join(", ")}</b></p>}
        {plan?.note?.trim() && <p className="break-words text-xs text-mu">{m.focus.note}: <span className="text-tx">{plan.note}</span></p>}
      </>)}
      {step("checklist", <Checklist plan={plan} day={day} change={change} />)}
    </>
  );

  const loss = facts.planLoss, used = Math.max(facts.limitPct ?? 0, loss?.pct ?? 0), streak = facts.streak ?? 0, cap = facts.maxTrades ?? null;
  const words = current === "paused" ? [m.intra.paused] : [
    used >= 100 ? m.intra.over : used >= LIMIT_FROM ? formatString(m.intra.near, { pct: Math.floor(used) }) : "", streak >= STREAK_FROM ? formatString(m.intra.streakSay, { n: streak }) : "", cap && facts.tradesToday >= cap ? formatString(m.intra.cap, { n: facts.tradesToday }) : "",
  ].filter(Boolean);
  const unit = loss?.limit.type === "percent" ? "%" : " R";
  const during = (
    <>
      <section aria-label={m.stages.intra} className={cn(block, "space-y-2.5", words.length > 0 && "border-l-[3px] border-vi")}>
        <div role="status" className="space-y-1 text-sm" data-testid="companion-day-words">{(words.length ? words : [m.intra.calm]).map((x) => <p key={x}>{x}</p>)}</div>
        {words.length > 0 && <ChipButton onClick={() => go("breath")} data-testid="companion-day-breath">{w.tools.names.breath}</ChipButton>}
        <dl className="space-y-1.5">
          {row(m.intra.trades, cap ? formatString(m.intra.used, { used: facts.tradesToday, max: cap }) : String(facts.tradesToday), !!cap && facts.tradesToday > cap)}
          {row(m.intra.loss, !loss ? m.intra.noLimit : loss.used === null ? m.intra.unknown : formatString(m.intra.used, { used: `${num(loss.used)}${unit}`, max: `${num(loss.limit.value)}${unit}` }), (loss?.pct ?? 0) >= 80)}
          {facts.limitPct !== null && row(m.intra.prop, `${Math.round(facts.limitPct)}%`, facts.limitPct >= 80)}
          {row(m.intra.streak, String(streak))}
        </dl>
        {!!loss?.unknown && <p className="text-xs text-mu" data-testid="companion-day-unknown">{formatString(m.intra.unknownR, { n: loss.unknown })}</p>}
      </section>
      <section aria-label={m.intra.check} className={cn(block, "space-y-2")}><p className="text-xs text-mu">{m.intra.checkHint}</p><ChipButton strong onClick={() => go("gate")} className="w-full" data-testid="companion-day-gate">{m.intra.check}</ChipButton></section>
      <Head>{m.steps.open}</Head>
      <section className={block}>{open.length ? <ul className="space-y-1.5">{open.slice(0, 8).map(position)}</ul> : <p className="text-xs text-mu">{m.openNone}</p>}</section>
    </>
  );

  const answer = plan?.review?.followedPlanConfirmedAt ? plan.review.followedPlan : null;
  const after = (
    <>
      <Head>{m.post.trades}</Head>
      <section className={cn(block, "space-y-2")} data-testid="companion-day-trades">
        {mine.length === 0 ? <p className="text-xs text-mu">{m.post.none}</p> : <ul className="space-y-2">{mine.map((x) => {
          const gaps = tradeGaps(x);
          return <li key={x.id} data-gaps={gaps.join(" ")} className="text-sm"><span className="flex flex-wrap items-baseline justify-between gap-x-3"><b>{x.instrument}</b><span className="tabular-nums text-mu">{x.status === "open" ? m.post.isOpen : typeof x.rMultiple === "number" ? `${signed(x.rMultiple)} R` : typeof x.pnlMoney === "number" ? cash(x.pnlMoney, accounts.find((a) => a.id === x.accountId)?.currency, lang) : none}</span></span>
            <span className={cn("block break-words text-xs", gaps.length ? "text-vi" : "text-mu")}>{gaps.length ? formatString(m.post.missing, { what: gaps.map((g) => m.post.gaps[g]).join(", ") }) : m.post.full}</span></li>;
        })}</ul>}
        {mine.length > 0 && <Link href="/journal?tab=trades" onClick={leave} className={chip()}>{m.post.toTrades}</Link>}
      </section>
      <Head>{m.post.fact}</Head>
      <section className={cn(block, "space-y-3")}>
        {planFact}
        <div className="space-y-1.5"><p className="text-xs text-mu">{m.post.followed}</p><div className="flex flex-wrap gap-1.5" data-testid="companion-day-followed">{(["yes", "partly", "no"] as const).map((x) => <Pick key={x} on={answer === x} disabled={off} className={cn("flex-1", answer !== x && "bg-s2")} onClick={() => void change((p) => setFollowed(p, x))}>{m.post.answers[x]}</Pick>)}</div></div>
        <Field label={m.post.lesson} placeholder={m.post.lessonPlaceholder} max={LESSON_TEXT} value={plan?.review?.lesson ?? ""} disabled={!day.can} save={(text) => change((p) => setLesson(p, text))} testId="companion-day-lesson" />
      </section>
      {current === "closed" ? <p className="px-1 text-sm text-mu">{m.post.closed}</p> : <ChipButton strong disabled={off} onClick={() => move("closed")} className="w-full" data-testid="companion-day-close">{m.move.close}</ChipButton>}
    </>
  );

  return (
    <div className="space-y-2" data-testid="companion-day" data-status={status ?? "none"} data-date={date}>
      <section aria-label={m.title} className={cn(block, "space-y-2.5")}>
        <div className="flex items-center gap-1">
          <IconButton label={m.prev} disabled={i <= 0} className="disabled:opacity-30" onClick={() => setPicked(dates[i - 1])}><ChevronLeft size={16} aria-hidden="true" /></IconButton>
          <div className="min-w-0 flex-1 text-center">
            <p className="text-xs text-mu">{now ? m.today : new Intl.DateTimeFormat(lang === "ru" ? "ru-RU" : "en-US", { day: "numeric", month: "long", weekday: "short", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`))}</p>
            <p className="text-base font-semibold" role="status" data-testid="companion-day-status">{status || now ? m.status[current] : m.unset}{now && plan?.day && Date.parse(plan.day.changedAt) <= Date.now() && <span className="text-xs font-normal text-mu"> {formatString(m.at, { time: clockOf(Date.parse(plan.day.changedAt), facts.zone) })}</span>}</p>
          </div>
          <IconButton label={m.next} disabled={i >= dates.length - 1} className="disabled:opacity-30" onClick={() => setPicked(dates[i + 1] === day.date ? null : dates[i + 1])}><ChevronRight size={16} aria-hidden="true" /></IconButton>
        </div>
        {now && !day.broken && <div className="flex flex-wrap justify-center gap-1.5">
          {current === "prep" && <ChipButton strong disabled={off} onClick={() => move("active")}>{m.move.start}</ChipButton>}
          {current === "active" && <ChipButton strong disabled={off} onClick={() => move("paused")}>{m.move.pause}</ChipButton>}
          {current === "paused" && <ChipButton strong disabled={off} onClick={() => move("active")}>{m.move.resume}</ChipButton>}
          {current === "closed" ? <ChipButton disabled={off} onClick={() => move("active")}>{m.move.reopen}</ChipButton> : current !== "prep" && <ChipButton disabled={off} onClick={() => (stage === "post" ? move("closed") : setChosen("post"))}>{m.move.close}</ChipButton>}
          {planLink}
        </div>}
        {now && !day.can && <p className="text-center text-xs text-mu" role="alert">{day.broken ? m.broken : m.waiting}</p>}
        {(!now || day.broken) && <div className="text-center">{planLink}</div>}
      </section>

      {!now && <section className={cn(block, "space-y-2.5")} data-testid="companion-day-past">
        {plan ? <>{plan.day?.focus && <p className="break-words text-sm">{plan.day.focus}</p>}{planFact}
          {plan.review?.followedPlanConfirmedAt && row(m.post.followed, m.post.answers[plan.review.followedPlan])}
          {plan.review?.lesson?.trim() && <p className="break-words text-sm"><span className="block text-xs text-mu">{m.post.lesson}</span>{plan.review.lesson}</p>}</> : <p className="text-mu">{m.noPlan}</p>}
        <p className="text-[11px] text-mu">{m.past}</p>
      </section>}

      {now && !day.broken && <>
        <div role="group" aria-label={m.stages.label} className="grid grid-cols-3 gap-1.5">{STAGES.map((s) => <Pick key={s} on={stage === s} onClick={() => setChosen(s)} data-stage={s}>{m.stages[s]}</Pick>)}</div>
        {stage === "pre" && before}
        {stage === "intra" && during}
        {stage === "post" && after}
      </>}
    </div>
  );
}
