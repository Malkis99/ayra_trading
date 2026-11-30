"use client";
import type { Account, Trade, TradingPlan } from "@/lib/journal/types";
import type { Dictionary } from "@/lib/i18n/types";
import { dashboardResult, executionEvidence, tradeInstant } from "@/lib/journal/dashboard";
import type { JournalAnalytics } from "@/lib/journal/stats";
import type { DashboardUnit } from "@/lib/journal/dashboard";
import styles from "./Dashboard.module.css";
import { planLimitText } from "@/lib/journal/plan-workspace";
import { Plus, CircleSlash, StickyNote } from "lucide-react";
import { dayKeyInZone } from "@/lib/day-key";

export function DashboardTradeList({ trades, accounts, dict, lang, onOpen, timezone = "UTC" }: { trades: Trade[]; accounts: Account[]; dict: Dictionary; lang: string; onOpen: (trade: Trade) => void; timezone?: string }) {
  return <div className={styles.rows}>{trades.map(trade => {
    const currency = accounts.find(account => account.id === trade.accountId)?.currency;
    const value = typeof trade.pnlMoney === "number" && Number.isFinite(trade.pnlMoney) && currency ? new Intl.NumberFormat(lang, { style: "currency", currency }).format(trade.pnlMoney) : "—";
    return <button key={trade.id} className={styles.trade} onClick={() => onOpen(trade)}>
      <span><strong>{trade.instrument}</strong><small>{dict.journal.syncConflict[trade.direction === "long" ? "long" : "short"]} · {new Date(tradeInstant(trade)).toLocaleDateString(lang, { timeZone: timezone })}</small></span>
      <span className="text-right"><strong className={trade.pnlMoney == null ? "text-tx" : trade.pnlMoney < 0 ? "text-short" : "text-long"}>{value}</strong><small>{typeof trade.rMultiple === "number" && Number.isFinite(trade.rMultiple) ? `${trade.rMultiple.toFixed(2)} R` : "—"}</small></span>
    </button>;
  })}</div>;
}

export function DashboardDiscipline({ evidence, plan, dict }: { evidence: ReturnType<typeof executionEvidence>; plan?: TradingPlan; dict: Dictionary }) {
  const t = dict.journal.dashboard2;
  return <section className={styles.panel} data-testid="dashboard-discipline">
    <h3>{t.discipline}</h3>
    <div className={styles.evidenceCount}><strong>{evidence.rated}</strong><span>{t.rated}</span></div>
    <dl className={styles.facts}><div title={t.checksHelp}><dt>{t.assessed}</dt><dd>{evidence.assessed ? evidence.passed + " / " + evidence.assessed : "—"}</dd></div></dl>
    {evidence.compliancePercent !== null && <div className={styles.evidenceTrack} role="meter" aria-label={t.assessed} aria-valuemin={0} aria-valuemax={100} aria-valuenow={evidence.compliancePercent}><span style={{ width: evidence.compliancePercent + "%" }}/></div>}
    <p className={styles.note}>{t.selfReport}</p>
    <div className={styles.todayHeading}>{t.today}</div>
    <dl className={styles.facts}><div><dt>{t.checklist}</dt><dd>{plan?.checklist.length ? plan.checklist.filter(item => item.done).length + " / " + plan.checklist.length : "—"}</dd></div><div><dt>{t.review}</dt><dd>{plan?.review?.completedAt ? t.reviewDone : t.reviewPending}</dd></div></dl>
    <a className={styles.link} href="/journal?tab=plan">{t.quickReview} →</a>
  </section>;
}

/** Daily workspace, intentionally independent of analytical filters. No inferred risk remainder. */
export function DashboardToday({ plan, todayTrades, accounts, unit, dict, lang, timezone, onOpen, onAddTrade, onAddNoTrade, onAddNote }: { plan?: TradingPlan; todayTrades: Trade[]; accounts: Account[]; unit: DashboardUnit; dict: Dictionary; lang: string; timezone: string; onOpen: (trade: Trade) => void; onAddTrade: () => void; onAddNoTrade: () => void; onAddNote: () => void }) {
  const t = dict.journal.dashboard2;
  const currency = accounts.find(account => account.id === todayTrades[0]?.accountId)?.currency;
  const result = dashboardResult(todayTrades, accounts, unit);
  const value = result === null ? "—" : unit === "R" ? result.toFixed(2) + " R" : unit === "percent" ? result.toFixed(2) + "%" : new Intl.NumberFormat(lang, { style: "currency", currency: currency || "USD" }).format(result);
  const latest = todayTrades.reduce<Trade | undefined>((last, trade) => !last || tradeInstant(trade) > tradeInstant(last) ? trade : last, undefined);
  return <aside className={styles.today} data-testid="today-panel" aria-label={dict.journal.overview.todayTitle}>
    <header><h3>{dict.journal.overview.todayTitle}</h3><time dateTime={dayKeyInZone(new Date(), timezone)}>{new Intl.DateTimeFormat(lang, { timeZone: timezone, day: "numeric", month: "long", weekday: "short" }).format(new Date())}</time></header>
    <p className={styles.note}>{t.today}</p>
    <div className={styles.todayResult}><span>{t.dailyResult}</span><strong className={result === null || result === 0 ? "text-tx" : result > 0 ? "text-long" : "text-short"}>{value}</strong><small>{t.closed}: {todayTrades.length}</small></div>
    <div className={styles.todaySection}><h4>{dict.journal.overview.todayPlan}</h4>{plan ? <dl className={styles.facts}>
      <div><dt>{t.checklist}</dt><dd>{plan.checklist.length ? plan.checklist.filter(item => item.done).length + " / " + plan.checklist.length : "—"}</dd></div>
      <div><dt>{t.review}</dt><dd>{plan.review?.completedAt ? t.reviewDone : t.reviewPending}</dd></div>
      <div><dt>{t.planRisk}</dt><dd>{planLimitText(plan.limits?.maxDailyLoss)}</dd></div>
    </dl> : <p className={styles.note}>{t.noPlan}</p>}</div>
    <div className={styles.todaySection}><h4>{dict.journal.overview.lastTrade}</h4>{latest ? <DashboardTradeList trades={[latest]} accounts={accounts} dict={dict} lang={lang} timezone={timezone} onOpen={onOpen}/> : <p className={styles.note}>{t.noTrades}</p>}</div>
    <div className={styles.disciplineFooter}><a className={styles.link} href="/journal?tab=plan">{t.plan} →</a><details className={styles.inlineInfo}><summary aria-label={t.summaryInfo}>ⓘ</summary><p>{t.todayScope}</p></details></div>
    <div className={styles.quickActions}><button onClick={onAddTrade}><Plus size={13}/>{dict.journal.overview.addTrade}</button><button onClick={onAddNoTrade}><CircleSlash size={13}/>{dict.journal.overview.addNoTrade}</button><button onClick={onAddNote}><StickyNote size={13}/>{dict.journal.overview.addNote}</button></div>
  </aside>;
}

export function DashboardDistribution({ stats, dict }: { stats: JournalAnalytics; dict: Dictionary }) {
  const t = dict.journal.dashboard2;
  return <div data-testid="dashboard-distribution"><h3>{t.distribution}</h3>{!stats.totalTrades ? <p className={styles.note}>{t.noTrades}</p> : <><div className={styles.distribution} aria-hidden="true"><span className="bg-long" style={{ width: `${stats.winRate * 100}%` }}/><span className="bg-short" style={{ width: `${stats.lossesCount / stats.totalTrades * 100}%` }}/><span className="bg-mu" style={{ width: `${stats.breakevenCount / stats.totalTrades * 100}%` }}/></div><dl className={styles.distributionLegend}>{[[t.wins, stats.winsCount], [t.losses, stats.lossesCount], [t.breakeven, stats.breakevenCount]].map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count} · {(Number(count) / stats.totalTrades * 100).toFixed(1)}%</dd></div>)}</dl></>}</div>;
}
