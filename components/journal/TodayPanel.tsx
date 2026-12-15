"use client";

import React, { useMemo, useEffect, useRef, useState } from "react";
import { NotebookPen, Plus, Ban } from "lucide-react";
import type { Trade, TradingPlan } from "@/lib/journal/types";
import { chosenBias } from "@/lib/journal/types";
import { summarizeToday } from "@/lib/journal/overview";
import { dayKeyInZone } from "@/lib/day-key";
import { displayTimeZone } from "@/lib/time-zone";
import { AppStorage } from "@/lib/storage";
import { planLimitText } from "@/lib/journal/plan-workspace";
import { formatString } from "@/lib/i18n";
import type { Dictionary } from "@/lib/i18n/types";
import { Checkbox } from "@/components/ui";
import styles from "./Dashboard.module.css";

type Props = {
  trades: Trade[]; plan: TradingPlan | null; onSavePlan?: (plan: TradingPlan) => void | boolean | Promise<void | boolean>;
  tz: string; dict: Dictionary; lang: string; formatTradeValue: (trade: Trade) => string;
  onAddTrade: () => void; onAddNoTrade: () => void; onAddNote: () => void;
  onOpenPlan: () => void; onOpenTrade: (trade: Trade) => void; readOnly?: boolean;
};

/** The original Today workflow; its checklist writes the existing Daily Plan, never a second store. */
export function TodayPanel({ trades, plan, onSavePlan, tz, dict, lang, formatTradeValue,
  onAddTrade, onAddNoTrade, onAddNote, onOpenPlan, onOpenTrade, readOnly }: Props) {
  const t = dict.journal.overview, d = dict.journal.dashboard2;
  const summary = useMemo(() => summarizeToday(trades, plan, tz), [trades, plan, tz]);
  const now = new Date();
  const owner = AppStorage.getActiveSpaceId();
  type Pending = { owner: string; date: string; index: number; done: boolean };
  const [pending, setPending] = useState<Pending | null>(null), [errorOwner, setErrorOwner] = useState<string | null>(null);
  const operation = useRef<Pending | null>(null);
  useEffect(() => () => { operation.current = null; }, [owner, plan?.date]);
  const busy = pending?.owner === owner && pending.date === plan?.date;
  const toggleChecklist = (index: number, done: boolean) => {
    if (!plan || !onSavePlan || readOnly || busy || plan.date !== dayKeyInZone(new Date(), tz)) return;
    const next = { ...plan, checklist: plan.checklist.map((item, i) => i === index ? { ...item, done } : item), updatedAt: new Date().toISOString() };
    const current: Pending = {owner,date:plan.date,index,done}; operation.current = current; setErrorOwner(null);
    try {
      const result = onSavePlan(next);
      if (result && typeof result === 'object' && 'then' in result) {
        setPending(current);
        void result.then(saved => { if (operation.current === current && AppStorage.getActiveSpaceId() === owner) { setPending(null); if (saved === false) setErrorOwner(owner); } }, () => {
          if (operation.current === current && AppStorage.getActiveSpaceId() === owner) { setPending(null); setErrorOwner(owner); }
        });
      } else if (result === false) setErrorOwner(owner);
    } catch { setErrorOwner(owner); }
  };
  return <aside className={styles.today} data-testid="today-panel" aria-label={t.todayTitle}>
    <header><h2>{t.todayTitle}</h2><time dateTime={dayKeyInZone(now, tz)}>{new Intl.DateTimeFormat(lang, { timeZone: displayTimeZone(tz), weekday: "long", day: "numeric", month: "long" }).format(now)}</time></header>
    <section className={styles.todaySection} aria-label={t.todayPlan}>
      <h3>{t.todayPlan}</h3>
      {plan && chosenBias(plan.bias).length ? <ul className={styles.biasList}>{chosenBias(plan.bias).map((bias, i) => <li key={i}>{bias.instrument} · {t.bias[bias.direction]}</li>)}</ul> : <p>{plan ? d.savedPlan : t.noPlan}</p>}
      <button className={styles.link} onClick={onOpenPlan}>{t.openPlan}</button>
    </section>
    <section className={styles.todaySection} aria-label={t.todayChecklist}>
      <h3>{t.todayChecklist}</h3>
      {plan?.checklist.length ? <div className={styles.todayChecklist}>{plan.checklist.map((item, index) => <Checkbox key={index} label={item.key ? dict.journal.tradingPlan.checklistItems[item.key as keyof typeof dict.journal.tradingPlan.checklistItems] ?? item.key : item.text ?? ""} checked={busy && pending.index === index ? pending.done : item.done} disabled={readOnly || !onSavePlan || busy} onChange={done => toggleChecklist(index, done)}/>)}</div> : <><p>{d.emptyChecklist}</p><button className={styles.link} onClick={onOpenPlan}>{t.openPlan}</button></>}
    </section>
    {busy && <p role="status" className="text-xs text-mu">{dict.journal.planWorkspace.saving}</p>}
    {errorOwner === owner && <p role="alert" className="text-xs text-danger">{dict.journal.planWorkspace.error}</p>}
    <section className={styles.todaySection} aria-label={t.discipline}>
      <h3>{t.discipline}</h3><p>{summary.trades.length ? formatString(t.disciplineValue, { clean: summary.cleanCount, total: summary.trades.length }) : t.noTradesToday}</p>
    </section>
    <section className={styles.todaySection} aria-label={t.dailyRisk}>
      <h3>{t.dailyRisk}</h3><p data-testid="daily-risk">{planLimitText(plan?.limits?.maxDailyLoss) === "—" ? d.noRiskLimit : planLimitText(plan?.limits?.maxDailyLoss)}</p>
    </section>
    <section className={styles.todaySection} aria-label={t.lastTrade}>
      <h3>{t.lastTrade}</h3>{summary.lastTrade ? <button className={styles.lastTrade} onClick={() => onOpenTrade(summary.lastTrade!)}><strong>{summary.lastTrade.instrument}</strong><span className={summary.lastTrade.direction === "long" ? "text-long" : "text-short"}>{summary.lastTrade.direction === "long" ? dict.journal.addTradeModal.directionLong : dict.journal.addTradeModal.directionShort}</span><span>{formatTradeValue(summary.lastTrade)}</span></button> : <p>{t.noTrades}</p>}
    </section>
    {!readOnly && <section className={styles.todaySection} aria-label={t.quickActions}><h3>{t.quickActions}</h3><div className={styles.quickActions}><button onClick={onAddTrade}><Plus size={16}/>{t.addTrade}</button><button onClick={onAddNoTrade}><Ban size={16}/>{t.addNoTrade}</button><button onClick={onAddNote}><NotebookPen size={16}/>{t.addNote}</button></div></section>}
  </aside>;
}
