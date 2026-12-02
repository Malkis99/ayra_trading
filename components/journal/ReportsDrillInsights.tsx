"use client";
import React from "react";
import type { Account, Trade } from "@/lib/journal/types";
import type { DashboardUnit } from "@/lib/journal/dashboard";
import { formatFinance } from "@/lib/journal/dashboard-finance";
import { reportGroups, reportSummary, type ReportRow } from "@/lib/journal/reports";
import { ReportBars, ReportCurve, type ReportWords } from "./ReportsElements";
import styles from "./Reports.module.css";

/** A selected instrument/strategy retains the same projection for its directional, session and history detail. */
export function ReportsDrillInsights({
  rows,
  accounts,
  unit,
  zone,
  t,
  lang,
  onOpen,
  onTrade,
}: {
  rows: Trade[];
  accounts: Account[];
  unit: DashboardUnit;
  zone: string;
  t: ReportWords;
  lang: string;
  onOpen: (title: string, rows: Trade[]) => void;
  onTrade: (trade: Trade) => void;
}) {
  const s = reportSummary(rows, accounts, unit, zone),
    word = (key: string) => t[key as keyof typeof t] || key;
  const bars = (group: "direction" | "session") => {
    const groups = reportGroups(rows, accounts, group, unit, zone);
    return (
      <ReportBars
        title={t[group]}
        rows={groups}
        label={(r) => word(r.key)}
        value={(r) => r.summary.finance.result}
        format={(v) => formatFinance(v, unit, s.finance.basis.currency, lang)}
        onOpen={(r: ReportRow) => onOpen(word(r.key), r.trades)}
        t={t}
      />
    );
  };
  return (
    <details>
      <summary>
        {t.summary} · {t.direction} / {t.session}
      </summary>
      <div className={`${styles.root} mt-3`}>
        <div className={styles.pairs}>
          {bars("direction")}
          {bars("session")}
        </div>
        <ReportCurve
          finance={s.finance}
          t={t}
          lang={lang}
          onOpen={(id) => {
            const trade = rows.find((r) => r.id === id);
            if (trade) onTrade(trade);
          }}
        />
      </div>
    </details>
  );
}
