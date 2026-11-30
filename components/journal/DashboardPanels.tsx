"use client";
import type { Account, Trade, TradingPlan } from "@/lib/journal/types";
import type { Dictionary } from "@/lib/i18n/types";
import { dashboardResult, executionEvidence, tradeInstant } from "@/lib/journal/dashboard";
import type { JournalAnalytics } from "@/lib/journal/stats";
import type { DashboardUnit } from "@/lib/journal/dashboard";
import styles from "./Dashboard.module.css";

export function DashboardTradeList({ trades, accounts, dict, lang, onOpen, timezone = "UTC" }: { trades: Trade[]; accounts: Account[]; dict: Dictionary; lang: string; onOpen: (trade: Trade) => void; timezone?: string }) {
  return <div className={styles.rows}>{trades.map(trade => {
    const currency = accounts.find(account => account.id === trade.accountId)?.currency;
    const score = executionEvidence([trade]).avgScore;
    const value = typeof trade.pnlMoney === "number" && Number.isFinite(trade.pnlMoney) && currency ? new Intl.NumberFormat(lang, { style: "currency", currency }).format(trade.pnlMoney) : "—";
    return <button key={trade.id} className={styles.trade} onClick={() => onOpen(trade)}>
      <span><strong>{trade.instrument}</strong><small>{dict.journal.syncConflict[trade.direction === "long" ? "long" : "short"]} · {new Date(tradeInstant(trade)).toLocaleDateString(lang, { timeZone: timezone })}</small></span>
      <span className="text-right"><strong className={trade.pnlMoney == null ? "text-tx" : trade.pnlMoney < 0 ? "text-short" : "text-long"}>{value}</strong><small>{typeof trade.rMultiple === "number" && Number.isFinite(trade.rMultiple) ? `${trade.rMultiple.toFixed(2)} R` : "—"} · {dict.journal.dashboard2.process}: {score ?? "—"}</small></span>
    </button>;
  })}</div>;
}

export function DashboardDiscipline({ evidence, plan, todayTrades, accounts, unit, dict, lang }: { evidence: ReturnType<typeof executionEvidence>; plan?: TradingPlan; todayTrades: Trade[]; accounts: Account[]; unit: DashboardUnit; dict: Dictionary; lang: string }) {
  const t = dict.journal.dashboard2;
  const currency = accounts.find(account => account.id === todayTrades[0]?.accountId)?.currency;
  const format = (value: number | null) => value === null ? "—" : unit === "R" ? `${value.toFixed(2)} R` : unit === "percent" ? `${value.toFixed(2)}%` : new Intl.NumberFormat(lang, { style: "currency", currency: currency || "USD" }).format(value);
  return <section className={styles.panel} data-testid="dashboard-discipline"><h3>{t.discipline}</h3>
    <dl className={styles.facts}><div><dt>{dict.journal.processScoreLabel}</dt><dd>{evidence.avgScore === null ? "—" : `${evidence.avgScore}/100`}</dd></div><div><dt>{t.rated}</dt><dd>{evidence.rated}</dd></div><div><dt>{t.assessed}</dt><dd>{evidence.passed} / {evidence.assessed}</dd></div></dl>
    <p className={styles.note}>{t.selfReport}</p><div className={styles.rule}/>
    <h3>{t.today}</h3><dl className={styles.facts}><div><dt>{t.closed}</dt><dd>{todayTrades.length}</dd></div><div><dt>{t.dailyResult}</dt><dd>{format(dashboardResult(todayTrades, accounts, unit))}</dd></div><div><dt>{t.checklist}</dt><dd>{plan?.checklist.length ? `${plan.checklist.filter(item => item.done).length} / ${plan.checklist.length}` : "—"}</dd></div><div><dt>{t.review}</dt><dd>{plan?.review?.completedAt ? t.reviewDone : t.reviewPending}</dd></div></dl>
    {!plan && <p className={styles.note}>{t.noPlan}</p>}<p className={styles.note}>{t.todayScope}</p><a className={styles.link} href="/journal?tab=plan">{t.plan} →</a>
  </section>;
}

export function DashboardDistribution({ stats, dict }: { stats: JournalAnalytics; dict: Dictionary }) {
  const t = dict.journal.dashboard2;
  return <div data-testid="dashboard-distribution"><h3>{t.distribution}</h3>{!stats.totalTrades ? <p className={styles.note}>{t.noTrades}</p> : <><div className={styles.distribution} aria-hidden="true"><span className="bg-long" style={{ width: `${stats.winRate * 100}%` }}/><span className="bg-short" style={{ width: `${stats.lossesCount / stats.totalTrades * 100}%` }}/><span className="bg-mu" style={{ width: `${stats.breakevenCount / stats.totalTrades * 100}%` }}/></div><dl className={styles.facts}>{[[t.wins, stats.winsCount], [t.losses, stats.lossesCount], [t.breakeven, stats.breakevenCount]].map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count} · {(Number(count) / stats.totalTrades * 100).toFixed(1)}%</dd></div>)}</dl></>}</div>;
}
