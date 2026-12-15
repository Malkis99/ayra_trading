"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Camera, ChevronDown, ChevronRight, Columns3, Eye, Info, List, Plus, Rows3, Search, ShieldAlert } from "lucide-react";
import { TradeInlineEdit } from "./TradeInlineEdit";
import { ruleSummary, type QuickTradePatch } from "@/lib/journal/score-review";
import type { Account, Strategy, Trade } from "@/lib/journal/types";
import { hasViolation, type SortDir } from "@/lib/journal/overview";
import type { Dictionary } from "@/lib/i18n/types";
import { AppStorage } from "@/lib/storage";
import { Button, Checkbox, EmptyState, FilterChip, Input, Modal, Segmented, Select } from "@/components/ui";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import { CORE_COLUMNS, DEFAULT_COLUMNS, DEFAULT_COLUMN_ORDER, EXTRA_COLUMNS, finiteNumber, columnPreferences, moveVisibleColumn, plannedRR, professionalTradeDays, type ExtraColumn, type ProfessionalSortKey, type TradeColumn } from "@/lib/journal/professional-trades";
import { tradeDayPages, tradeDaySummary, type TradeDay, type TradeView } from "@/lib/journal/trades-view";
import { cn } from "@/components/ui/cn";
import { TradeMistakes } from "./TradeMistakes";
import presentation from "./TradesPresentation.module.css";
import { formatSignedMoney, formatSignedR, type JournalUnit } from "./JournalKpiStrip";
import { displayTimeZone } from "@/lib/time-zone";

const VIEW_KEY = "ayra_journal_trade_view_v1";
const COLUMNS_KEY = "ayra_journal_trade_columns_v1";
const PAGE_SIZE = 50;

type Props = {
  trades: Trade[];
  accounts: Account[];
  strategies: Strategy[];
  tz: string;
  unit: JournalUnit;
  dict: Dictionary;
  lang: string;
  formatTradeValue: (t: Trade) => string;
  onOpenTrade: (t: Trade) => void;
  onAddTrade: () => void;
  onQuickSave?: (trade: Trade, patch: QuickTradePatch) => Promise<void>;
  onEditTrade?: (trade: Trade) => void;
  readOnly?: boolean;
  /** Reports the trades left after the table filters (used by "Export → as in the table"). */
  onFilteredChange?: (trades: Trade[]) => void;
};

type Filters = {
  account: string | null;
  instrument: string | null;
  strategy: string | null;
  result: string | null;
  mistakes: string | null;
  period: string | null;
  direction: string | null;
  screenshots: string | null;
};
const NO_FILTERS: Filters = { account: null, instrument: null, strategy: null, result: null, mistakes: null, period: null, direction: null, screenshots: null };

/** Two read-only layouts share filters, account, sorting and the same complete local-day groups. */
export function TradesTable({ trades, accounts, strategies, tz, unit, dict, lang, formatTradeValue, onOpenTrade, onAddTrade, onQuickSave, onEditTrade, readOnly, onFilteredChange }: Props) {
  const t = dict.journal.overview;
  const tt = dict.journal.tradesTab;
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [sortKey, setSortKey] = useState<ProfessionalSortKey>("date");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [view, setView] = useState<TradeView>("list");
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [page, setPage] = useState(1);
  const [helpOpen, setHelpOpen] = useState(false);
  const p = dict.journal.professional;
  const polish = dict.journal.polish;
  const inline = (kind: "instrument" | "session" | "rules" | "strategy", trade: Trade, children: React.ReactNode) => <TradeInlineEdit kind={kind} trade={trade} strategy={strategyOf(trade.strategyId)} instruments={instruments} dict={dict} readOnly={readOnly} onSave={onQuickSave} onEdit={onEditTrade}>{children}</TradeInlineEdit>;
  const shortLabel = (column: ExtraColumn) => column in polish.short ? polish.short[column as keyof typeof polish.short] : p.labels[column];
  const [columnsOpen, setColumnsOpen] = useState(false);
  const [columns, setColumns] = useState<ExtraColumn[]>([...DEFAULT_COLUMNS]);
  const [columnOrder, setColumnOrder] = useState<TradeColumn[]>([...DEFAULT_COLUMN_ORDER]);
  const [columnError, setColumnError] = useState(false);
  const columnSpace = useRef(AppStorage.getActiveSpaceId());
  useEffect(() => {
    const loadPreferences = () => { const prefs = columnPreferences(AppStorage.getItem(COLUMNS_KEY)); setColumns(prefs.visible); setColumnOrder(prefs.order); };
    const load = () => { columnSpace.current = AppStorage.getActiveSpaceId(); loadPreferences(); setColumnError(false); setColumnsOpen(false); };
    load();
    const unsubscribe = spaceTabChannel.subscribe(load);
    const sync = () => loadPreferences();
    window.addEventListener("storage", sync);
    return () => { unsubscribe(); window.removeEventListener("storage", sync); };
  }, []);
  const saveColumns = (next: ExtraColumn[], order = columnOrder) => {
    if (columnSpace.current !== AppStorage.getActiveSpaceId()) { setColumnsOpen(false); return; }
    setColumns(next); setColumnOrder(order);
    const encoded = JSON.stringify({ version: 2, visible: next, order });
    AppStorage.setItem(COLUMNS_KEY, encoded);
    setColumnError(AppStorage.getItem(COLUMNS_KEY) !== encoded);
  };
  const shown = (column: TradeColumn) => (CORE_COLUMNS as readonly string[]).includes(column) || columns.includes(column as ExtraColumn);
  const columnCount = CORE_COLUMNS.length + columns.length;

  useEffect(() => {
    try {
      const saved = AppStorage.getItem(VIEW_KEY);
      if (saved === "list" || saved === "days") setView(saved);
    } catch {}
  }, []);
  const changeView = (d: TradeView) => {
    setView(d);
    try {
      AppStorage.setItem(VIEW_KEY, d);
    } catch {}
  };

  const setFilter = (key: keyof Filters, value: string | null) => {
    setFilters((f) => ({ ...f, [key]: value }));
    setPage(1);
  };
  const activeCount = Object.values(filters).filter(Boolean).length + (query.trim() ? 1 : 0);

  const accountName = (id: string) => {
    const a = accounts.find((x) => x.id === id);
    return a ? a.name || dict.journal.accountsTab.mainAccountDefaultName : "—";
  };
  const strategyOf = (id?: string | null) => strategies.find((s) => s.id === id);

  const instruments = useMemo(() => Array.from(new Set(trades.map((x) => x.instrument))).sort(), [trades]);

  const filtered = useMemo(() => {
    const nowMs = Date.now();
    const q = query.trim().toUpperCase();
    return trades.filter((x) => {
      if (filters.account && x.accountId !== filters.account) return false;
      if (filters.instrument && x.instrument !== filters.instrument) return false;
      if (filters.strategy && (filters.strategy === "none" ? Boolean(x.strategyId) : x.strategyId !== filters.strategy)) return false;
      if (filters.result && (x.status !== "closed" || x.result !== filters.result)) return false;
      if (filters.mistakes === "with" && !hasViolation(x)) return false;
      if (filters.mistakes === "without" && hasViolation(x)) return false;
      if (filters.direction && x.direction !== filters.direction) return false;
      const shots = Boolean(x.attachmentIds && x.attachmentIds.length > 0);
      if (filters.screenshots === "with" && !shots) return false;
      if (filters.screenshots === "without" && shots) return false;
      if (filters.period) {
        const days = (nowMs - new Date(x.openedAt || x.createdAt).getTime()) / 86_400_000;
        if (days > Number(filters.period)) return false;
      }
      if (q && !x.instrument.toUpperCase().includes(q)) return false;
      return true;
    });
  }, [trades, filters, query]);

  useEffect(() => {
    onFilteredChange?.(filtered);
  }, [filtered, onFilteredChange]);
  const pages = useMemo(() => tradeDayPages(professionalTradeDays(filtered, tz, sortKey, sortDir, unit, accounts), PAGE_SIZE), [filtered, tz, sortKey, sortDir, unit, accounts]);
  const totalPages = pages.length;
  const currentPage = Math.min(page, totalPages);
  const groups = pages[currentPage - 1];
  const pageTrades = groups.flatMap(g => g.trades);
  const maxAbsR = Math.max(1, ...pageTrades.map(x => Math.abs(x.rMultiple ?? 0)));

  const locale = lang === "ru" ? "ru-RU" : "en-US";
  const dayLabel = (key: string) => {
    if (key === "unknown") return t.views.unknownDate;
    const [y, m, d] = key.split("-").map(Number);
    return new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "long", year: "numeric" }).format(new Date(y, m - 1, d));
  };
  const timeLabel = (iso: string) =>
    Number.isFinite(Date.parse(iso)) ? new Intl.DateTimeFormat(locale, { timeZone: displayTimeZone(tz), hour: "2-digit", minute: "2-digit" }).format(new Date(iso)) : "—";
  const dayTotal = (g: TradeDay) => {
    const summary = tradeDaySummary(g.trades, accounts);
    if (!summary.closed) return <span>{t.views.noClosed}</span>;
    if (unit === "money" || (unit === "R" && summary.netR === null)) {
      return <span>{summary.money.length ? summary.money.map(v => formatSignedMoney(v.value, v.currency, lang)).join(" · ") : "—"}{summary.partialMoney && <span className="ml-1 text-xs text-mu">{t.views.partial}</span>}</span>;
    }
    if (unit === "percent") return <span title={t.views.percentBase}>{summary.percent == null ? "—" : `${summary.percent > 0 ? "+" : ""}${summary.percent.toFixed(2)}%`}</span>;
    return <span>{formatSignedR(summary.netR)}{summary.partialR && <span className="ml-1 text-xs text-mu">{t.views.partial}</span>}</span>;
  };
  const daySign = (g: TradeDay) => {
    const s = tradeDaySummary(g.trades, accounts);
    return unit === "percent" ? s.percent ?? 0 : unit === "R" && s.netR !== null ? s.netR : s.money.length === 1 ? s.money[0].value : 0;
  };

  const toggleSort = (key: ProfessionalSortKey) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setSortKey(key);
      setSortDir(key === "instrument" ? "asc" : "desc");
    }
    setPage(1);
  };

  const resultTone = (x: Trade) => {
    if (x.status === "open") return "text-mu";
    const value = unit === "R" && finiteNumber(x.rMultiple) ? x.rMultiple : x.pnlMoney;
    const base = accounts.find(account => account.id === x.accountId)?.startBalance;
    if (unit === "percent" && (!finiteNumber(base) || base <= 0)) return "text-mu";
    return !finiteNumber(value) ? "text-mu" : value > 0 ? "text-long" : value < 0 ? "text-short" : "text-tx";
  };
  const tradeValue = (trade: Trade) => {
    if (unit === "R" && finiteNumber(trade.rMultiple)) return formatTradeValue(trade);
    return accounts.some(account => account.id === trade.accountId) ? formatTradeValue(trade) : "—";
  };


  const rBar = (x: Trade) =>
    x.status === "closed" && typeof x.rMultiple === "number" ? (
      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-s2" aria-hidden="true">
        <span
          className={cn("block h-full rounded-full", x.rMultiple >= 0 ? "bg-long" : "bg-short")}
          style={{ width: `${Math.max(4, (Math.abs(x.rMultiple) / maxAbsR) * 100)}%` }}
        />
      </span>
    ) : null;

  const directionPill = (x: Trade) => (
    <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", x.direction === "long" ? "bg-long/15 text-long" : "bg-short/15 text-short")}>
      {x.direction === "long" ? dict.journal.addTradeModal.directionLong.split(" ")[0] : dict.journal.addTradeModal.directionShort.split(" ")[0]}
    </span>
  );

  const sortHeader = (key: ProfessionalSortKey, label: string, align: "left" | "right" = "left", fullLabel = label) => (
    <th scope="col" aria-label={fullLabel} title={fullLabel} aria-sort={sortKey === key ? (sortDir === "asc" ? "ascending" : "descending") : "none"} className={cn("px-3 py-2", align === "right" && "text-right")}>
      <button
        type="button"
        aria-label={fullLabel}
        onClick={() => toggleSort(key)}
        className={cn("inline-flex min-h-[32px] items-center gap-1 rounded font-semibold hover:text-tx focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi", sortKey === key ? "text-tx" : "text-mu")}
      >
        {label}
        {sortKey === key && (sortDir === "asc" ? <ArrowUp size={14} aria-hidden="true" /> : <ArrowDown size={14} aria-hidden="true" />)}
      </button>
    </th>
  );

  const visibleColumns = columnOrder.filter(column => shown(column));
  const rulesText = (trade: Trade) => Object.entries(trade.ruleChecks ?? {}).map(([id, state]) => {
    const strategy = strategyOf(trade.strategyId);
    const name = strategy && strategy.version === trade.strategyVersion ? strategy.rules.find(rule => rule.id === id)?.text ?? id : id;
    return `${name}: ${state === "passed" ? dict.journal.addTradeModal.rulePassed : state === "failed" ? dict.journal.addTradeModal.ruleFailed : state === "na" ? dict.journal.addTradeModal.ruleNA : state}`;
  }).join(" · ");
  const extraValue = (trade: Trade, column: ExtraColumn): React.ReactNode => {
    const currency = accounts.find(account => account.id === trade.accountId)?.currency;
    const money = (value: unknown) => finiteNumber(value) && currency ? formatSignedMoney(value, currency, lang) : "—";
    const percent = (value: unknown) => finiteNumber(value) && value >= 0 ? `${value.toLocaleString(locale, { maximumFractionDigits: 2 })}%` : "—";
    if (column === "pnl") return trade.status === "closed" ? money(trade.pnlMoney) : "—";
    if (column === "fees") return money(trade.fees);
    if (column === "returnPercent") return "—";
    if (column === "riskPercent") return percent(trade.riskPercent);
    if (column === "riskAmount") return finiteNumber(trade.riskAmount) && trade.riskAmount >= 0 ? money(trade.riskAmount) : "—";
    if (column === "realizedR") return trade.status === "closed" && finiteNumber(trade.rMultiple) ? formatSignedR(trade.rMultiple) : "—";
    if (column === "plannedRR") { const value = plannedRR(trade); return value === null ? "—" : `1:${value.toFixed(2)}`; }
    if (column === "outcome") return trade.status === "open" ? t.views.openTrade : trade.outcome?.toUpperCase() ?? (trade.result === "win" ? polish.win : trade.result === "loss" ? polish.loss : polish.breakeven);
    if (column === "session") return trade.session ? dict.journal.sessions[trade.session] ?? trade.session : "—";
    if (column === "mistakes") return <TradeMistakes mistakes={trade.mistakes} dict={dict} lang={lang} />;
    if (column === "rules") return ruleSummary(trade, strategyOf(trade.strategyId));
    return "—";
  };
  const extraHint = (trade: Trade, column: ExtraColumn) => column === "returnPercent" ? p.noCapital : column === "realizedR" ? p.storedR : column === "plannedRR" ? p.plannedHint : column === "fees" ? p.netHint : column === "rules" ? `${rulesText(trade)}${strategyOf(trade.strategyId)?.version !== trade.strategyVersion ? ` · ${p.unknownVersion}` : ""}` : undefined;

  const renderRows = (rows: TradeDay[], showHeaders: boolean, embedded = false) => <>
          {/* Desktop table */}
          <div className={cn("hidden max-w-full overflow-x-auto bg-s1 md:block", !embedded && "rounded-lg border border-line")} role="region" aria-label={p.table} tabIndex={0}>
            <table className="w-full whitespace-nowrap text-left text-sm">
              <thead className="border-b border-line text-xs text-mu">
                <tr>
                  {visibleColumns.map(column => {
                    const key = column === "instrument" ? "instrument" : column === "date" ? "date" : column === "result" ? "result" : ["pnl", "fees", "riskPercent", "riskAmount", "realizedR", "plannedRR"].includes(column) ? column : null;
                    return <React.Fragment key={column}>{key ? sortHeader(key as ProfessionalSortKey, column === "date" ? p.time : column === "result" ? tt.colResult : column === "instrument" ? tt.colInstrument : shortLabel(column as ExtraColumn), ["result", "pnl", "fees", "riskPercent", "riskAmount", "realizedR", "plannedRR"].includes(column) ? "right" : "left", column === "date" ? p.time : p.labels[column]) : <th scope="col" className="px-3 py-2 font-semibold" aria-label={p.labels[column]}>{p.labels[column]}</th>}</React.Fragment>;
                  })}
                </tr>
              </thead>
              {rows.map((g) => (
                <tbody key={g.dateKey || "all"} className="border-b border-line last:border-b-0">
                  {showHeaders && g.dateKey && (
                    <tr className="bg-s2/50">
                      <th scope="rowgroup" colSpan={columnCount} className="px-3 py-1.5 text-xs font-semibold text-mu">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-tx first-letter:uppercase">{dayLabel(g.dateKey)}</span>
                          <span className="tabular-nums">
                            {dict.journal.overview.dayTotal}:{" "}
                            <span className={cn("font-semibold", daySign(g) > 0 ? "text-long" : daySign(g) < 0 ? "text-short" : "text-tx")}>{dayTotal(g)}</span>
                            <span className="ml-2">· {g.trades.length}</span>
                          </span>
                        </div>
                      </th>
                    </tr>
                  )}
                  {g.trades.map((x) => {
                    const strat = strategyOf(x.strategyId);
                    return (
                      <tr
                        key={x.id}
                        data-trade-id={x.id}
                        tabIndex={0}
                        onClick={() => onOpenTrade(x)}
                        onKeyDown={(e) => {
                          if (e.target !== e.currentTarget) return;
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onOpenTrade(x);
                          }
                        }}
                        className="cursor-pointer transition-colors hover:bg-s2/60 focus-visible:bg-s2/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-vi"
                      >
                        {visibleColumns.map(column => {
                          if (column === "actions") return <td key={column} data-column={column} className="px-3 py-1"><button type="button" onClick={event => { event.stopPropagation(); onOpenTrade(x); }} className="grid h-6 w-6 place-items-center rounded text-mu hover:bg-vi/15 hover:text-vi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi" aria-label={`${tt.viewTradeTitle}: ${x.instrument}`}><Eye size={15} aria-hidden="true" /></button></td>;
                          if (column === "date") return <td key={column} data-column={column} className={cn("px-3 tabular-nums text-mu", "py-1.5")}>{timeLabel(x.openedAt || x.createdAt)}</td>;
                          if (column === "instrument") return <td key={column} data-column={column} className={cn("px-3 font-semibold text-tx", "py-1.5")}>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="max-w-[140px] truncate" title={x.instrument}>{x.instrument}</span>
                            {!readOnly && onQuickSave && inline("instrument", x, <ChevronDown size={13} aria-hidden="true" />)}
                            {x.attachmentIds && x.attachmentIds.length > 0 && (
                              <span className="inline-flex items-center gap-0.5 rounded bg-vi/15 px-1.5 py-0.5 text-[11px] font-medium text-vi" data-testid="trade-shots-count">
                                <Camera size={11} aria-hidden="true" />
                                {x.attachmentIds.length}
                              </span>
                            )}
                            <span title={tt.unverifiedTooltip} className="text-mu/70">
                              <ShieldAlert size={13} aria-label={tt.unverifiedBadge} />
                            </span>
                          </span>
                        </td>;
                          if (column === "direction") return <td key={column} data-column={column} className={cn("px-3", "py-1.5")}>{directionPill(x)}</td>;
                          if (column === "result") return <td key={column} data-column={column} className={cn("px-3 text-right", "py-1.5")}>
                          <span className="inline-flex items-center justify-end gap-2">
                            {rBar(x)}
                            <span className={cn("font-semibold tabular-nums", resultTone(x))}>{x.status === "open" ? t.views.openTrade : tradeValue(x)}</span>
                          </span>
                        </td>;
                          if (column === "strategy") return <td key={column} data-column={column} className={cn("max-w-[160px] truncate px-3 text-mu", "py-1.5")} title={strat?.name ?? undefined}>
                          {strat ? (
                            <span className="inline-flex max-w-full items-center gap-1.5">
                              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: strat.color }} aria-hidden="true" />
                              {inline("strategy", x, strat.name || dict.journal.strategiesTab.defaultName)}
                            </span>
                          ) : (
                            "—"
                          )}
                        </td>;
                          if (column === "process") return <td key={column} data-column={column} className={cn("px-3 text-right tabular-nums", "py-1.5", hasViolation(x) ? "text-short" : "text-mu")}>
                          {x.processScore ?? "—"}
                        </td>;
                          if (column === "account") return <td key={column} data-column={column} className={cn("max-w-[140px] truncate px-3 text-mu", "py-1.5")}>{accountName(x.accountId)}</td>;
                          const extra = column as ExtraColumn;
                          const value = extra === "pnl" ? x.pnlMoney : extra === "realizedR" ? x.rMultiple : undefined;
                          const tone = x.status === "closed" && finiteNumber(value) ? value > 0 ? "text-long" : value < 0 ? "text-short" : "text-tx" : "text-mu";
                          return <td key={column} data-column={column} className={cn("max-w-[180px] truncate px-3 py-1.5", tone, ["pnl", "fees", "returnPercent", "riskPercent", "riskAmount", "realizedR", "plannedRR"].includes(column) && "text-right tabular-nums")} title={extraHint(x, extra)}>{extra === "session" || extra === "rules" ? inline(extra, x, extraValue(x, extra)) : extraValue(x, extra)}</td>;
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              ))}
            </table>
          </div>

          {/* Phone cards */}
          <div className={cn("md:hidden", embedded ? "px-3" : "space-y-3")}>
            {rows.map((g) => (
              <section key={g.dateKey || "all"} className={embedded ? "divide-y divide-line" : "space-y-2"}>
                {showHeaders && g.dateKey && (
                  <div className="flex items-center justify-between px-1 text-xs font-semibold text-mu">
                    <span className="text-tx first-letter:uppercase">{dayLabel(g.dateKey)}</span>
                    <span className={cn("tabular-nums", daySign(g) > 0 ? "text-long" : daySign(g) < 0 ? "text-short" : "text-mu")}>{dayTotal(g)}</span>
                  </div>
                )}
                {g.trades.map((x) => (
                  <div key={x.id} className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onOpenTrade(x)}
                    className={cn(
                      "flex min-h-[64px] w-full items-center gap-3 bg-s1 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-vi",
                      embedded ? "hover:bg-s2/60" : "rounded-lg border border-line px-3 hover:border-vi"
                    )}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="break-all font-semibold text-tx">{x.instrument}</span>
                        {directionPill(x)}
                        {x.attachmentIds && x.attachmentIds.length > 0 && <Camera size={13} className="text-vi" aria-hidden="true" />}
                      </span>
                      {(
                        <span className="mt-0.5 block truncate text-xs text-mu">
                          {timeLabel(x.openedAt || x.createdAt)} · {accountName(x.accountId)}
                          <span className="flex gap-2">
                            <span className="min-w-0 flex-1 truncate" title={strategyOf(x.strategyId)?.name ?? undefined}>{strategyOf(x.strategyId)?.name || (x.strategyId ? dict.journal.strategiesTab.defaultName : "—")}</span>
                            <span className="shrink-0">{t.kpiProcess}: {x.processScore ?? "—"}</span>
                          </span>
                        </span>
                      )}
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span className={cn("font-semibold tabular-nums", resultTone(x))}>{x.status === "open" ? t.views.openTrade : tradeValue(x)}</span>
                      {rBar(x)}
                    </span>
                  </button>
                  {!!x.mistakes?.length && <div className="px-3 pb-1"><TradeMistakes mistakes={x.mistakes} dict={dict} lang={lang} /></div>}
                  </div>
                ))}
              </section>
            ))}
          </div>

  </>;

  if (trades.length === 0) {
    return (
      <EmptyState
        title={tt.emptyTitle}
        description={tt.emptyDesc}
        action={
          !readOnly && (
            <Button onClick={onAddTrade}>
              <Plus size={16} aria-hidden="true" />
              {dict.home.quickActions.addTrade}
            </Button>
          )
        }
      />
    );
  }

  return (
    <div className={cn(presentation.table, "min-w-0 max-w-full space-y-3")} data-testid="trades-table">
      {/* Toolbar */}
      <div className={cn(presentation.toolbar, "min-w-0 space-y-2 bg-s1")}>
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <Input
            aria-label={tt.searchPlaceholder}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder={tt.searchPlaceholder}
            leading={<Search size={16} aria-hidden="true" />}
            containerClassName="xl:max-w-xs xl:flex-1"
          />
          <div className="flex min-w-0 flex-1 items-center gap-2 md:justify-end" data-testid="trade-view-toolbar">
            <div className="flex min-w-0 flex-1 items-center gap-1 md:flex-none md:gap-2">
            <Select<ProfessionalSortKey>
              aria-label={t.sort.label}
              value={sortKey}
              onChange={(k) => {
                setSortKey(k);
                setSortDir(k === "instrument" ? "asc" : "desc");
                setPage(1);
              }}
              className="min-w-0 flex-1 [&_button[aria-haspopup=listbox]]:gap-1 [&_button[aria-haspopup=listbox]]:px-2 [&_button[aria-haspopup=listbox]]:text-xs md:w-40 md:flex-none md:[&_button[aria-haspopup=listbox]]:px-3 md:[&_button[aria-haspopup=listbox]]:text-sm"
              options={[
                { value: "date", label: t.sort.date },
                { value: "result", label: t.sort.result },
                { value: "instrument", label: t.sort.instrument },
                ...(["pnl", "fees", "riskPercent", "riskAmount", "realizedR", "plannedRR"] as const).map(value => ({ value, label: p.labels[value] })),
              ]}
            />
            <Button
              variant="secondary"
              className="w-10 shrink-0 !px-0"
              aria-label={`${t.sort.label}: ${sortDir === "asc" ? "↑" : "↓"}`}
              onClick={() => { setSortDir((d) => (d === "asc" ? "desc" : "asc")); setPage(1); }}
            >
              {sortDir === "asc" ? <ArrowUp size={16} aria-hidden="true" /> : <ArrowDown size={16} aria-hidden="true" />}
            </Button>
            </div>
            <Segmented<TradeView>
              name={t.views.label}
              value={view}
              onChange={changeView}
              className="w-[212px] shrink-0 [&_[role=radio]]:gap-2 [&_[role=radio]]:whitespace-nowrap [&_[role=radio]]:px-3 [&_svg]:shrink-0"
              options={[
                { value: "list", label: t.views.list, icon: <List size={16} aria-hidden="true" />, tone: "accent" },
                { value: "days", label: t.views.days, icon: <Rows3 size={16} aria-hidden="true" />, tone: "accent" },
              ]}
            />
          </div>
        </div>
        <div className="flex min-w-0 items-start gap-2">
        <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto pb-1 [scrollbar-width:none] md:flex-wrap [&::-webkit-scrollbar]:hidden" role="group" aria-label={dict.journal.overview.filters.result}>
          <FilterChip
            name={t.filters.account}
            value={filters.account}
            onChange={(v) => setFilter("account", v)}
            clearLabel={t.filters.clearFilter}
            data-testid="filter-account"
            options={accounts.map((a) => ({ value: a.id, label: a.name || dict.journal.accountsTab.mainAccountDefaultName }))}
          />
          <FilterChip
            name={t.filters.instrument}
            value={filters.instrument}
            onChange={(v) => setFilter("instrument", v)}
            clearLabel={t.filters.clearFilter}
            options={instruments.map((i) => ({ value: i, label: i }))}
          />
          <FilterChip
            name={t.filters.strategy}
            value={filters.strategy}
            onChange={(v) => setFilter("strategy", v)}
            clearLabel={t.filters.clearFilter}
            options={[
              { value: "none", label: t.filters.noStrategy },
              ...strategies.map((s) => ({ value: s.id, label: s.name || dict.journal.strategiesTab.defaultName })),
            ]}
          />
          <FilterChip
            name={t.filters.result}
            value={filters.result}
            onChange={(v) => setFilter("result", v)}
            clearLabel={t.filters.clearFilter}
            data-testid="filter-result"
            options={[
              { value: "win", label: tt.resultWin },
              { value: "loss", label: tt.resultLoss },
              { value: "breakeven", label: tt.resultBreakeven },
            ]}
          />
          <FilterChip
            name={t.filters.mistakes}
            value={filters.mistakes}
            onChange={(v) => setFilter("mistakes", v)}
            clearLabel={t.filters.clearFilter}
            options={[
              { value: "with", label: t.filters.withMistakes },
              { value: "without", label: t.filters.withoutMistakes },
            ]}
          />
          <FilterChip
            name={t.filters.period}
            value={filters.period}
            onChange={(v) => setFilter("period", v)}
            clearLabel={t.filters.clearFilter}
            options={[
              { value: "7", label: tt.period7d },
              { value: "30", label: tt.period30d },
              { value: "90", label: tt.period90d },
            ]}
          />
          <FilterChip
            name={t.filters.direction}
            value={filters.direction}
            onChange={(v) => setFilter("direction", v)}
            clearLabel={t.filters.clearFilter}
            options={[
              { value: "long", label: dict.journal.addTradeModal.directionLong },
              { value: "short", label: dict.journal.addTradeModal.directionShort },
            ]}
          />
          <FilterChip
            name={t.filters.screenshots}
            value={filters.screenshots}
            onChange={(v) => setFilter("screenshots", v)}
            clearLabel={t.filters.clearFilter}
            options={[
              { value: "with", label: dict.journal.attachments.filterWithScreenshots },
              { value: "without", label: dict.journal.attachments.filterWithoutScreenshots },
            ]}
          />
          {activeCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setFilters(NO_FILTERS);
                setQuery("");
                setPage(1);
              }}
              className="min-h-[40px] shrink-0 rounded-full px-3 text-sm font-semibold text-vi hover:bg-vi/10"
            >
              {t.filters.clearAll}
            </button>
          )}
        </div>
        <Button variant="ghost" className="w-10 shrink-0 !px-0" aria-label={t.views.help} onClick={() => setHelpOpen(true)}><Info size={16} aria-hidden="true" /></Button>
        <Button variant="secondary" className="hidden shrink-0 md:inline-flex" onClick={() => setColumnsOpen(true)}><Columns3 size={16} aria-hidden="true" />{p.columns}</Button>
        </div>
      </div>

      <Modal isOpen={columnsOpen} onClose={() => setColumnsOpen(false)} title={p.columns} closeLabel={dict.journal.analytics.helpClose} size="sm">
        <p className="mb-3 text-xs text-mu">{p.columnsHint}</p>
        <div className="grid grid-cols-2 gap-2">
          {CORE_COLUMNS.map(column => <Checkbox key={column} label={p.labels[column]} checked disabled onChange={() => {}} />)}
          {EXTRA_COLUMNS.map(column => <Checkbox key={column} label={p.labels[column]} checked={shown(column)} onChange={checked => saveColumns(checked ? EXTRA_COLUMNS.filter(key => key === column || columns.includes(key)) : columns.filter(key => key !== column))} />)}
        </div>
        <div className="mt-3 space-y-1">{visibleColumns.filter(column => column !== "actions").map(column => <div key={column} className="flex items-center justify-between gap-2 text-xs"><span>{p.labels[column]}</span><span className="flex gap-1">{([-1, 1] as const).map(delta => <Button key={delta} variant="ghost" size="sm" aria-label={(delta < 0 ? p.moveLeft : p.moveRight) + ": " + p.labels[column]} disabled={visibleColumns.indexOf(column) + delta < 1 || visibleColumns.indexOf(column) + delta >= visibleColumns.length} onClick={() => { saveColumns(columns, moveVisibleColumn(columnOrder, visibleColumns, column, delta)); }}>{delta < 0 ? <ArrowUp size={14} /> : <ArrowDown size={14} />}</Button>)}</span></div>)}</div>
        <div className="mt-4"><Button variant="secondary" onClick={() => saveColumns([...DEFAULT_COLUMNS], [...DEFAULT_COLUMN_ORDER, ...EXTRA_COLUMNS.filter(key => !DEFAULT_COLUMNS.includes(key))])}>{p.resetColumns}</Button></div>
        {columnError && <p className="mt-2 text-xs text-amber-200" role="alert">{p.storageError}</p>}
      </Modal>

      <Modal isOpen={helpOpen} onClose={() => setHelpOpen(false)} title={t.views.help} closeLabel={dict.journal.analytics.helpClose} size="sm">
        <div className="space-y-3 text-sm text-mu"><p>{t.views.filterScope}</p><p>{t.views.sortHint}</p><p>{t.views.percentBase}</p></div>
      </Modal>
      {filtered.length === 0 ? (
        <EmptyState
          title={t.emptyFiltered}
          description={t.emptyFilteredHint}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                setFilters(NO_FILTERS);
                setQuery("");
              }}
            >
              {t.filters.clearAll}
            </Button>
          }
        />
      ) : (
        <>
          {view === "list" ? renderRows(groups, true) : (
            <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-s1" data-testid="trades-days">
              {groups.map(g => {
                const summary = tradeDaySummary(g.trades, accounts);
                return <details key={g.dateKey} open={expanded.has(g.dateKey)} data-testid="trade-day" className="group"
                  onToggle={e => { const open = e.currentTarget.open; setExpanded(old => { if (old.has(g.dateKey) === open) return old; const next = new Set(old); if (open) next.add(g.dateKey); else next.delete(g.dateKey); return next; }); }}>
                  <summary className="min-h-[44px] cursor-pointer list-none bg-s2/50 px-3 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-vi [&::-webkit-details-marker]:hidden">
                    <span className="flex items-center gap-2">
                      <ChevronRight size={14} className="shrink-0 text-mu group-open:rotate-90" aria-hidden="true" />
                      <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-1">
                      <span className="font-semibold first-letter:uppercase">{dayLabel(g.dateKey)}</span>
                      <span className={cn("text-right font-semibold tabular-nums", daySign(g) > 0 ? "text-long" : daySign(g) < 0 ? "text-short" : "text-tx")}>{dayTotal(g)}</span>
                      <span className="col-span-2 text-mu">{t.tradesCount.replace("{count}", String(g.trades.length))} · {t.views.wins}: {summary.wins} · {t.views.losses}: {summary.losses} · {t.views.breakeven}: {summary.breakeven}{summary.open > 0 && ` · ${t.views.open}: ${summary.open}`}</span>
                      </span>
                    </span>
                  </summary>
                  {expanded.has(g.dateKey) && renderRows([g], false, true)}
                </details>;
              })}
            </div>
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-1 text-sm text-mu">
              <Button variant="ghost" disabled={currentPage === 1} onClick={() => setPage(() => Math.max(1, currentPage - 1))}>
                {dict.journal.prevBtn}
              </Button>
              <span>{dict.journal.pageOf.replace("{page}", String(currentPage)).replace("{total}", String(totalPages))}</span>
              <Button variant="ghost" disabled={currentPage === totalPages} onClick={() => setPage(() => Math.min(totalPages, currentPage + 1))}>
                {dict.journal.nextBtn}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

