"use client";
import React from "react";
import { financeTradeValue, financeBasis, formatFinance, type FinanceBasis } from "@/lib/journal/dashboard-finance";
import type { DashboardUnit } from "@/lib/journal/dashboard";
import type { Account, Trade, TradingPlan } from "@/lib/journal/types";
import type { Dictionary } from "@/lib/i18n/types";
import { executionEvidence, tradeInstant } from "@/lib/journal/dashboard";
import type { JournalAnalytics } from "@/lib/journal/stats";
import styles from "./Dashboard.module.css";
import { journalTimeZone } from "@/lib/time-zone";

export function DashboardTradeList({ trades, accounts, dict, lang, onOpen, timezone = "UTC", unit, basis }: { trades: Trade[]; accounts: Account[]; dict: Dictionary; lang: string; onOpen: (trade: Trade) => void; timezone?: string; unit?: DashboardUnit; basis?: FinanceBasis }) {
  return <div className={styles.rows}>{trades.map(trade => {
    const currency = accounts.find(account => account.id === trade.accountId)?.currency;
    // A row is not an aggregate: two currencies may be displayed separately without summing them.
    const rowBasis = unit === "money" ? financeBasis([trade],accounts) : basis ?? financeBasis(trades,accounts);
    const selected = unit ? financeTradeValue(trade,unit,rowBasis) : null;
    const value = unit ? formatFinance(selected,unit,rowBasis.currency,lang) : formatFinance(trade.pnlMoney ?? null,"money",currency ?? null,lang);
    return <button key={trade.id} className={styles.trade} onClick={() => onOpen(trade)}>
      <span><strong>{trade.instrument}</strong><small>{dict.journal.syncConflict[trade.direction === "long" ? "long" : "short"]} · {new Date(tradeInstant(trade)).toLocaleDateString(lang, { timeZone: journalTimeZone(timezone) })}</small></span>
      <span className="text-right"><strong className={(unit ? selected : trade.pnlMoney) == null ? "text-tx" : (unit ? selected! : trade.pnlMoney!) < 0 ? "text-short" : "text-long"}>{value}</strong><small>{unit ? currency || "—" : typeof trade.rMultiple === "number" && Number.isFinite(trade.rMultiple) ? `${trade.rMultiple.toFixed(2)} R` : "—"}</small></span>
    </button>;
  })}</div>;
}

export function DashboardDiscipline({ evidence, plan, total, dict }: { total: number; evidence: ReturnType<typeof executionEvidence>; plan?: TradingPlan; dict: Dictionary }) {
  const t = dict.journal.dashboard2;
  return <section className={styles.panel} data-testid="dashboard-discipline">
    <h3>{t.discipline}</h3>
    <div className={styles.evidenceCount} title={t.processHelp}><strong>{total ? `${evidence.rated} / ${total}` : "—"}</strong><span>{t.ratedShort}</span></div>
    <div className={styles.evidenceTrack} role={total > 0 ? "meter" : undefined} aria-label={total > 0 ? t.rated : undefined} aria-valuemin={total > 0 ? 0 : undefined} aria-valuemax={total || undefined} aria-valuenow={total > 0 ? evidence.rated : undefined}>{total > 0 && <span style={{ width: evidence.rated / total * 100 + "%" }}/>}</div>
    <dl className={styles.facts}><div title={t.checksHelp}><dt>{t.assessedShort}</dt><dd>{evidence.assessed ? evidence.passed + " / " + evidence.assessed : "—"}</dd></div></dl>
    {evidence.compliancePercent !== null && <div className={styles.evidenceTrack} role="meter" aria-label={t.assessed} aria-valuemin={0} aria-valuemax={100} aria-valuenow={evidence.compliancePercent}><span style={{ width: evidence.compliancePercent + "%" }}/></div>}

    <div className={styles.todayHeading}>{t.today}</div>
    <dl className={styles.facts}><div><dt>{t.checklist}</dt><dd>{plan?.checklist.length ? plan.checklist.filter(item => item.done).length + " / " + plan.checklist.length : "—"}</dd></div><div><dt>{t.review}</dt><dd>{plan?.review?.completedAt ? t.reviewDone : plan ? t.reviewPending : "—"}</dd></div></dl>
    <a className={styles.link} href="/journal?tab=plan">{t.quickReview} →</a>
  </section>;
}

export function DashboardDistribution({ stats, dict, unknown = 0 }: { stats: JournalAnalytics; dict: Dictionary; unknown?: number }) {
  const t = dict.journal.dashboard2;
  return <div data-testid="dashboard-distribution"><h3>{t.distribution}</h3><div className={styles.distribution} aria-hidden="true">{stats.totalTrades > 0 && !unknown && <><span className="bg-long" style={{ width: `${stats.winRate * 100}%` }}/><span className="bg-short" style={{ width: `${stats.lossesCount / stats.totalTrades * 100}%` }}/><span className="bg-mu" style={{ width: `${stats.breakevenCount / stats.totalTrades * 100}%` }}/></>}</div><dl className={styles.distributionLegend}>{[[t.wins, stats.winsCount], [t.losses, stats.lossesCount], [t.breakeven, stats.breakevenCount], ...(unknown ? [[dict.journal.dashboardFinance.unknownOutcome,unknown]] : [])].map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{stats.totalTrades ? `${count} · ${(Number(count) / stats.totalTrades * 100).toFixed(1)}%` : "—"}</dd></div>)}</dl></div>;
}
