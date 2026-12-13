"use client";
import React from "react";
import type { Dictionary } from "@/lib/i18n/types";
import type { Trade, TradingPlan } from "@/lib/journal/types";
import { planDayFacts, planLimitText } from "@/lib/journal/plan-workspace";
import styles from "./TradingPlan.module.css";

export function DailyPlanOverview({ plan, trades, timezone, dict }: { plan: TradingPlan; trades: Trade[]; timezone?: string; dict: Dictionary }) {
  const text = dict.journal.planWorkspace;
  const p = dict.journal.planPresentation;
  const facts = planDayFacts(plan, trades, timezone);
  return <section className={styles.overview} aria-label={text.overview}>
    <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="text-sm font-semibold text-tx">{p.currentPlan}</h3><p className="text-xs text-mu">{text.scope}</p></div>
    <details className={styles.currentDetails}><summary>{p.limitsAndChecklist}</summary>
    <dl className={styles.metrics}>
      <div><dt>{dict.journal.tradingPlan.maxRiskPerTrade}</dt><dd>{planLimitText(plan.limits?.maxRiskPerTrade)}</dd></div>
      <div><dt>{dict.journal.tradingPlan.maxDailyLoss}</dt><dd>{planLimitText(plan.limits?.maxDailyLoss)}</dd></div>
      <div><dt>{dict.journal.tradingPlan.maxTrades}</dt><dd>{facts.maxTrades ?? "—"}</dd></div>
      <div><dt>{dict.journal.tradingPlan.checklistTitle}</dt><dd>{plan.checklist.filter(item => item.done).length}/{plan.checklist.length}</dd></div>
    </dl>
    </details>
    <div className="flex flex-wrap gap-x-5 gap-y-1 border-t border-line pt-2 text-xs text-mu">
      <span>{text.recordedTrades}: <b className={facts.isMaxTradesExceeded ? "text-danger" : "text-tx"}>{facts.tradesCount}{facts.maxTrades !== null ? ` / ${facts.maxTrades}` : ""}</b></span>
      <span>{p.planBeforeTrade}: <b className="text-tx">{facts.firstSavedBeforeFirstTrade === null ? text.unknown : facts.firstSavedBeforeFirstTrade ? text.yes : text.no}</b></span>
      {facts.isMaxTradesExceeded && <span className="text-danger" role="status">{dict.journal.tradingPlan.limitReachedBadge}</span>}
    </div>
    <p className="text-xs text-mu">{text.riskScope}</p>
  </section>;
}
