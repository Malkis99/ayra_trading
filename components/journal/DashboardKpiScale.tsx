"use client";
import React from "react";
import type { Dictionary } from "@/lib/i18n/types";
import type { JournalAnalytics } from "@/lib/journal/stats";
import type { DashboardFinance } from "@/lib/journal/dashboard-finance";
import { financeCoordinates, financePath } from "./DashboardCurve";
import styles from "./Dashboard.module.css";

/** Display coordinates only; never used for financial results or saved scores. */
export function factorScale(value: number | null) {
  return value !== null && Number.isFinite(value) && value >= 0
    ? { width: Math.min(value, 3) / 3 * 100, actual: value, max: 3 }
    : null;
}
export function comparisonScale(win: number | null, loss: number | null) {
  if (win === null || loss === null || !Number.isFinite(win) || !Number.isFinite(loss)) return null;
  const scale = Math.max(Math.abs(win), Math.abs(loss));
  if (scale === 0) return null;
  return (Math.abs(win) / scale) / (Math.abs(win) / scale + Math.abs(loss) / scale) * 100;
}

export function DashboardKpiScale({ metric, analytics, score, ready, dict, finance, outcomesConfirmed = true }: {
  outcomesConfirmed?: boolean; finance: DashboardFinance; metric: string; analytics: JournalAnalytics;
  score: number | null; ready: boolean; dict: Dictionary;
}) {
  const t = dict.journal.dashboard2;

  if (ready && metric === "result" && finance.known > 0 && finance.reason !== "invalid-values") return <svg className={styles.spark} viewBox="0 0 160 24" role="img" aria-label={t.cumulative}><path d={financePath(financeCoordinates(finance.points,160,24,2))} fill="none" stroke="currentColor" strokeWidth="1.25" vectorEffect="non-scaling-stroke"/></svg>;
  if (metric === "winrate" || metric === "process") {
    const value = !ready ? null : metric === "process" ? score : analytics.totalTrades && outcomesConfirmed ? analytics.winRate * 100 : null;
    const process = metric === "process";
    return <div className={styles.gauge} role={value === null ? undefined : "meter"} aria-label={value === null ? undefined : process ? dict.journal.processScoreLabel : dict.journal.dashboard.kpi.winrate} aria-valuemin={value === null ? undefined : 0} aria-valuemax={value === null ? undefined : 100} aria-valuenow={value ?? undefined} aria-valuetext={value === null ? undefined : process ? `${value}/100` : `${value.toFixed(1)}%`} data-empty={value === null} data-kind={metric}>
      {process ? <svg viewBox="0 0 120 80" aria-hidden="true"><path d="M 12 64 A 48 48 0 0 1 108 64" pathLength="100" className={styles.gaugeTrack}/>{value !== null && value > 0 && <path d="M 12 64 A 48 48 0 0 1 108 64" pathLength="100" strokeDasharray={`${value} 100`} className={styles.gaugeProcess}/>}<text className={styles.gaugeMain} x="60" y="54" textAnchor="middle">{value ?? "—"}{value !== null && <tspan className={styles.gaugeSuffix}>/100</tspan>}</text><text x="8" y="78" className={styles.gaugeAxis}>0</text><text x="112" y="78" textAnchor="end" className={styles.gaugeAxis}>100</text></svg> : <svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="40" r="33" className={styles.gaugeTrack}/>{value !== null && <circle cx="40" cy="40" r="33" pathLength="100" strokeDasharray={`${value} 100`} strokeOpacity={value === 0 ? 0 : 1} transform="rotate(-90 40 40)" className={styles.gaugeWin}/>}<text className={styles.gaugeMain} x="40" y="40" dominantBaseline="central" textAnchor="middle">{value === null ? "—" : `${value.toFixed(1)}%`}</text></svg>}
    </div>;
  }
  if (metric === "profitFactor") {
    const value = finance.factor.value;
    const available = value !== null;
    const scale = factorScale(ready && available ? value : null);
    return scale ? <div><div className={`${styles.kpiTrack} ${styles.factorTrack}`} role="meter" aria-label={dict.journal.dashboard.kpi.profitFactor} aria-valuemin={0} aria-valuemax={3} aria-valuenow={Math.min(scale.actual, 3)} aria-valuetext={`${scale.actual.toFixed(2)} · ${t.pfScale}`}><span style={{ width: `${scale.width}%` }} className={styles.factorFill}/></div><div className={styles.factorAxis} aria-hidden="true"><span>0</span><span>1</span><span>3+</span></div></div> : <div className={styles.neutralScale} aria-hidden="true"><div className={`${styles.kpiTrack} ${styles.factorTrack}`}/><div className={styles.factorAxis}><span>0</span><span>1</span><span>3+</span></div></div>;
  }
  if (metric === "avgWinLoss") {
    const win = finance.avgWin, loss = finance.avgLoss;
    const ratio = ready ? comparisonScale(win, loss) : null;
    return ratio === null ? <div className={styles.comparison} aria-hidden="true"/> : <div className={styles.comparison} role="img" aria-label={`${dict.journal.dashboard.kpi.avgWinLoss}: ${win?.toFixed(2)} / ${loss?.toFixed(2)}`}><span className={styles.winFill} style={{ width: `${ratio}%` }}/><span className={styles.lossFill} style={{ width: `${100 - ratio}%` }}/></div>;
  }
  return <div className={styles.neutralSpark} aria-hidden="true"/>;
}
