"use client";
import React, { useMemo, useState } from "react";
import type { Account, Trade } from "@/lib/journal/types";
import type { DashboardUnit } from "@/lib/journal/dashboard";
import type { FinanceBasis } from "@/lib/journal/dashboard-finance";
import { formatFinance } from "@/lib/journal/dashboard-finance";
import { dayKeyInZone, weekdayOfKey } from "@/lib/day-key";
import { reportGroupKey, reportSummary, reportInstant } from "@/lib/journal/reports";
import type { ReportWords } from "./ReportsElements";
import styles from "./Reports.module.css";
import { ReportSelect } from "./ReportsUI";

export function ReportsHeatmap({
  rows,
  accounts,
  unit,
  zone,
  basis,
  t,
  lang,
  onOpen,
}: {
  rows: Trade[];
  accounts: Account[];
  unit: DashboardUnit;
  zone: string;
  basis: FinanceBasis;
  t: ReportWords;
  lang: string;
  onOpen: (title: string, rows: Trade[]) => void;
}) {
  const [metric, setMetric] = useState<"net" | "count" | "winRate" | "averageR">("net");
  const cells = useMemo(() => {
    const buckets = new Map<string, Trade[]>();
    for (const trade of rows) {
      const at = reportInstant(trade.openedAt);
      if (at === null || at > Date.parse(trade.closedAt!)) continue;
      const key =
          weekdayOfKey(dayKeyInZone(new Date(at), zone)) +
          ":" +
          reportGroupKey(trade, "hour", zone),
        bucket = buckets.get(key);
      if (bucket) bucket.push(trade);
      else buckets.set(key, [trade]);
    }
    return Array.from({ length: 168 }, (_, i) => {
      const day = Math.floor(i / 24),
        hour = i % 24,
        points = buckets.get(day + ":" + String(hour).padStart(2, "0")) || [];
      const summary = reportSummary(points, accounts, unit, zone, basis);
      return { day, hour, points, summary };
    });
  }, [rows, accounts, unit, zone, basis]);
  const value = (cell: (typeof cells)[number]) =>
    !cell.points.length
      ? null
      : metric === "count"
        ? cell.points.length
        : metric === "winRate"
          ? cell.summary.outcomes.winRate
          : metric === "averageR"
            ? cell.summary.averageR
            : cell.summary.finance.result;
  const maximum = Math.max(1, ...cells.map((cell) => Math.abs(value(cell) ?? 0)));
  const weekday = (day: number) =>
    new Intl.DateTimeFormat(lang, { weekday: "long", timeZone: "UTC" }).format(
      new Date(Date.UTC(2026, 10, 2 + day, 12))
    );
  const format = (n: number | null) =>
    n === null
      ? "—"
      : metric === "count"
        ? String(n)
        : metric === "winRate"
          ? new Intl.NumberFormat(lang, { style: "percent", maximumFractionDigits: 1 }).format(n)
          : formatFinance(n, metric === "averageR" ? "R" : unit, basis.currency, lang);
  return (
    <section className={styles.panel}>
      <div className={styles.header}>
        <h3>{t.heatmap}</h3>
        <label className={styles.field}>
          {t.result}
          <ReportSelect
            aria-label={t.heatmap}
            value={metric}
            onChange={(e) => setMetric(e.target.value as typeof metric)}
          >
            {(["net", "count", "winRate", "averageR"] as const).map((key) => (
              <option key={key} value={key}>
                {t[key]}
              </option>
            ))}
          </ReportSelect>
        </label>
      </div>
      <div className={styles.scroll}>
        <div className={styles.heat}>
          <span>{t.weekday}</span>
          {Array.from({ length: 24 }, (_, h) => (
            <span key={h}>{String(h).padStart(2, "0")}:00</span>
          ))}
          {Array.from({ length: 7 }, (_, day) => (
            <React.Fragment key={day}>
              <span>{weekday(day)}</span>
              {cells.slice(day * 24, day * 24 + 24).map((cell) => {
                const n = value(cell),
                  text = format(n),
                  name = `${weekday(day)} ${String(cell.hour).padStart(2, "0")}:00`,
                  alpha = n === null ? 0 : 0.12 + (Math.abs(n) / maximum) * 0.55;
                return (
                  <button
                    key={cell.hour}
                    disabled={!cell.points.length}
                    aria-label={`${name} · ${text}`}
                    onClick={() => onOpen(name, cell.points)}
                    title={`${cell.points.length} · ${text}`}
                    style={{
                      background:
                        n === null || n === 0
                          ? undefined
                          : `rgba(${n < 0 ? "220,80,104" : "20,185,140"},${alpha})`,
                    }}
                  >
                    {text}
                  </button>
                );
              })}
            </React.Fragment>
          ))}
        </div>
      </div>
      <p className={styles.muted}>
        {t.hours} · {t.coverage}: {cells.reduce((n, c) => n + c.points.length, 0)}/{rows.length}
      </p>
    </section>
  );
}
