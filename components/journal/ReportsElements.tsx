"use client";
import React, { useState } from "react";
import { ArrowDownUp } from "lucide-react";
import type { Dictionary } from "@/lib/i18n/types";
import type { ReportRow } from "@/lib/journal/reports";
import { finite } from "@/lib/journal/reports";
import { formatFinance } from "@/lib/journal/dashboard-finance";
import { financeCoordinates, financePath } from "./DashboardCurve";
import type { DashboardFinance } from "@/lib/journal/dashboard-finance";
import styles from "./Reports.module.css";

export type ReportWords = Dictionary["journal"]["reports2"];
export const tone = (v: number | null) =>
  v === null ? "text-mu" : v > 0 ? "text-long" : v < 0 ? "text-short" : "text-tx";
export function ReportBars({
  title,
  rows,
  label,
  value,
  format,
  onOpen,
  t,
}: {
  title: string;
  rows: ReportRow[];
  label: (r: ReportRow) => string;
  value: (r: ReportRow) => number | null;
  format: (n: number | null) => string;
  onOpen: (r: ReportRow) => void;
  t: ReportWords;
}) {
  const max = Math.max(1, ...rows.map((row) => Math.abs(value(row) ?? 0)));
  return (
    <section className={styles.panel}>
      <h3>{title}</h3>
      {!rows.length ? (
        <p className={styles.empty}>{t.empty}</p>
      ) : (
        <div className={styles.bars}>
          {rows.map((row) => {
            const n = value(row);
            return (
              <button
                type="button"
                className={styles.bar}
                key={row.key}
                onClick={() => onOpen(row)}
                aria-label={`${label(row)}: ${format(n)} · ${t.details}`}
              >
                <span title={label(row)}>{label(row)}</span>
                <span className={styles.track}>
                  <i
                    style={{
                      width: n === null ? 0 : (Math.abs(n) / max) * 50 + "%",
                      left: n === null || n >= 0 ? "50%" : 50 - (Math.abs(n) / max) * 50 + "%",
                      background: n !== null && n < 0 ? "rgb(var(--c-short))" : undefined,
                    }}
                  />
                </span>
                <strong className={tone(n)}>{format(n)}</strong>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
export function ReportCurve({
  finance,
  t,
  lang,
  onOpen,
}: {
  finance: DashboardFinance;
  t: ReportWords;
  lang: string;
  onOpen: (id?: string) => void;
}) {
  const points = financeCoordinates(finance.points, 640, 180, 14),
    format = (v: number | null) => formatFinance(v, finance.unit, finance.basis.currency, lang);
  const [active, setActive] = useState<number | null>(null);
  return (
    <section className={`${styles.panel} ${styles.curve}`}>
      <h3>{t.curve}</h3>
      <p className={styles.muted}>
        {t.coverage}: {finance.known}/{finance.total} · {t.resultHelp}
      </p>
      {!finance.known ? (
        <p className={styles.empty}>{t.empty}</p>
      ) : (
        <>
          <svg
            viewBox="0 0 640 180"
            role="img"
            aria-label={`${t.curve}: ${format(finance.result)}`}
          >
            <path d="M14 166H626" stroke="currentColor" opacity=".15" />
            <path d={financePath(points)} fill="none" stroke="#a38ad1" strokeWidth="2" />
            {points.map((p, i) =>
              p.y === null ? null : (
                <g
                  key={p.id || "baseline"}
                  role={p.id ? "button" : undefined}
                  tabIndex={p.id ? 0 : undefined}
                  aria-label={`${p.date} · ${format(p.value)}`}
                  onClick={() => onOpen(p.id)}
                  onKeyDown={(event) => {
                    if (p.id && (event.key === "Enter" || event.key === " ")) {
                      event.preventDefault();
                      onOpen(p.id);
                    }
                  }}
                  onFocus={() => setActive(i)}
                  onMouseEnter={() => setActive(i)}
                  onBlur={() => setActive(null)}
                >
                  <circle cx={p.x} cy={p.y} r={active === i ? 5 : 3} fill="#a38ad1">
                    <title>
                      {p.date} · {format(p.value)}
                    </title>
                  </circle>
                  <rect x={p.x - 9} y="0" width="18" height="180" fill="transparent" />
                </g>
              )
            )}
          </svg>
          <div className={styles.toolbar}>
            <span className={styles.muted}>{points[0]?.date}</span>
            <span className={styles.muted}>
              {active !== null
                ? `${points[active].date} · ${format(points[active].value)}`
                : format(finance.result)}
            </span>
            <span className={styles.muted}>{points.at(-1)?.date}</span>
          </div>
        </>
      )}
    </section>
  );
}
const columns = [
  "trades",
  "net",
  "winRate",
  "averageR",
  "totalR",
  "factor",
  "avgWin",
  "avgLoss",
  "expectancy",
  "drawdown",
  "holding",
] as const;
type Column = (typeof columns)[number];
export function reportCell(row: ReportRow, col: Column): number | null {
  const s = row.summary;
  return col === "trades"
    ? row.trades.length
    : col === "net"
      ? s.finance.result
      : col === "winRate"
        ? s.outcomes.winRate
        : col === "averageR"
          ? s.averageR
          : col === "totalR"
            ? s.r.result
            : col === "factor"
              ? s.finance.factor.value
              : col === "avgWin"
                ? s.finance.avgWin
                : col === "avgLoss"
                  ? s.finance.avgLoss
                  : col === "expectancy"
                    ? s.expectancy
                    : col === "holding"
                      ? s.holding
                      : s.drawdown;
}
export function reportCellText(row: ReportRow, col: Column, lang: string, t: ReportWords): string {
  const v = reportCell(row, col),
    s = row.summary;
  if (col === "factor" && s.finance.factor.state === "no-losses") return t.noLoss;
  if (v === null) return "—";
  if (col === "trades") return String(v);
  if (col === "holding") return v.toFixed(1);
  if (col === "winRate")
    return new Intl.NumberFormat(lang, { style: "percent", maximumFractionDigits: 1 }).format(v);
  if (col === "factor") return v.toFixed(2);
  return formatFinance(
    col === "drawdown" ? -v : v,
    col === "averageR" || col === "totalR" ? "R" : s.finance.unit,
    s.finance.basis.currency,
    lang
  );
}
export function ReportTable({
  rows,
  label,
  onOpen,
  t,
  lang,
}: {
  rows: ReportRow[];
  label: (r: ReportRow) => string;
  onOpen: (r: ReportRow) => void;
  t: ReportWords;
  lang: string;
}) {
  const [sort, setSort] = useState<Column | "group">("group"),
    [ascending, setAscending] = useState(true);
  const sorted = [...rows].sort((a, b) => {
    if (sort === "group") return (ascending ? 1 : -1) * label(a).localeCompare(label(b));
    const x = reportCell(a, sort),
      y = reportCell(b, sort);
    if (!["trades", "winRate", "averageR", "totalR", "holding"].includes(sort)) {
      const bucket = (r: ReportRow) =>
        sort === "factor"
          ? (r.summary.finance.factor.basis === "money"
              ? r.summary.finance.factor.currency
              : r.summary.finance.factor.basis) || "unknown"
          : r.summary.finance.unit === "R"
            ? "R"
            : r.summary.finance.basis.currency || "unknown";
      const units = bucket(a).localeCompare(bucket(b));
      if (units) return units;
    }
    return x === null ? (y === null ? 0 : 1) : y === null ? -1 : (ascending ? 1 : -1) * (x - y);
  });
  return (
    <section className={styles.panel} data-testid="reports-table">
      <h3>{t.summary}</h3>
      {!rows.length ? (
        <p className={styles.empty}>{t.empty}</p>
      ) : (
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                {(["group", ...columns] as const).map((col) => (
                  <th
                    key={col}
                    scope="col"
                    aria-sort={sort === col ? (ascending ? "ascending" : "descending") : "none"}
                  >
                    <button
                      onClick={() => {
                        setSort(col);
                        setAscending(sort === col ? !ascending : col === "group");
                      }}
                    >
                      {t[col]}
                      <ArrowDownUp size={12} aria-hidden="true" />
                    </button>
                  </th>
                ))}
                <th scope="col">{t.coverage}</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((row) => (
                <tr key={row.key}>
                  <td>
                    <button onClick={() => onOpen(row)}>{label(row)}</button>
                  </td>
                  {columns.map((col) => (
                    <td
                      key={col}
                      data-report={col}
                      className={
                        col === "net" || col === "totalR" ? tone(reportCell(row, col)) : undefined
                      }
                    >
                      {reportCellText(row, col, lang, t)}
                    </td>
                  ))}
                  <td>
                    {row.summary.finance.known}/{row.trades.length} · R {row.summary.r.known}/
                    {row.trades.length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
