"use client";
import React from "react";
import type { Dictionary } from "@/lib/i18n/types";
import type { EquityPoint, JournalAnalytics } from "@/lib/journal/stats";
import type { DashboardUnit } from "@/lib/journal/dashboard";
import styles from "./Dashboard.module.css";

/** Display coordinates only; never used for financial results or saved scores. */
export function factorScale(value: number | null) {
  return value !== null && Number.isFinite(value) && value >= 0
    ? { width: Math.min(value, 3) / 3 * 100, actual: value, max: 3 }
    : null;
}
export function comparisonScale(win: number | null, loss: number | null) {
  if (win === null || loss === null || !Number.isFinite(win) || !Number.isFinite(loss)) return null;
  const total = Math.abs(win) + Math.abs(loss);
  return total > 0 ? Math.abs(win) / total * 100 : null;
}

export function DashboardKpiScale({ metric, analytics, points, unit, score, factorAvailable, ready, dict }: {
  metric: string; analytics: JournalAnalytics; points: EquityPoint[]; unit: DashboardUnit;
  score: number | null; factorAvailable: boolean; ready: boolean; dict: Dictionary;
}) {
  const t = dict.journal.dashboard2;

  if (ready && metric === "result" && points.length >= 3) {
    const values = points.map(point => unit === "R" ? point.rMultipleCum : unit === "money" ? point.moneyCum : point.percentCum);
    if (values.some(value => value === null || !Number.isFinite(value))) return null;
    const ys = values as number[], min = Math.min(...ys), range = Math.max(...ys) - min || 1;
    const path = ys.map((value, index) => `${index / (ys.length - 1) * 160},${22 - (value - min) / range * 20}`).join(" ");
    return <svg className={styles.spark} viewBox="0 0 160 24" role="img" aria-label={t.cumulative}><polyline points={path} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/></svg>;
  }
  if (metric === "winrate" || metric === "process") {
    const value = !ready ? null : metric === "process" ? score : analytics.totalTrades ? analytics.winRate * 100 : null;
    const process = metric === "process";
    return <div className={styles.gauge} role={value === null ? undefined : "meter"} aria-label={value === null ? undefined : process ? dict.journal.processScoreLabel : dict.journal.dashboard.kpi.winrate} aria-valuemin={value === null ? undefined : 0} aria-valuemax={value === null ? undefined : 100} aria-valuenow={value ?? undefined} aria-valuetext={value === null ? undefined : process ? `${value}/100` : `${value.toFixed(1)}%`} data-empty={value === null} data-kind={metric}>
      {process ? <svg viewBox="0 0 110 62" aria-hidden="true"><path d="M 10 52 A 45 45 0 0 1 100 52" pathLength="100" className={styles.gaugeTrack}/>{value !== null && value > 0 && <path d="M 10 52 A 45 45 0 0 1 100 52" pathLength="100" strokeDasharray={`${value} 100`} className={styles.gaugeProcess}/>}<text className={styles.gaugeMain} x="55" y="44" textAnchor="middle">{value ?? "—"}{value !== null && <tspan className={styles.gaugeSuffix}>/100</tspan>}</text><text x="7" y="62" className={styles.gaugeAxis}>0</text><text x="105" y="62" textAnchor="end" className={styles.gaugeAxis}>100</text></svg> : <svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="27" className={styles.gaugeTrack}/>{value !== null && <circle cx="32" cy="32" r="27" pathLength="100" strokeDasharray={`${value} 100`} strokeOpacity={value === 0 ? 0 : 1} transform="rotate(-90 32 32)" className={styles.gaugeWin}/>}<text className={styles.gaugeMain} x="32" y="36" textAnchor="middle">{value === null ? "—" : `${value.toFixed(1)}%`}</text></svg>}
    </div>;
  }
  if (metric === "profitFactor") {
    const value = unit === "R" ? analytics.profitFactorR : analytics.profitFactorMoney;
    const available = factorAvailable;
    const scale = factorScale(ready && available ? value : null);
    return scale ? <div><div className={`${styles.kpiTrack} ${styles.factorTrack}`} role="meter" aria-label={dict.journal.dashboard.kpi.profitFactor} aria-valuemin={0} aria-valuemax={3} aria-valuenow={Math.min(scale.actual, 3)} aria-valuetext={`${scale.actual.toFixed(2)} · ${t.pfScale}`}><span style={{ width: `${scale.width}%` }} className={styles.factorFill}/></div><div className={styles.factorAxis} aria-hidden="true"><span>0</span><span>1</span><span>3+</span></div></div> : <div className={styles.neutralScale} aria-hidden="true"><div className={`${styles.kpiTrack} ${styles.factorTrack}`}/><div className={styles.factorAxis}><span>0</span><span>1</span><span>3+</span></div></div>;
  }
  if (metric === "avgWinLoss") {
    const ratio = ready ? comparisonScale(analytics.avgWinR, analytics.avgLossR) : null;
    return ratio === null ? <div className={styles.comparison} aria-hidden="true"/> : <div className={styles.comparison} role="img" aria-label={`${dict.journal.dashboard.kpi.avgWinLoss}: ${analytics.avgWinR?.toFixed(2)} R / ${analytics.avgLossR?.toFixed(2)} R`}><span className={styles.winFill} style={{ width: `${ratio}%` }}/><span className={styles.lossFill} style={{ width: `${100 - ratio}%` }}/></div>;
  }
  return <div className={styles.neutralSpark} aria-hidden="true"/>;
}
