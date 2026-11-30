"use client";

import React, { useState, useMemo, useSyncExternalStore } from "react";
import { Account, Strategy, Trade } from "@/lib/journal/types";
import {
  calculateJournalAnalytics,
  calculateEquityCurve,
  calculateReportSlice,
  type ReportSliceRow,
  type ReportSliceType,
} from "@/lib/journal/stats";
import { EquityCurve } from "./EquityCurve";
import { DashboardCalendar } from "./DashboardCalendar";
import { DashboardDiscipline, DashboardDistribution, DashboardTradeList } from "./DashboardPanels";
import styles from "./Dashboard.module.css";
import { dashboardTrades, dashboardResult, completeResult, executionEvidence, tradeInstant } from "@/lib/journal/dashboard";
import { useJournal } from "@/lib/journal/context";
import { useGame } from "@/lib/game-context";
import { dayKeyInZone } from "@/lib/day-key";
import type { Dictionary } from "@/lib/i18n/types";
import { ProcessMatrix } from "./ProcessMatrix";
import { HelpCircle, Sparkles, AlertCircle, Shield, Search } from "lucide-react";
import { calculatePropMetrics } from "@/lib/journal/prop";
import { formatString } from "@/lib/i18n";
import { Button, FilterChip, Input, Modal } from "@/components/ui";
import { cn } from "@/components/ui/cn";
import { TodayPanel } from "./TodayPanel";
import { AppStorage } from "@/lib/storage";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import type { TradingPlan } from "@/lib/journal/types";
import { DashboardKpiScale } from "./DashboardKpiScale";

interface DashboardTabProps {
  trades: Trade[];
  accounts: Account[];
  strategies?: Strategy[];
  unit: "R" | "money" | "percent";
  onUnitChange: (unit: "R" | "money" | "percent") => void;
  onGoToTrades: () => void;
  onOpenTrade: (trade: Trade) => void;
  onOpenPropRules: (account: Account) => void;
  onAddTrade: () => void;
  onAddNoTrade: () => void;
  onAddNote: () => void;
  formatTradeValue: (trade: Trade) => string;
  onOpenPlan: () => void;
  onAddTradeForDate?: (dateStr: string) => void;
  isDemoMode: boolean;
  onEnableDemoMode: () => void;
  onExitDemoMode: () => void;
  dict: Dictionary;
  lang: string;
}

type MetricKey = "result" | "winrate" | "profitFactor" | "avgWinLoss" | "process";

/** Section title used across the analytics tab. */
function SectionTitle({ children, aside }: { children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h3 className="text-base font-semibold text-tx">{children}</h3>
      {aside}
    </div>
  );
}

/**
 * Journal analytics: filters, key metrics (with explanations), equity curve, calendar heatmap,
 * breakdowns by session / strategy / mistake and the Process × Outcome matrix.
 * All numbers come from lib/journal/stats (unchanged).
 */
const subscribeSpace = (notify: () => void) => spaceTabChannel.subscribe(() => notify());
export function DashboardTab(props: DashboardTabProps) {
  const scope = useSyncExternalStore(subscribeSpace, () => AppStorage.getActiveSpaceId(), () => "guest");
  return <DashboardWorkspace key={scope} {...props} scope={scope}/>;
}

const DashboardWorkspace: React.FC<DashboardTabProps & { scope: string }> = ({
  trades,
  accounts,
  strategies = [],
  unit,
  onGoToTrades,
  onOpenTrade,
  onOpenPropRules,
  onAddTrade,
  onAddNoTrade,
  onAddNote,
  onUnitChange,
  onAddTradeForDate,
  onOpenPlan, formatTradeValue, scope,
  isDemoMode,
  onEnableDemoMode,
  onExitDemoMode,
  dict,
  lang,
}) => {
  const a = dict.journal.analytics, t = dict.journal.dashboard2;
  const { plans, ready, cloudSettled, getTradingPlan, saveTradingPlan, refresh } = useJournal();
  const { gameState } = useGame();
  const timezone = gameState.profile?.timezone || "UTC";
  const [filterAccount, setFilterAccount] = useState<string>("all");
  const [filterPeriod, setFilterPeriod] = useState<string>("30d"); // 'currentMonth' | '7d' | '30d' | '90d' | 'all'
  const [filterVerification, setFilterVerification] = useState<string>("all"); // 'all' | 'verified'
  const [filterInstrument, setFilterInstrument] = useState<string>("");
  const [activeTooltip, setActiveTooltip] = useState<MetricKey | null>(null);

  const filteredTrades = useMemo(() => dashboardTrades(trades, { account: filterAccount, period: filterPeriod, verified: filterVerification === "verified", instrument: filterInstrument }, new Date(), timezone), [trades, filterAccount, filterPeriod, filterVerification, filterInstrument, timezone]);
  const today = dayKeyInZone(new Date(), timezone);

  const todayPlan = isDemoMode ? undefined : plans.find(plan => plan.date === today);
  const saveTodayPlan = (next: TradingPlan) => {
    if (isDemoMode || !ready || !cloudSettled || AppStorage.getActiveSpaceId() !== scope || next.date !== today || today !== dayKeyInZone(new Date(), timezone)) return;
    const live = getTradingPlan(today);
    // Do not overwrite a checklist changed in another tab while this view was stale.
    if (!live || JSON.stringify(live.checklist) !== JSON.stringify(todayPlan?.checklist)) { refresh(); return; }
    saveTradingPlan({ ...live, checklist: next.checklist, updatedAt: next.updatedAt });
  };
  const recent = useMemo(() => [...filteredTrades].sort((a,b) => tradeInstant(b)-tradeInstant(a)).slice(0,4),[filteredTrades]);
  const analytics = useMemo(() => calculateJournalAnalytics(filteredTrades, accounts), [filteredTrades, accounts]);

  const propAccountsWithRules = useMemo(
    () => accounts.filter((acc) => acc.type === "prop" && !acc.archivedAt && acc.propRules && acc.propRules.startedAt),
    [accounts]
  );

  const processMetrics = useMemo(() => executionEvidence(filteredTrades), [filteredTrades]);
  const propSummaries = useMemo(() => propAccountsWithRules.map(account => ({ account, prop: calculatePropMetrics(account, trades) })), [propAccountsWithRules, trades]);

  const equityPoints = useMemo(() => completeResult(filteredTrades, accounts, unit) ? calculateEquityCurve(filteredTrades, accounts, { timeZone: timezone }) : [], [filteredTrades, accounts, unit, timezone]);

  const slices = useMemo(() => {
    const make = (type: ReportSliceType) =>
      calculateReportSlice(type, filteredTrades, accounts)
        .filter((r) => r.tradesCount > 0)
        .sort((x, y) => y.tradesCount - x.tradesCount)
        .slice(0, 6);
    return { session: make("session"), strategy: make("strategy"), mistake: make("mistake") };
  }, [filteredTrades, accounts]);

  const selectedAcc = accounts.find((acc) => acc.id === filterAccount);
  const currencySymbol = selectedAcc?.currency || analytics.currencies[0] || "USD";

  const formatValue = (val: number | null, overrideUnit?: "R" | "money" | "percent") => {
    if (val === null || val === undefined) return "—";
    const targetUnit = overrideUnit || unit;
    if (targetUnit === "R") return `${val > 0 ? "+" : ""}${val.toFixed(2)} R`;
    if (targetUnit === "percent") return `${val > 0 ? "+" : ""}${val.toFixed(2)}%`;
    try {
      const formatted = new Intl.NumberFormat(lang === "ru" ? "ru-RU" : "en-US", {
        style: "currency",
        currency: currencySymbol,
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      }).format(val);
      return val > 0 ? `+${formatted}` : formatted;
    } catch {
      return `${val > 0 ? "+" : ""}${val} ${currencySymbol}`;
    }
  };

  const hasData = filteredTrades.length > 0;
  const lowData = analytics.hasLowData ? formatString(dict.journal.dashboard.kpi.lowDataTag, { count: analytics.totalTrades }) : null;
  const resultValue = dashboardResult(filteredTrades, accounts, unit);
  const toneOf = (v: number | null | undefined) => (v == null || v === 0 ? "text-tx" : v > 0 ? "text-long" : "text-short");

  const metrics: Array<{ key: string; help?: MetricKey; label: string; value: React.ReactNode; tone?: string; sub?: React.ReactNode }> = [
{ key: "result", help: "result", label: dict.journal.dashboard.kpi.result, value: formatValue(resultValue ?? null), tone: toneOf(resultValue), sub: unit === "percent" ? (completeResult(filteredTrades, accounts, unit) ? t.percentShort : t.basisMissing) : lowData },
{
      key: "winrate",
      help: "winrate",
      label: dict.journal.dashboard.kpi.winrate,
      value: analytics.totalTrades ? `${(analytics.winRate * 100).toFixed(1)}%` : "—",
      sub: analytics.totalTrades ? formatString(a.tradesCount, { count: analytics.totalTrades }) : null,
    },
{
      key: "profitFactor",
      help: "profitFactor",
      label: dict.journal.dashboard.kpi.profitFactor,
      sub: t.pfContext,
      value:
        (unit === "money" || unit === "percent") && completeResult(filteredTrades, accounts, "money") && analytics.profitFactorMoney !== null
          ? analytics.profitFactorMoney.toFixed(2)
          : unit === "R" && analytics.knownRCount === analytics.totalTrades && analytics.profitFactorR !== null
          ? analytics.profitFactorR.toFixed(2)
          : "—",
    },
{
      key: "avgWinLoss",
      help: "avgWinLoss",
      label: dict.journal.dashboard.kpi.avgWinLoss,
      value: (
        <span className="text-base">
          <span className="text-long">{analytics.avgWinR !== null ? `+${analytics.avgWinR.toFixed(2)}R` : "—"}</span>
          <span className="mx-1 text-mu">/</span>
          <span className="text-short">{analytics.avgLossR !== null ? `${analytics.avgLossR.toFixed(2)}R` : "—"}</span>
        </span>
      ),
      sub: formatString(t.payoffShort, { value: analytics.payoff !== null ? analytics.payoff.toFixed(2) : "—" }),
    },
{
      key: "process",
      help: "process",
      label: dict.journal.processScoreLabel,
      value: processMetrics.avgScore !== null ? `${processMetrics.avgScore}/100` : "—",
      tone: "text-vi",
    }
];

  const sliceLabel = (type: "session" | "strategy" | "mistake", key: string) => {
    if (type === "strategy") {
      if (key === "no_strategy") return dict.journal.noStrategySelected;
      return strategies.find((s) => s.id === key)?.name || dict.journal.strategiesTab.defaultName;
    }
    if (type === "session") return dict.journal.sessions[key as keyof typeof dict.journal.sessions] || key;
    if (key === "none") return dict.journal.overview.filters.withoutMistakes;
    return dict.journal.mistakes[key as keyof typeof dict.journal.mistakes] || key;
  };

  const SliceCard = ({ title, type, rows }: { title: string; type: "session" | "strategy" | "mistake"; rows: ReportSliceRow[] }) => {
    const maxAbs = Math.max(1, ...rows.map((r) => Math.abs(r.totalR)));
    return (
      <div className="rounded-lg border border-line bg-s1 p-4" data-testid={`slice-${type}`}>
        <h4 className="mb-3 text-sm font-semibold text-tx">{title}</h4>
        {rows.length === 0 ? (
          <p className="text-sm text-mu">{a.noBreakdown}</p>
        ) : (
          <ul className="space-y-2.5">
            {rows.map((r) => (
              <li key={r.key} className="space-y-1">
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate text-tx">{sliceLabel(type, r.key)}</span>
                  <span className={cn("shrink-0 font-semibold tabular-nums", toneOf(r.totalR))}>{formatValue(r.totalR, "R")}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-s2" aria-hidden="true">
                    <span
                      className={cn("block h-full rounded-full", r.totalR >= 0 ? "bg-long" : "bg-short")}
                      style={{ width: `${Math.max(3, (Math.abs(r.totalR) / maxAbs) * 100)}%` }}
                    />
                  </span>
                  <span className="shrink-0 text-xs text-mu">
                    {formatString(a.tradesCount, { count: r.tradesCount })} · {formatString(a.winRateValue, { value: Math.round(r.winRate * 100) })}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  };

  return (
    <div className={styles.root} data-testid="dashboard-2" aria-busy={!ready}>
      <div className={styles.main} data-testid="dashboard-main">
      {isDemoMode && (
        <div className="flex flex-col items-start justify-between gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <Sparkles size={18} className="flex-none text-amber-300" aria-hidden="true" />
            <div>
              <b className="block text-sm font-semibold text-amber-100">{dict.journal.dashboard.demoMode.banner}</b>
              <p className="mt-0.5 text-xs text-mu">{dict.journal.dashboard.demoMode.infoNote}</p>
            </div>
          </div>
          <Button variant="secondary" onClick={onExitDemoMode}>
            {dict.journal.dashboard.demoMode.exitDemoBtn}
          </Button>
        </div>
      )}

      {/* Filters */}
      <div data-testid="dashboard-toolbar">
        <div className={styles.toolbar}><h2>{dict.journal.dashboard.title}</h2><details className={styles.scopeInfo}><summary aria-label={t.summaryInfo} title={t.summaryInfo}>ⓘ</summary><p>{t.scope}</p></details>
          <FilterChip
            name={dict.journal.overview.filters.account}
            value={filterAccount === "all" ? null : filterAccount}
            onChange={(v) => setFilterAccount(v ?? "all")}
            clearLabel={dict.journal.overview.filters.clearFilter}
            options={accounts.map((acc) => ({ value: acc.id, label: acc.name || dict.journal.accountsTab.mainAccountDefaultName }))}
          />
          <FilterChip
            name={dict.journal.overview.filters.period}
            value={filterPeriod}
            onChange={(v) => setFilterPeriod(v ?? "all")}
            clearLabel={dict.journal.overview.filters.clearFilter}
            options={[
              { value: "7d", label: dict.journal.dashboard.filters.period7d },
              { value: "30d", label: dict.journal.dashboard.filters.period30d },
              { value: "90d", label: dict.journal.dashboard.filters.period90d },
              { value: "currentMonth", label: dict.journal.dashboard.filters.periodCurrentMonth },
              { value: "all", label: dict.journal.dashboard.filters.periodAll },
            ]}
          />
          <FilterChip
            name={a.verification}
            value={filterVerification === "all" ? null : filterVerification}
            onChange={(v) => setFilterVerification(v ?? "all")}
            clearLabel={dict.journal.overview.filters.clearFilter}
            options={[{ value: "verified", label: dict.journal.dashboard.filters.verificationVerified }]}
          />
          <Input
            aria-label={dict.journal.tradesTab.searchPlaceholder}
            value={filterInstrument}
            onChange={(e) => setFilterInstrument(e.target.value)}
            placeholder={dict.journal.tradesTab.searchPlaceholder}
            leading={<Search size={16} aria-hidden="true" />}
            className="min-h-[40px]"
            containerClassName="min-w-0 w-full sm:w-52"
          />
        </div>
        {analytics.isMultiCurrency && filterAccount === "all" && unit === "money" && (
          <p className="flex items-center gap-1.5 text-xs text-amber-200">
            <AlertCircle size={14} className="flex-none" aria-hidden="true" />
            <span>{dict.journal.dashboard.multiCurrencyWarning}</span>
          </p>
        )}
      </div>

      {propSummaries.filter(({ account }) => filterAccount === "all" || account.id === filterAccount).map(({ account, prop }) => {
        return <div key={account.id} className={styles.prop} data-testid="dashboard-prop"><Shield size={14} className="text-vi"/><strong>{account.name}</strong><span>{account.propRules?.phaseLabel || dict.journal.accountsTab.typeProp}</span><span>{dict.journal.propRules.metrics.dailyLoss}: {prop?.dailyLoss ? prop.dailyLoss.usedPct.toFixed(1)+"%" : "—"}</span><span>{dict.journal.propRules.metrics.totalDrawdown}: {prop?.totalDrawdown ? prop.totalDrawdown.usedPct.toFixed(1)+"%" : "—"}</span><button onClick={() => onOpenPropRules(account)} className={styles.link}>{dict.journal.propRules.homeBlock.viewDetails} →</button><span className={styles.note}>{t.propScope}</span></div>;
      })}
      {(!ready || !cloudSettled) && <p role="status" className={styles.note}>{t.loading}</p>}
      {ready && cloudSettled && filteredTrades.length === 0 && !isDemoMode && <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-mu"><span>{t.empty}</span><Button variant="secondary" onClick={onEnableDemoMode}>{dict.journal.dashboard.demoMode.showExampleBtn}</Button></div>}

      <section aria-label={dict.journal.dashboard.title}>
          <dl className={styles.kpis}>
            {metrics.map((m) => (
              <div key={m.key} className={styles.metric} data-metric={m.key}>
                <dt className="flex items-center justify-between gap-1 text-xs font-medium text-mu">
                  <span className="truncate">{m.label}</span>
                  {m.help && (
                    <button
                      type="button"
                      onClick={() => setActiveTooltip(m.help!)}
                      aria-label={formatString(a.helpLabel, { name: m.label })}
                      className="-mr-1.5 grid h-7 w-7 shrink-0 place-items-center rounded text-mu hover:bg-s2 hover:text-tx focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi"
                    >
                      <HelpCircle size={14} aria-hidden="true" />
                    </button>
                  )}
                </dt>
                <dd className={styles.metricBody}><div data-testid={`dashboard-value-${m.key}`} className={cn(styles.metricValue, "tabular-nums", m.tone ?? "text-tx")}>{ready ? m.value : "—"}</div>
                <div className={styles.metricScale}><DashboardKpiScale metric={m.key} analytics={analytics} points={equityPoints} unit={unit} score={processMetrics.avgScore} factorAvailable={completeResult(filteredTrades, accounts, unit === "R" ? "R" : "money")} ready={ready} dict={dict}/></div></dd>
                <dd className={styles.metricContext}>{ready && (m.key === "process" ? formatString(t.processContext, { count: processMetrics.rated }) : m.sub)}</dd>
              </div>
            ))}
          </dl>
        </section>

      <div className={styles.work} data-testid="dashboard-work-row">
        <section className={styles.panel} data-testid="dashboard-recent"><div className="flex items-center justify-between"><h3>{t.recent}</h3><button className={styles.link} onClick={onGoToTrades}>{t.allTrades} →</button></div>{recent.length ? <DashboardTradeList trades={recent} accounts={accounts} dict={dict} lang={lang} timezone={timezone} onOpen={onOpenTrade}/> : <p className={styles.note}>{t.empty}</p>}</section>
        <DashboardDiscipline evidence={processMetrics} plan={todayPlan} total={filteredTrades.length} dict={dict}/>
        <section className={styles.curve} data-testid="dashboard-curve"><EquityCurve points={equityPoints} unit={unit} currencySymbol={currencySymbol} dict={dict} compact/><DashboardDistribution stats={analytics} dict={dict}/></section>
      </div>
      <DashboardCalendar trades={filteredTrades} accounts={accounts} unit={unit} onUnitChange={onUnitChange} dict={dict} lang={lang} timezone={timezone} onOpen={onOpenTrade} onAdd={onAddTradeForDate}/>
      {hasData && (
        <details className={styles.panel}><summary className="cursor-pointer text-sm">{t.additional}</summary><section className="mt-3">
          <SectionTitle>{a.breakdownTitle}</SectionTitle>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <SliceCard title={a.bySession} type="session" rows={slices.session} />
            <SliceCard title={a.byStrategy} type="strategy" rows={slices.strategy} />
            <SliceCard title={a.byMistake} type="mistake" rows={slices.mistake} />
          </div>
        </section><ProcessMatrix trades={filteredTrades} dict={dict} /></details>
      )}

      </div>
      <TodayPanel trades={isDemoMode ? [] : trades.filter(trade => !trade.deletedAt && Number.isFinite(Date.parse(trade.openedAt)) && Date.parse(trade.openedAt) <= Date.now())} plan={todayPlan ?? null} onSavePlan={saveTodayPlan} tz={timezone} dict={dict} lang={lang} formatTradeValue={formatTradeValue} onAddTrade={onAddTrade} onAddNoTrade={onAddNoTrade} onAddNote={onAddNote} onOpenPlan={onOpenPlan} onOpenTrade={onOpenTrade} readOnly={isDemoMode || !ready || !cloudSettled}/>
      <Modal
        isOpen={activeTooltip !== null}
        onClose={() => setActiveTooltip(null)}
        title={activeTooltip === "process" ? dict.journal.processScoreLabel : activeTooltip ? dict.journal.dashboard.kpi[activeTooltip] : ""}
        closeLabel={a.helpClose}
        size="sm"
      >
        <p className="text-sm leading-relaxed text-mu">{activeTooltip === "process" ? t.processHelp : activeTooltip ? dict.journal.dashboard.kpi.tooltips[activeTooltip] : ""}</p>{activeTooltip === "result" && unit === "percent" && <p className="mt-2 text-sm text-mu">{t.percentBasis}</p>}
      </Modal>
    </div>
  );
};
