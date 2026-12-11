"use client";
import { flushSync } from "react-dom";
import React, { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import {
  BarChart3,
  CalendarDays,
  ChartNoAxesCombined,
  Shield,
  Layers,
  GitCompare,
  FlaskConical,
  ListChecks,
  RotateCcw,
} from "lucide-react";
import type { Account, Trade } from "@/lib/journal/types";
import type { Dictionary } from "@/lib/i18n/types";
import { useJournal } from "@/lib/journal/context";
import { useGame } from "@/lib/game-context";
import { AppStorage } from "@/lib/storage";
import { timeZoneLabel } from "@/lib/timezones";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import { reportInstrument as normalizeInstrument } from "@/lib/journal/reports";
import {
  defaultReportFilters,
  finite,
  reportBacktests,
  reportDuration,
  reportGroupKey,
  reportGroups,
  reportRange,
  reportRankings,
  reportSummary,
  reportTimezone,
  reportTrades,
  reportsCSV,
  type ReportFilters,
  type ReportGroup,
  type ReportPeriod,
  type ReportRow,
} from "@/lib/journal/reports";
import { formatFinance } from "@/lib/journal/dashboard-finance";
import type { DashboardUnit } from "@/lib/journal/dashboard";
import { Button } from "@/components/ui";
import { ProcessMatrix } from "./ProcessMatrix";
import { ReportsPlanActual } from "./ReportsPlanActual";
import {
  ReportBars,
  ReportCurve,
  ReportTable,
  reportCell,
  reportCellText,
  tone,
} from "./ReportsElements";
import styles from "./Reports.module.css";
import {
  ReportSelect,
  ReportPopup,
  ReportDisclosure,
  ReportExportAction,
  ReportEmpty,
  reportActionClass,
} from "./ReportsUI";
import { ReportsHeatmap } from "./ReportsHeatmap";
import { ReportsDrilldown } from "./ReportsDrilldown";

interface Props {
  trades: Trade[];
  accounts: Account[];
  unit: DashboardUnit;
  dict: Dictionary;
  lang: string;
  onOpenTrade: (trade: Trade) => void;
  isDemoMode?: boolean;
}
const sections = [
  "overview",
  "time",
  "symbols",
  "risk",
  "strategies",
  "comparison",
  "backtests",
  "process",
] as const;
type Section = (typeof sections)[number];
const icons = [
  BarChart3,
  CalendarDays,
  ChartNoAxesCombined,
  Shield,
  Layers,
  GitCompare,
  FlaskConical,
  ListChecks,
];
const subscribe = (notify: () => void) => spaceTabChannel.subscribe(notify);
export function ReportsTab(props: Props) {
  const space = useSyncExternalStore(
    subscribe,
    () => AppStorage.getActiveSpaceId(),
    () => "guest"
  );
  return <ReportsWorkspace key={space} {...props} />;
}

function ReportsWorkspace({
  trades,
  accounts,
  unit: initialUnit,
  dict,
  lang,
  onOpenTrade,
  isDemoMode = false,
}: Props) {
  const { strategies, notes, ready, cloudSettled, cloudStatus, cloudActive, online } = useJournal(),
    { gameState } = useGame(),
    t = dict.journal.reports2;
  const zone = reportTimezone(gameState.profile?.timezone || "UTC");
  const [filters, setFilters] = useState(defaultReportFilters),
    [unit, setUnit] = useState(initialUnit),
    [section, setSection] = useState<Section>("overview");
  const [timeGroup, setTimeGroup] = useState<ReportGroup>("weekday"),
    [comparisonGroup, setComparisonGroup] = useState<ReportGroup>("strategy"),
    [selected, setSelected] = useState<string[]>([]),
    [top, setTop] = useState(10);
  const [drill, setDrill] = useState<{ title: string; ids: string[] } | null>(null),
    [now, setNow] = useState(() => new Date());
  useEffect(() => setUnit(initialUnit), [initialUnit]);
  useEffect(() => {
    const refresh = () => setNow(new Date()),
      timer = setInterval(refresh, 60000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const names = useMemo(
    () =>
      Object.fromEntries([
        ...accounts.map((a) => [a.id, a.name || t.unnamed]),
        ...strategies.map((s) => [s.id, s.name || t.unnamed]),
      ]),
    [accounts, strategies, t.unnamed]
  );
  const rows = useMemo(
    () => reportTrades(ready ? trades : [], filters, now, zone, names),
    [trades, filters, now, zone, names, ready]
  );
  const summary = useMemo(
    () => reportSummary(rows, accounts, unit, zone),
    [rows, accounts, unit, zone]
  );
  const group: ReportGroup =
    section === "time"
      ? timeGroup
      : section === "symbols"
        ? "instrument"
        : section === "risk"
          ? "risk"
          : section === "strategies"
            ? "strategy"
            : section === "comparison"
              ? comparisonGroup
              : "day";
  const groups = useMemo(
    () => reportGroups(rows, accounts, group, unit, zone),
    [rows, accounts, group, unit, zone]
  );
  const range = reportRange(filters, now, zone),
    format = (n: number | null) => formatFinance(n, unit, summary.finance.basis.currency, lang),
    number = (n: number | null) =>
      n === null ? "—" : new Intl.NumberFormat(lang, { maximumFractionDigits: 2 }).format(n),
    percent = (n: number | null) =>
      n === null
        ? "—"
        : new Intl.NumberFormat(lang, { style: "percent", maximumFractionDigits: 1 }).format(n);
  const word = (key: string) => t[key as keyof typeof t] || key;
  const weekday = (key: string) =>
    new Intl.DateTimeFormat(lang, { weekday: "long", timeZone: "UTC" }).format(
      new Date(Date.UTC(2026, 10, 2 + Number(key), 12))
    );
  const label = (row: ReportRow) => {
    if (row.key === "unknown") return group === "strategy" ? t.noStrategy : t.unknown;
    if (group === "weekday") return weekday(row.key);
    if (group === "account") return names[row.key] || row.key;
    if (group === "strategy") {
      const at = row.key.lastIndexOf("@"),
        id = row.key.slice(0, at),
        version = row.key.slice(at + 1),
        s = strategies.find((s) => s.id === id);
      return `${s?.name || t.deleted} · ${t.version} ${version === "unknown" ? t.unknown : version}${s?.archivedAt ? " · " + t.archived : ""}`;
    }
    if (group === "hour") return row.key + ":00";
    return word(row.key);
  };
  const open = (title: string, items: Trade[]) => {
    setDrill({ title, ids: items.map((t) => t.id) });
  };
  const openTrade = (trade: Trade) => {
    flushSync(() => setDrill(null));
    onOpenTrade(trade);
  };
  const openGroup = (r: ReportRow) => open(label(r), r.trades);
  const update = <K extends keyof ReportFilters>(key: K, value: ReportFilters[K]) => {
    setFilters((f) => ({ ...f, [key]: value }));
    setDrill(null);
    setSelected([]);
  };
  const download = (filename: string, csv: string) => {
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" })),
      a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };
  const exportTrades = () =>
    download(
      "ayra-reports-trades.csv",
      reportsCSV(
        [
          t.date,
          t.opened,
          t.instrument,
          t.account,
          t.strategy,
          t.direction,
          t.source,
          t.verification,
          t.net,
          t.money,
          t.totalR,
          t.riskPercent,
          t.riskMoney,
          t.version,
        ],
        rows.map((r) => [
          r.closedAt,
          r.openedAt,
          r.instrument,
          names[r.accountId] || r.accountId,
          r.strategyId ? names[r.strategyId] || r.strategyId : null,
          word(r.direction),
          word(r.source),
          word(r.verification),
          finite(r.pnlMoney) ? r.pnlMoney : null,
          accounts.find((a) => a.id === r.accountId)?.currency,
          finite(r.rMultiple) ? r.rMultiple : null,
          finite(r.riskPercent) ? r.riskPercent : null,
          finite(r.riskAmount) ? r.riskAmount : null,
          r.strategyVersion,
        ])
      )
    );
  const shownGroups =
    section === "comparison" ? groups.filter((r) => selected.includes(r.key)) : groups;
  const exportGroups = () =>
    download(
      "ayra-reports-summary.csv",
      reportsCSV(
        [
          t.group,
          t.trades,
          t.net,
          t.money,
          t.unit,
          t.winRate,
          t.averageR,
          t.totalR,
          t.factor,
          t.coverage,
        ],
        shownGroups.map((r) => [
          label(r),
          r.trades.length,
          r.summary.finance.result,
          r.summary.finance.basis.currency,
          unit,
          r.summary.outcomes.winRate,
          r.summary.averageR,
          r.summary.r.result,
          r.summary.finance.factor.value,
          `${r.summary.finance.known}/${r.trades.length}`,
        ])
      )
    );
  const activeFilters = Object.entries(filters).filter(
    ([key, value]) =>
      key !== "period" &&
      key !== "from" &&
      key !== "to" &&
      (Array.isArray(value) ? value.length : Boolean(value))
  );
  const field = (
    key: Exclude<keyof ReportFilters, "accounts" | "period">,
    choices: { value: string; label: string }[],
    title: string
  ) => (
    <label className={styles.field}>
      {title}
      <ReportSelect
        aria-label={title}
        value={String(filters[key])}
        onChange={(e) => update(key, e.target.value)}
      >
        <option value="">{t.all}</option>
        {choices.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </ReportSelect>
    </label>
  );
  const metrics = [
    { id: "net", value: format(summary.finance.result), help: t.resultHelp },
    { id: "trades", value: String(rows.length), help: t.exclusions },
    { id: "winRate", value: percent(summary.outcomes.winRate), help: t.winHelp },
    {
      id: "factor",
      value:
        summary.finance.factor.state === "no-losses"
          ? t.noLoss
          : number(summary.finance.factor.value),
      help: t.factorHelp,
    },
    { id: "avgWin", value: format(summary.finance.avgWin), help: t.resultHelp },
    { id: "avgLoss", value: format(summary.finance.avgLoss), help: t.resultHelp },
    { id: "averageR", value: formatFinance(summary.averageR, "R", null, lang), help: t.rHelp },
    {
      id: "drawdown",
      value: format(summary.drawdown === null ? null : -summary.drawdown),
      help: t.ddHelp,
    },
  ];
  const dayValues = new Map(summary.days.map((day) => [day.key, day.value]));
  const dayValue = (trade: Trade) => dayValues.get(reportGroupKey(trade, "day", zone));
  const statRows: [keyof typeof t, string, Trade[]?][] = [
    ["wins", String(summary.outcomes.wins), rows.filter((r) => r.result === "win")],
    ["losses", String(summary.outcomes.losses), rows.filter((r) => r.result === "loss")],
    ["be", String(summary.outcomes.breakeven), rows.filter((r) => r.result === "breakeven")],
    [
      "unknown",
      String(summary.outcomes.unknown),
      rows.filter((r) => !["win", "loss", "breakeven"].includes(r.result)),
    ],
    ["totalR", formatFinance(summary.r.result, "R", null, lang)],
    ["average", format(summary.average)],
    ["payoff", number(summary.finance.payoffRatio)],
    ["expectancy", format(summary.expectancy)],
    [
      "best",
      format(summary.best),
      rows.filter((_, i) => summary.finance.values[i] === summary.best),
    ],
    [
      "worst",
      format(summary.worst),
      rows.filter((_, i) => summary.finance.values[i] === summary.worst),
    ],
    ["winStreak", String(summary.winStreak)],
    ["lossStreak", String(summary.lossStreak)],
    ["days", String(summary.dayCount)],
    [
      "winningDays",
      `${summary.winningDays} / ${summary.knownDays}`,
      rows.filter((r) => (dayValue(r) ?? 0) > 0),
    ],
    [
      "losingDays",
      `${summary.losingDays} / ${summary.knownDays}`,
      rows.filter((r) => (dayValue(r) ?? 0) < 0),
    ],
    [
      "flatDays",
      `${summary.flatDays} / ${summary.knownDays}`,
      rows.filter((r) => dayValue(r) === 0),
    ],
    ["averageDay", format(summary.averageDay)],
    ["bestDay", format(summary.bestDay)],
    ["worstDay", format(summary.worstDay)],
    ["holding", number(summary.holding), rows.filter((r) => reportDuration(r) !== null)],
    ["recovery", number(summary.recovery)],
  ];
  const table = (items = shownGroups) => (
    <ReportTable
      key={group + section}
      rows={items}
      label={label}
      onOpen={openGroup}
      t={t}
      lang={lang}
    />
  );
  const bars = (
    title: string,
    items: ReportRow[],
    metric: "net" | "trades" | "winRate" | "averageR",
    labels = label
  ) => (
    <ReportBars
      title={title}
      rows={items}
      label={labels}
      value={(r) => reportCell(r, metric)}
      format={
        metric === "winRate"
          ? percent
          : metric === "trades"
            ? number
            : metric === "averageR"
              ? (n) => formatFinance(n, "R", null, lang)
              : format
      }
      onOpen={openGroup}
      t={t}
    />
  );
  const chartGroups = [...groups].sort(
    (a, b) =>
      (b.summary.finance.result ?? -Infinity) - (a.summary.finance.result ?? -Infinity) ||
      b.trades.length - a.trades.length
  );
  const { best, worst, active, bestWR } = reportRankings(groups, unit);
  const tradeCount = (count: number) => {
    const plural = new Intl.PluralRules(lang).select(count);
    return `${count} ${plural === "one" ? t.tradeOne : plural === "few" ? t.tradeFew : t.tradeMany}`;
  };
  const rankedMetrics = (
    <div className={styles.metrics} data-testid="reports-rankings">
      {(
        [
          ["best", t.bestGroup, best],
          ["worst", t.worstGroup, worst],
          ["active", t.activeGroup, active],
          ["winRate", t.bestWin, bestWR],
        ] as const
      ).map(([id, title, row]) => (
        <button
          className={styles.metric}
          key={id}
          data-testid={`reports-ranking-${id}`}
          onClick={() => row && openGroup(row)}
          disabled={!row}
        >
          <span>{title}</span>
          <strong>{row ? label(row) : "—"}</strong>
          <small>{row ? tradeCount(row.trades.length) : t.unknown}</small>
          {row && id !== "active" && (
            <small>
              {id === "winRate"
                ? percent(row.summary.outcomes.winRate)
                : reportCellText(row, "net", lang, t)}{" "}
              · {t.coverage}:{" "}
              {id === "winRate"
                ? row.summary.outcomes.total - row.summary.outcomes.unknown
                : row.summary.finance.known}
              /{row.trades.length}
            </small>
          )}
        </button>
      ))}
    </div>
  );
  const backtests = reportBacktests(isDemoMode ? [] : notes, filters, now, zone);
  const exportBacktests = () =>
    download(
      "ayra-backtest-reports.csv",
      reportsCSV(
        [t.instrument, t.setup, t.from, t.to, t.setups, t.wins, t.losses, t.be, t.averageR],
        backtests.map((b) => [
          b.result.instrument,
          b.result.setup,
          b.result.periodFrom,
          b.result.periodTo,
          b.result.setups,
          b.result.wins,
          b.result.losses,
          b.result.breakeven,
          b.averageR,
        ])
      )
    );
  const resetFilters = () => {
    setFilters(defaultReportFilters());
    setSelected([]);
    setDrill(null);
  };
  const hasFilters = activeFilters.length > 0 || filters.period !== "all";
  const exportChoices =
    section === "backtests"
      ? [{ label: t.exportBacktests, disabled: !backtests.length, onClick: exportBacktests }]
      : [
          { label: t.exportTrades, disabled: !rows.length, onClick: exportTrades },
          ...(!["overview", "process"].includes(section)
            ? [
                {
                  label: t.exportTable,
                  disabled:
                    !rows.length ||
                    !shownGroups.length ||
                    (section === "comparison" && shownGroups.length < 2),
                  onClick: exportGroups,
                },
              ]
            : []),
        ];
  return (
    <div className={styles.root} data-testid="reports-advanced" aria-busy={!ready}>
      {(!ready ||
        !cloudSettled ||
        (cloudActive &&
          (cloudStatus.state !== "synced" ||
            cloudStatus.pending > 0 ||
            cloudStatus.blocked > 0 ||
            cloudStatus.conflicts > 0)) ||
        !online) && <p className={styles.warning}>{t.incomplete}</p>}
      <section className={styles.filterBar} data-testid="reports-filters" aria-label={t.filters}>
        <div className={styles.primaryFilters}>
          <label className={styles.field}>
            {t.period}
            <ReportSelect
              aria-label={t.period}
              value={filters.period}
              onChange={(e) => update("period", e.target.value as ReportPeriod)}
            >
              {(
                [
                  "today",
                  "yesterday",
                  "7d",
                  "30d",
                  "90d",
                  "week",
                  "month",
                  "year",
                  "all",
                  "custom",
                ] as const
              ).map((key) => (
                <option key={key} value={key}>
                  {key === "all" ? t.allTime : t[key]}
                </option>
              ))}
            </ReportSelect>
          </label>
          <div className={styles.field}>
            <span>{t.account}</span>
            <ReportDisclosure
              className={styles.accountPicker}
              popupSide="above"
              data-testid="reports-account-picker"
              triggerLabel={`${t.account}: ${filters.accounts.length ? filters.accounts.map((id) => names[id] || id).join(", ") : t.all}`}
              label={
                <span>
                  {filters.accounts.length
                    ? filters.accounts.map((id) => names[id] || id).join(", ")
                    : t.all}
                </span>
              }
            >
              <ReportPopup className={styles.accountMenu}>
                <button
                  type="button"
                  className={reportActionClass}
                  aria-pressed={filters.accounts.length === 0}
                  aria-label={t.allAccounts}
                  onClick={() => update("accounts", [])}
                >
                  {t.all}
                  {filters.accounts.length === 0 ? " ✓" : ""}
                </button>
                <fieldset className={styles.accounts}>
                  <legend className="sr-only">{t.account}</legend>
                  {!accounts.some((a) => !a.deletedAt) && (
                    <p className={styles.muted} role="status">
                      {t.noAccounts}
                    </p>
                  )}
                  {accounts
                    .filter((a) => !a.deletedAt)
                    .map((a) => (
                      <label key={a.id}>
                        <input
                          type="checkbox"
                          checked={filters.accounts.includes(a.id)}
                          onChange={(e) =>
                            update(
                              "accounts",
                              e.target.checked
                                ? [...filters.accounts, a.id]
                                : filters.accounts.filter((id) => id !== a.id)
                            )
                          }
                        />
                        {a.name || t.unnamed} · {a.currency}
                      </label>
                    ))}
                </fieldset>
              </ReportPopup>
            </ReportDisclosure>
          </div>
          <button
            type="button"
            className={`${reportActionClass} ${styles.primaryReset}`}
            aria-label={t.reset}
            title={t.reset}
            onClick={() => {
              setFilters(defaultReportFilters());
              setSelected([]);
              setDrill(null);
            }}
          >
            <RotateCcw size={14} aria-hidden="true" />
          </button>
        </div>
        {filters.period === "custom" && (
          <div className={styles.customRange}>
            {(["from", "to"] as const).map((key) => (
              <label className={styles.field} key={key}>
                {t[key]}
                <input
                  type="date"
                  aria-label={t[key]}
                  value={filters[key]}
                  onChange={(e) => update(key, e.target.value)}
                />
              </label>
            ))}
          </div>
        )}

        <div className={styles.filterFooter}>
          <ReportDisclosure
            className={styles.moreFilters}
            data-testid="reports-more-filters"
            triggerLabel={t.moreFilters}
            label={
              <span>
                {t.filtersShort}
                {activeFilters.some(([key]) => key !== "accounts") ? " •" : ""}
              </span>
            }
          >
            <ReportPopup className={`${styles.filters} ${styles.secondaryFilters}`}>
              {field(
                "instrument",
                [
                  ...new Set(
                    trades.filter((r) => !r.deletedAt).map((r) => normalizeInstrument(r.instrument))
                  ),
                ]
                  .sort()
                  .map((id) => ({ value: id, label: id })),
                t.instrument
              )}
              {field(
                "strategy",
                [...new Set(trades.map((r) => r.strategyId || "unknown"))].map((id) => ({
                  value: id,
                  label: id === "unknown" ? t.noStrategy : names[id] || `${t.deleted} · ${id}`,
                })),
                t.strategy
              )}
              {field(
                "session",
                ["asia", "london", "newyork", "overlap", "other", "unknown"].map((id) => ({
                  value: id,
                  label: word(id),
                })),
                t.session
              )}
              {field(
                "direction",
                ["long", "short"].map((id) => ({ value: id, label: word(id) })),
                t.direction
              )}

              <label className={`${styles.field} ${styles.filterSearch}`}>
                {t.search}
                <input
                  aria-label={t.search}
                  value={filters.search}
                  onChange={(e) => update("search", e.target.value)}
                  type="search"
                />
              </label>
              {field(
                "source",
                ["manual", "import"].map((id) => ({ value: id, label: word(id) })),
                t.source
              )}
              {field(
                "verification",
                ["unverified", "imported", "connected", "verified"].map((id) => ({
                  value: id,
                  label: word(id),
                })),
                t.verification
              )}
            </ReportPopup>
          </ReportDisclosure>
          <div className={styles.actions}>
            <ReportSelect
              aria-label={t.unit}
              title={t.unit}
              value={unit}
              onChange={(e) => setUnit(e.target.value as DashboardUnit)}
            >
              <option value="R">R</option>
              <option value="money">$</option>
              <option value="percent">%</option>
            </ReportSelect>
            <ReportExportAction label={t.exportShort} choices={exportChoices} />
          </div>
        </div>
      </section>
      {activeFilters.length > 0 && (
        <div className={styles.toolbar} data-testid="reports-active-filters">
          {activeFilters.map(([key, value]) => (
            <span key={key} className="chip text-xs">
              {word(key === "accounts" ? "account" : key)}:{" "}
              {Array.isArray(value)
                ? value.map((id) => names[id] || id).join(", ")
                : key === "strategy"
                  ? names[String(value)] || word(String(value))
                  : word(String(value))}
            </span>
          ))}
        </div>
      )}
      {!range.valid && (
        <p role="alert" className={styles.warning}>
          {t.invalidRange}
        </p>
      )}
      <div className={styles.tabs} role="tablist" aria-label={t.title}>
        {sections.map((id, i) => {
          const Icon = icons[i];
          return (
            <button
              type="button"
              key={id}
              role="tab"
              id={`reports-tab-${id}`}
              aria-selected={section === id}
              aria-controls="reports-panel"
              tabIndex={section === id ? 0 : -1}
              onKeyDown={(e) => {
                const next =
                  e.key === "ArrowRight"
                    ? (i + 1) % sections.length
                    : e.key === "ArrowLeft"
                      ? (i + sections.length - 1) % sections.length
                      : e.key === "Home"
                        ? 0
                        : e.key === "End"
                          ? sections.length - 1
                          : -1;
                if (next < 0) return;
                e.preventDefault();
                setSection(sections[next]);
                setDrill(null);
                e.currentTarget.parentElement
                  ?.querySelector<HTMLElement>(`#reports-tab-${sections[next]}`)
                  ?.focus();
              }}
              onClick={() => {
                setSection(id);
                setDrill(null);
              }}
              data-testid={`reports-section-${id}`}
            >
              <Icon size={15} aria-hidden="true" />
              {t[id]}
            </button>
          );
        })}
      </div>
      <section
        role="tabpanel"
        id="reports-panel"
        aria-labelledby={`reports-tab-${section}`}
        tabIndex={0}
        className={styles.tabpanel}
        data-testid="reports-panel"
        data-section={section}
      >
        {rows.length > 0 &&
          summary.finance.reason !== "none" &&
          summary.finance.reason !== "no-trades" && (
            <p className={styles.warning}>
              {t.financeWarning} · {t.coverage}: {summary.finance.known}/{rows.length}
            </p>
          )}
        {!rows.length && section !== "backtests" && section !== "process" && (
          <ReportEmpty
            title={t[section]}
            description={`${t[`${section}Empty` as keyof typeof t]} ${hasFilters ? t.emptyFiltered : t.emptyRecords}`}
            resetLabel={t.reset}
            onReset={
              hasFilters
                ? () => {
                    resetFilters();
                    setFilters({ ...defaultReportFilters(), period: "all" });
                  }
                : undefined
            }
          />
        )}
        {section === "overview" && rows.length > 0 && (
          <>
            <div className={styles.metrics}>
              {metrics.map((m) => (
                <div className={styles.metric} key={m.id}>
                  <button
                    onClick={() => open(word(m.id), rows)}
                    data-testid={`reports-metric-${m.id}`}
                  >
                    <span className={styles.muted}>{word(m.id)}</span>
                    <strong
                      className={`block mt-2 ${m.id === "net" ? tone(summary.finance.result) : m.id === "avgWin" ? "text-long" : m.id === "avgLoss" || m.id === "drawdown" ? "text-short" : m.id === "averageR" ? tone(summary.averageR) : ""}`}
                    >
                      {m.value}
                    </strong>
                  </button>
                  <details>
                    <summary aria-label={`${t.method} · ${word(m.id)}`}>ⓘ</summary>
                    <p className={styles.muted}>{m.help}</p>
                  </details>
                </div>
              ))}
            </div>
            <section className={styles.panel}>
              <h3>{t.summary}</h3>
              <div className={styles.facts}>
                {statRows.map(([key, value, items]) => (
                  <button
                    key={key}
                    className={styles.fact}
                    onClick={() => open(t[key], items ?? rows)}
                  >
                    <span>{t[key]}</span>
                    <strong>{value}</strong>
                  </button>
                ))}
              </div>
            </section>
            <div className={styles.pairs}>
              {bars(t.daily, reportGroups(rows, accounts, "day", unit, zone), "net", (r) => r.key)}
              <ReportCurve
                finance={summary.finance}
                t={t}
                lang={lang}
                onOpen={(id) => open(t.curve, id ? rows.filter((r) => r.id === id) : rows)}
              />
            </div>
            <section className={styles.panel}>
              <h3>{t.distribution}</h3>
              <div className={styles.toolbar}>
                {(["wins", "losses", "be", "unknown"] as const).map((key, i) => (
                  <Button
                    variant="secondary"
                    key={key}
                    onClick={() =>
                      open(
                        t[key],
                        rows.filter((r) =>
                          i === 3
                            ? !["win", "loss", "breakeven"].includes(r.result)
                            : r.result === ["win", "loss", "breakeven"][i]
                        )
                      )
                    }
                  >
                    {t[key]}: {key === "be" ? summary.outcomes.breakeven : summary.outcomes[key]}
                  </Button>
                ))}
              </div>
            </section>
          </>
        )}
        {section === "time" && rows.length > 0 && (
          <>
            <div className={styles.tabs} aria-label={t.time}>
              {(["weekday", "month", "hour", "duration", "session"] as const).map((key, i) => (
                <button
                  key={key}
                  aria-pressed={timeGroup === key}
                  onClick={() => setTimeGroup(key)}
                >
                  {[t.weekday, t.months, t.hours, t.duration, t.sessions][i]}
                </button>
              ))}
            </div>
            {rankedMetrics}
            <div className={styles.pairs}>
              {bars(t.count, groups, "trades")}
              {bars(t.net, groups, "net")}
            </div>
            <div className={styles.pairs}>
              {bars(t.winRate, groups, "winRate")}
              {bars(t.averageR, groups, "averageR")}
            </div>
            {table()}
            <ReportsHeatmap
              rows={rows}
              accounts={accounts}
              unit={unit}
              zone={zone}
              basis={summary.finance.basis}
              t={t}
              lang={lang}
              onOpen={open}
            />
          </>
        )}
        {(section === "symbols" || section === "risk" || section === "strategies") &&
          rows.length > 0 && (
            <>
              {section !== "risk" ? (
                rankedMetrics
              ) : (
                <div className={styles.metrics}>
                  {[
                    ["averageRisk", number(summary.averageRisk)],
                    ["maxRisk", number(summary.maxRisk)],
                    ["riskKnown", `${summary.riskKnown}/${rows.length}`],
                    ["averageR", formatFinance(summary.averageR, "R", null, lang)],
                  ].map(([key, value]) => (
                    <button
                      className={styles.metric}
                      key={key}
                      onClick={() => open(word(key), rows)}
                    >
                      <span>{word(key)}</span>
                      <strong>{value}</strong>
                    </button>
                  ))}
                </div>
              )}
              <label className={styles.field}>
                {t.top}
                <ReportSelect
                  aria-label={t.top}
                  value={top}
                  onChange={(e) => setTop(Number(e.target.value))}
                >
                  <option value={5}>{t.top5}</option>
                  <option value={10}>{t.top10}</option>
                  <option value={0}>{t.all}</option>
                </ReportSelect>
              </label>
              <div className={styles.pairs}>
                {bars(t.net, top ? chartGroups.slice(0, top) : chartGroups, "net")}
                {bars(t.winRate, top ? chartGroups.slice(0, top) : chartGroups, "winRate")}
              </div>
              {table()}
            </>
          )}
        {section === "comparison" && rows.length > 0 && (
          <>
            <label className={styles.field}>
              {t.compareKind}
              <ReportSelect
                aria-label={t.compareKind}
                value={comparisonGroup}
                onChange={(e) => {
                  setComparisonGroup(e.target.value as ReportGroup);
                  setSelected([]);
                }}
              >
                {(
                  [
                    "strategy",
                    "account",
                    "instrument",
                    "session",
                    "month",
                    "period",
                    "direction",
                  ] as const
                ).map((key) => (
                  <option key={key} value={key}>
                    {key === "period" ? t.periods : key === "month" ? t.months : word(key)}
                  </option>
                ))}
              </ReportSelect>
            </label>
            <fieldset className={styles.accounts}>
              <legend>
                {t.selected}: {selected.length}
              </legend>
              {groups.map((r) => (
                <label key={r.key}>
                  <input
                    type="checkbox"
                    checked={selected.includes(r.key)}
                    onChange={(e) =>
                      setSelected((old) =>
                        e.target.checked ? [...old, r.key] : old.filter((key) => key !== r.key)
                      )
                    }
                  />
                  {label(r)}
                </label>
              ))}
            </fieldset>
            {shownGroups.length < 2 ? (
              <p className={styles.warning}>{t.compareSelect}</p>
            ) : (
              <>
                {summary.finance.basis.currencyReason === "none" || unit === "R" ? (
                  <div className={styles.pairs}>
                    {bars(t.net, shownGroups, "net")}
                    {bars(t.averageR, shownGroups, "averageR")}
                  </div>
                ) : (
                  <p className={styles.warning}>{t.financeWarning}</p>
                )}
                {table()}
              </>
            )}
          </>
        )}
        {section === "backtests" && (
          <section
            className={`${styles.panel} ${styles.backtests}`}
            data-testid="reports-backtests"
          >
            <div className={styles.backtestHeader}>
              <div className={styles.backtestIntro}>
                <h3>{t.notes}</h3>
                <p className={styles.muted}>{t.backtestIntro}</p>
              </div>
              <div className={styles.backtestActions} data-testid="reports-backtest-actions">
                <a className={styles.backtestLink} href="/academy?tab=backtests">
                  {t.academy}
                </a>
              </div>
            </div>
            <ReportDisclosure
              className={styles.backtestNote}
              data-testid="reports-backtest-note"
              label={t.backtestMethod}
              variant="plain"
              closeOnOutside={false}
            >
              <p className={styles.muted}>{t.backtestLimit}</p>
            </ReportDisclosure>
            {!backtests.length ? (
              <ReportEmpty title={t.backtests} description={t.emptyBacktests} />
            ) : (
              <div className={styles.scroll}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      {[
                        t.instrument,
                        t.setup,
                        t.timeframe,
                        t.from,
                        t.to,
                        t.setups,
                        t.winRate,
                        t.averageR,
                      ].map((x) => (
                        <th key={x}>{x}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {backtests.map(({ note, result, winRate, averageR }) => (
                      <tr key={note.id}>
                        <td>{result.instrument}</td>
                        <td>{result.setup}</td>
                        <td>{result.timeframe}</td>
                        <td>{result.periodFrom}</td>
                        <td>{result.periodTo}</td>
                        <td>{result.setups}</td>
                        <td>{percent(winRate)}</td>
                        <td>{formatFinance(averageR, "R", null, lang)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
        {section === "process" && <ReportsPlanActual filters={filters} now={now} names={names} dict={dict} lang={lang} demo={isDemoMode} />}
        {section === "process" && rows.length > 0 && (
          <>
            <p className={styles.warning}>{t.processHelp}</p>
            <div className={styles.metrics}>
              <button
                className={styles.metric}
                onClick={() =>
                  open(
                    t.score,
                    rows.filter((r) => finite(r.processScore))
                  )
                }
              >
                <span>{t.score}</span>
                <strong>{number(summary.evidence.avgScore)}</strong>
                <small>
                  {summary.evidence.rated}/{rows.length}
                </small>
              </button>
              <button
                className={styles.metric}
                onClick={() =>
                  open(
                    t.checks,
                    rows.filter((r) => Object.keys(r.ruleChecks || {}).length > 0)
                  )
                }
              >
                <span>{t.checks}</span>
                <strong>
                  {summary.evidence.passed}/{summary.evidence.assessed}
                </strong>
              </button>
            </div>
            <ProcessMatrix trades={rows} dict={dict} />
          </>
        )}
        <ReportDisclosure
          className={styles.panel}
          data-testid="reports-methodology"
          label={t.method}
          variant="plain"
          closeOnOutside={false}
        >
          <p className={styles.muted} role="status" data-testid="reports-freshness">
            {t.profileTimezone}: {timeZoneLabel(zone, lang, now)} · {range.from || t.all} —{" "}
            {range.to} · {t.matches}: {rows.length} · {t.coverage}: {summary.finance.known}/
            {rows.length} · R {summary.r.known}/{rows.length} ·{" "}
            {cloudStatus.state === "local"
              ? t.local
              : dict.journal.syncBadge.labels[
                  cloudStatus.state === "waitingInitialSync" ? "waitingInitial" : cloudStatus.state
                ]}
          </p>
          <p className={styles.muted}>{t.sample}</p>
          <p className={styles.muted}>{t.rankingHelp}</p>
          <p className={styles.muted}>{t.methodText}</p>
          <p className={styles.muted}>{t.exclusions}</p>
          <p className={styles.muted}>{t.durationHelp}</p>
          <p className={styles.muted}>{t.factorHelp}</p>
          <p className={styles.muted}>{t.ddHelp}</p>
        </ReportDisclosure>
      </section>
      {drill && (
        <ReportsDrilldown
          key={drill.title + drill.ids.join(",")}
          drill={drill}
          rows={rows}
          accounts={accounts}
          names={names}
          unit={unit}
          zone={zone}
          t={t}
          lang={lang}
          onClose={() => setDrill(null)}
          open={open}
          openTrade={openTrade}
        />
      )}
    </div>
  );
}
