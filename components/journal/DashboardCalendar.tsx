"use client";
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { Account, Trade } from "@/lib/journal/types";
import type { Dictionary } from "@/lib/i18n/types";
import { calculateCalendarMonth } from "@/lib/journal/stats";
import { completeResult, dashboardResult, type DashboardUnit } from "@/lib/journal/dashboard";
import { dayKeyInZone } from "@/lib/day-key";
import { Button, Modal } from "@/components/ui";
import { DashboardTradeList } from "./DashboardPanels";
import styles from "./Dashboard.module.css";

export function DashboardCalendar({ trades, accounts, unit, onUnitChange, dict, lang, timezone, onOpen, onAdd }: { trades: Trade[]; accounts: Account[]; unit: DashboardUnit; onUnitChange: (unit: DashboardUnit) => void; dict: Dictionary; lang: string; timezone: string; onOpen: (trade: Trade) => void; onAdd?: (date: string) => void }) {
  const today = dayKeyInZone(new Date(), timezone), [month, setMonth] = useState(today.slice(0, 7));
  const [year, monthNumber] = month.split("-").map(Number), t = dict.journal.dashboard2;
  const stats = useMemo(() => calculateCalendarMonth(year, monthNumber - 1, trades, accounts, { timeZone: timezone }), [year, monthNumber, trades, accounts, timezone]);
  const [selected, setSelected] = useState<string | null>(null);
  const selectedDay = stats.days.find(day => day.dateStr === selected);
  const monthTrades = stats.days.flatMap(day => day.trades);
  const currency = accounts.find(account => account.id === monthTrades[0]?.accountId)?.currency;
  const currencies = new Set(monthTrades.map(trade => accounts.find(account => account.id === trade.accountId)?.currency));
  const moneyComparable = currencies.size === 1 && !!currency && !currencies.has(undefined);
  const format = (value: number | null) => value === null ? "—" : unit === "R" ? `${value > 0 ? "+" : ""}${value.toFixed(2)} R` : unit === "percent" ? `${value > 0 ? "+" : ""}${value.toFixed(2)}%` : !moneyComparable ? "—" : new Intl.NumberFormat(lang, { style: "currency", currency: currency || "USD", maximumFractionDigits: 2 }).format(value);
  const shift = (offset: number) => { const next = new Date(Date.UTC(year, monthNumber - 1 + offset, 1)); setMonth(next.toISOString().slice(0, 7)); };
  const offset = (new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay() + 6) % 7;
  const weekdays = dict.questsPage.weekTab.days;
  return <section className={styles.panel} data-testid="dashboard-calendar" aria-label={t.calendar}>
    <div className={styles.calendarHead}><div className="flex flex-wrap items-center gap-2"><h3>{t.calendar}</h3><button className="min-h-10 min-w-10 grid place-items-center" aria-label={t.prevMonth} onClick={() => shift(-1)}><ChevronLeft size={16}/></button><b className="text-sm capitalize">{new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleDateString(lang, { month: "long", year: "numeric", timeZone: "UTC" })}</b><button className="min-h-10 min-w-10 grid place-items-center" aria-label={t.nextMonth} onClick={() => shift(1)}><ChevronRight size={16}/></button></div>
      <div className="flex items-center gap-3 text-xs"><span><span>{t.month}</span> <b>{monthTrades.length ? format(dashboardResult(monthTrades, accounts, unit)) : "—"}</b></span><div className={styles.units} role="radiogroup" aria-label={t.units}>{(["money", "R", "percent"] as const).map(value => <button type="button" role="radio" aria-checked={unit === value} disabled={value === "percent" && !completeResult(trades, accounts, "percent")} title={value === "percent" ? t.percentUnavailable : undefined} onClick={() => onUnitChange(value)} key={value}>{value === "money" ? "$" : value === "percent" ? "%" : "R"}</button>)}</div></div>
    </div>
    {unit === "percent" && <p className={styles.note}><span title={completeResult(trades, accounts, "percent") ? t.percentBasis : t.percentUnavailable}>{completeResult(trades, accounts, "percent") ? t.percentShort : t.basisMissing}</span></p>}
    {unit === "money" && <p className={styles.note} title={currencies.size > 1 ? dict.journal.dashboard.multiCurrencyWarning : undefined}>{currencies.size > 1 ? t.mixedCurrencies : moneyComparable ? currency : t.basisMissing}</p>}
    <p className={`${styles.note} mb-2`}>{dict.journal.dashboard.kpi.trades}: {stats.totalTradesCount} · {dict.journal.dashboard.kpi.winrate}: {stats.totalTradesCount ? (stats.winRate * 100).toFixed(1)+"%" : "—"}</p>
    <div className={styles.calendarGrid}>{[weekdays.mon, weekdays.tue, weekdays.wed, weekdays.thu, weekdays.fri, weekdays.sat, weekdays.sun].map((day, index) => <span key={index} className="text-center text-[10px] text-mu">{day}</span>)}
      {Array.from({ length: offset }, (_, index) => <div key={`pad-${index}`} aria-hidden="true"/>)}
      {stats.days.map(day => {
        const value = dashboardResult(day.trades, accounts, unit), tone = value === null || value === 0 ? "none" : value > 0 ? "win" : "loss";
        return <button type="button" key={day.dateStr} className={styles.day} data-tone={tone} aria-current={day.dateStr === today ? "date" : undefined} aria-label={`${day.dateStr}: ${day.tradesCount} · ${day.tradesCount ? format(value) : t.noTrades}`} onClick={() => setSelected(day.dateStr)}><span>{day.dayNumber}</span>{day.tradesCount ? <><strong className={value === null || value === 0 ? "text-tx" : value > 0 ? "text-long" : "text-short"} title={format(value)}>{format(value).replace(/ R$/, "R")}</strong><small title={`${dict.journal.dashboard.kpi.trades}: ${day.tradesCount}`}><span className={styles.dayTradeLabel}>{dict.journal.dashboard.kpi.trades}: </span>{day.tradesCount}</small></> : <small className={styles.noDayTrades}>{t.noTrades}</small>}</button>;
      })}
    </div>
    <div className={styles.weeks}>{stats.weeks.map(week => {
      // Reuse the aggregator's Monday-first week grouping; no new trading history.
      const first = (week.weekNumber - 1) * 7 - offset;
      const rows = stats.days.slice(Math.max(0, first), first + 7).flatMap(day => day.trades);
      return <div key={week.weekNumber}>{t.week} {week.weekNumber} · {week.tradesCount}<strong>{rows.length ? format(dashboardResult(rows, accounts, unit)) : "—"}</strong></div>;
    })}</div><p className={`${styles.note} mt-3`}>{t.wins} · {t.losses} · {t.zero} · {t.noTrades}</p>
    <Modal isOpen={!!selectedDay} onClose={() => setSelected(null)} title={`${t.dayDetails} · ${selected || ""}`} closeLabel={t.close}>
      {selectedDay && <div data-testid="day-trades-modal"><p className="text-lg font-semibold">{selectedDay.tradesCount ? format(dashboardResult(selectedDay.trades, accounts, unit)) : t.noTrades}</p><DashboardTradeList trades={selectedDay.trades} accounts={accounts} dict={dict} lang={lang} timezone={timezone} onOpen={trade => { setSelected(null); onOpen(trade); }}/><div className="flex gap-2 mt-3"><Button variant="secondary" onClick={() => setSelected(null)}>{dict.confirmDialog.cancel}</Button>{onAdd && <Button onClick={() => { onAdd(selectedDay.dateStr); setSelected(null); }}>{dict.journal.overview.addTrade}</Button>}</div></div>}
    </Modal>
  </section>;
}
