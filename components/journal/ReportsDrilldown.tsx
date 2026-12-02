"use client";
import React, { useState } from "react";
import type { Account, Trade } from "@/lib/journal/types";
import type { DashboardUnit } from "@/lib/journal/dashboard";
import { finite, reportInstant } from "@/lib/journal/reports";
import { formatFinance } from "@/lib/journal/dashboard-finance";
import { dayKeyInZone } from "@/lib/day-key";
import { Modal, Button } from "@/components/ui";
import { ReportsDrillInsights } from "./ReportsDrillInsights";
import { tone, type ReportWords } from "./ReportsElements";
import styles from "./Reports.module.css";
import { ReportSelect } from "./ReportsUI";
export function ReportsDrilldown({
  drill,
  rows,
  accounts,
  names,
  unit,
  zone,
  t,
  lang,
  onClose,
  open,
  openTrade,
}: {
  drill: { title: string; ids: string[] };
  rows: Trade[];
  accounts: Account[];
  names: Record<string, string>;
  unit: DashboardUnit;
  zone: string;
  t: ReportWords;
  lang: string;
  onClose: () => void;
  open: (title: string, items: Trade[]) => void;
  openTrade: (trade: Trade) => void;
}) {
  const [drillQuery, setDrillQuery] = useState(""),
    [drillSort, setDrillSort] = useState<"date" | "instrument" | "result">("date"),
    [page, setPage] = useState(0);
  const word = (key: string) => t[key as keyof typeof t] || key;
  const number = (n: number | null) =>
    n === null ? "—" : new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(n);
  const ids = new Set(drill.ids);
  const relevant = drill
    ? rows.filter(
        (r) =>
          ids.has(r.id) &&
          [r.instrument, names[r.accountId], names[r.strategyId || ""]]
            .join(" ")
            .toLowerCase()
            .includes(drillQuery.toLowerCase())
      )
    : [];
  relevant.sort((a, b) =>
    drillSort === "instrument"
      ? a.instrument.localeCompare(b.instrument)
      : drillSort === "result"
        ? (a.result || "").localeCompare(b.result || "")
        : Date.parse(b.closedAt!) - Date.parse(a.closedAt!)
  );
  const detailRows = relevant.slice(page * 50, page * 50 + 50);

  return (
    <Modal
      isOpen={drill !== null}
      onClose={onClose}
      title={drill?.title || t.details}
      closeLabel={t.close}
      size="xl"
      fullOnMobile
      data-testid="reports-drilldown"
    >
      <div className={styles.root}>
        <div className={styles.toolbar}>
          <label className={styles.field}>
            {t.search}
            <input
              type="search"
              aria-label={t.search}
              value={drillQuery}
              onChange={(e) => {
                setDrillQuery(e.target.value);
                setPage(0);
              }}
            />
          </label>
          <label className={styles.field}>
            {t.result}
            <ReportSelect
              aria-label={t.result}
              value={drillSort}
              onChange={(e) => setDrillSort(e.target.value as typeof drillSort)}
            >
              <option value="date">{t.date}</option>
              <option value="instrument">{t.instrument}</option>
              <option value="result">{t.result}</option>
            </ReportSelect>
          </label>
        </div>
        <p className={styles.muted}>
          {t.matches}: {relevant.length}
        </p>
        <ReportsDrillInsights
          rows={relevant}
          accounts={accounts}
          unit={unit}
          zone={zone}
          t={t}
          lang={lang}
          onOpen={open}
          onTrade={openTrade}
        />
        <div className={styles.scroll}>
          <table className={styles.table}>
            <thead>
              <tr>
                {[
                  t.date,
                  t.instrument,
                  t.account,
                  t.strategy,
                  t.direction,
                  t.result,
                  t.net,
                  t.riskPercent,
                  t.riskMoney,
                  t.averageR,
                  t.opened,
                  t.closed,
                  t.open,
                ].map((key, i) => (
                  <th key={key + i}>{key}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {detailRows.map((r) => (
                <tr key={r.id}>
                  <td>{dayKeyInZone(new Date(r.closedAt!), zone)}</td>
                  <td>{r.instrument}</td>
                  <td>{names[r.accountId] || t.unknown}</td>
                  <td>
                    {r.strategyId ? names[r.strategyId] || t.deleted : t.noStrategy} ·{" "}
                    {r.strategyVersion ?? "—"}
                  </td>
                  <td>{word(r.direction)}</td>
                  <td>
                    {r.result === "win"
                      ? t.wins
                      : r.result === "loss"
                        ? t.losses
                        : r.result === "breakeven"
                          ? t.be
                          : t.unknown}
                  </td>
                  <td className={tone(finite(r.pnlMoney) ? r.pnlMoney : null)}>
                    {formatFinance(
                      finite(r.pnlMoney) ? r.pnlMoney : null,
                      "money",
                      accounts.find((a) => a.id === r.accountId)?.currency || null,
                      lang
                    )}
                  </td>
                  <td>{number(finite(r.riskPercent) ? r.riskPercent : null)}</td>
                  <td>
                    {formatFinance(
                      finite(r.riskAmount) ? r.riskAmount : null,
                      "money",
                      accounts.find((a) => a.id === r.accountId)?.currency || null,
                      lang
                    )}
                  </td>
                  <td>
                    {formatFinance(finite(r.rMultiple) ? r.rMultiple : null, "R", null, lang)}
                  </td>
                  <td>
                    {reportInstant(r.openedAt) !== null
                      ? new Date(r.openedAt).toLocaleString(lang, { timeZone: zone })
                      : "—"}
                  </td>
                  <td>{new Date(r.closedAt!).toLocaleString(lang, { timeZone: zone })}</td>
                  <td>
                    <Button variant="ghost" size="sm" onClick={() => openTrade(r)}>
                      {t.open}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className={styles.toolbar}>
          <Button variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
            {t.previous}
          </Button>
          <span>
            {page + 1} / {Math.max(1, Math.ceil(relevant.length / 50))}
          </span>
          <Button
            variant="secondary"
            disabled={(page + 1) * 50 >= relevant.length}
            onClick={() => setPage((p) => p + 1)}
          >
            {t.next}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
