"use client";
import { withPlanLock } from "@/lib/journal/plan-persistence";

import { PlanProgress } from "./PlanProgress";
import React, { useState, useMemo, useSyncExternalStore } from "react";
import { Account, Strategy, Trade } from "@/lib/journal/types";
import {
  calculateJournalAnalytics,
  calculateReportSlice,
  type ReportSliceRow,
  type ReportSliceType,
} from "@/lib/journal/stats";
import { DashboardCurve } from "./DashboardCurve";
import { dashboardFinance, financeBasis, formatFinance } from "@/lib/journal/dashboard-finance";
import { financeContext } from "@/lib/journal/dashboard-finance-messages";
import { DashboardCalendar } from "./DashboardCalendar";
import { DashboardDiscipline, DashboardDistribution, DashboardTradeList } from "./DashboardPanels";
import styles from "./Dashboard.module.css";
import { dashboardTrades, dashboardOutcomes, executionEvidence, tradeInstant } from "@/lib/journal/dashboard";
import { useJournal } from "@/lib/journal/context";
import { useGame } from "@/lib/game-context";
import { dayKeyInZone } from "@/lib/day-key";
import type { Dictionary } from "@/lib/i18n/types";
import { ProcessMatrix } from "./ProcessMatrix";
import { HelpCircle, Sparkles, Shield, Search, Loader2 } from "lucide-react";
import { calculatePropMetrics } from "@/lib/journal/prop";
import { formatString } from "@/lib/i18n";
import { Button, FilterChip, Input, Modal } from "@/components/ui";
import { cn } from "@/components/ui/cn";
import { TodayPanel } from "./TodayPanel";
import { AppStorage } from "@/lib/storage";
import { spaceTabChannel } from "@/lib/auth/space-channel";
import type { TradingPlan } from "@/lib/journal/types";
import { planShapeBroken } from "@/lib/journal/plan-validation";
import { DashboardAverageValues } from "./DashboardAverageValues";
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
 * Financial values use the Dashboard projection; shared Reports aggregation is unchanged.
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
  const [filterInstrument, setFilterInstrument] = useState<string>("");
  const [activeTooltip, setActiveTooltip] = useState<MetricKey | null>(null);

  const filteredTrades = useMemo(() => dashboardTrades(trades, { account: filterAccount, period: filterPeriod, verified: false, instrument: filterInstrument }, new Date(), timezone), [trades, filterAccount, filterPeriod, filterInstrument, timezone]);
  const today = dayKeyInZone(new Date(), timezone);

  // A damaged plan shows no checklist or review status here and is never saved from here (the plan tab shows it protected).
  const todayPlan = isDemoMode ? undefined : plans.find(plan => plan.date === today && !planShapeBroken(plan));
  const saveTodayPlan = async (next: TradingPlan): Promise<boolean> => {
    if (isDemoMode || !ready || !cloudSettled || AppStorage.getActiveSpaceId() !== scope || next.date !== today || today !== dayKeyInZone(new Date(), timezone)) return false;
    try { return await withPlanLock(scope, () => {
      const live = getTradingPlan(today);
      if (!live || JSON.stringify(live.checklist) !== JSON.stringify(todayPlan?.checklist)) { refresh(); return false; }
      saveTradingPlan({ ...live, checklist: next.checklist, updatedAt: next.updatedAt }); return true;
    }); } catch { refresh(); return false; }
  };
  const recent = useMemo(() => [...filteredTrades].sort((a,b) => tradeInstant(b)-tradeInstant(a)).slice(0,4),[filteredTrades]);
  const analytics = useMemo(() => calculateJournalAnalytics(filteredTrades, accounts), [filteredTrades, accounts]);
  const outcomes = useMemo(() => dashboardOutcomes(filteredTrades), [filteredTrades]);

  const propAccountsWithRules = useMemo(
    () => accounts.filter((acc) => acc.type === "prop" && !acc.archivedAt && acc.propRules && acc.propRules.startedAt),
    [accounts]
  );

  const processMetrics = useMemo(() => executionEvidence(filteredTrades), [filteredTrades]);
  const propSummaries = useMemo(() => propAccountsWithRules.map(account => ({ account, prop: calculatePropMetrics(account, trades) })), [propAccountsWithRules, trades]);

  const finance = useMemo(() => dashboardFinance(filteredTrades, accounts, unit, timezone, financeBasis(filteredTrades,accounts,filterAccount === "all" ? undefined : filterAccount)), [filteredTrades, accounts, unit, timezone, filterAccount]);

  const slices = useMemo(() => {
    const make = (type: ReportSliceType) =>
      calculateReportSlice(type, filteredTrades, accounts)
        .filter((r) => r.tradesCount > 0)
        .sort((x, y) => y.tradesCount - x.tradesCount)
        .slice(0, 6);
    return { session: make("session"), strategy: make("strategy"), mistake: make("mistake") };
  }, [filteredTrades, accounts]);

  const formatValue = (value: number | null) => formatFinance(value, unit, finance.basis.currency, lang);
  const coverage = financeContext(finance, dict);
  const shortCoverage = formatString(finance.partial ? dict.journal.dashboardFinance.partial : dict.journal.dashboardFinance.coverage, { known: finance.known, total: finance.total });
  const lowData = analytics.hasLowData ? formatString(dict.journal.dashboard.kpi.lowDataTag, { count: analytics.totalTrades }) : null;
  const resultValue = finance.result;
  const toneOf = (v: number | null | undefined) => (v == null || v === 0 ? "text-tx" : v > 0 ? "text-long" : "text-short");

  const metrics: Array<{ key: string; help?: MetricKey; label: string; value: React.ReactNode; tone?: string; sub?: React.ReactNode }> = [
{ key: "result", help: "result", label: dict.journal.dashboard.kpi.result, value: formatValue(resultValue), tone: toneOf(resultValue), sub: finance.reason === "mixed-currency" ? t.mixedCurrencies : finance.reason === "percent-base" ? dict.journal.dashboardFinance.capitalShort[finance.basis.capitalIssue ?? "missing"] : finance.reason === "missing-currency" ? t.basisMissing : finance.reason !== "none" && finance.total ? shortCoverage : unit === "percent" ? t.percentShort : unit === "money" ? finance.basis.currency : undefined },
{
      key: "winrate",
      help: "winrate",
      label: dict.journal.dashboard.kpi.winrate,
      value: outcomes.winRate !== null ? `${(outcomes.winRate * 100).toFixed(1)}%` : "—",
      sub: outcomes.unknown ? formatString(dict.journal.dashboardFinance.unknownOutcomeCount, {count:outcomes.unknown}) : analytics.totalTrades ? formatString(a.tradesCount, { count: analytics.totalTrades }) : t.noClosedTrades,
    },
{
      key: "profitFactor",
      help: "profitFactor",
      label: dict.journal.dashboard.kpi.profitFactor,
      sub: finance.factor.state === "no-losses" ? dict.journal.dashboardFinance.noLosses : finance.factor.state === "zero-only" ? dict.journal.dashboardFinance.zeroOnly : finance.factor.basis === "money" ? formatString(dict.journal.dashboardFinance.factorMoney, { currency: finance.factor.currency ?? "—" }) : finance.factor.basis === "R" ? dict.journal.dashboardFinance.factorR : dict.journal.dashboardFinance.factorMissing,
      value: finance.factor.value === null ? "—" : finance.factor.value.toFixed(2),
    },
{
      key: "avgWinLoss",
      help: "avgWinLoss",
      label: dict.journal.dashboard.kpi.avgWinLoss,
      value: <DashboardAverageValues win={finance.avgWin} loss={finance.avgLoss} unit={unit} currency={finance.basis.currency} lang={lang}/>,
      sub: formatString(t.payoffShort, { value: finance.payoffRatio !== null ? finance.payoffRatio.toFixed(2) : "—" }) + (finance.partial ? " · " + shortCoverage : ""),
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
    const values = new Map(rows.map(row => {
      const matches = filteredTrades.filter(trade => type === "strategy" ? (trade.strategyId || "no_strategy") === row.key : type === "session" ? (trade.session || "other") === row.key : row.key === "none" ? !trade.mistakes?.length : (trade.mistakes ?? []).includes(row.key));
      return [row.key, dashboardFinance(matches, accounts, unit, timezone, finance.basis)];
    }));
    const maxAbs = Math.max(1, ...Array.from(values.values(), value => Math.abs(value.result ?? 0)));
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
                  <span className={cn("shrink-0 font-semibold tabular-nums", toneOf(values.get(r.key)?.result))} title={financeContext(values.get(r.key)!, dict)}>{formatValue(values.get(r.key)?.result ?? null)}{values.get(r.key)?.partial ? "*" : ""}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-s2" aria-hidden="true">
                    <span
                      className={cn("block h-full rounded-full", (values.get(r.key)?.result ?? 0) >= 0 ? "bg-long" : "bg-short")}
                      style={{ width: `${Math.max(3, (Math.abs(values.get(r.key)?.result ?? 0) / maxAbs) * 100)}%` }}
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
    <div className={styles.root} data-testid="dashboard-2" aria-busy={!ready || !cloudSettled}>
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
      <div data-testid="dashboard-toolbar" className={styles.toolbar}>
        <div className={styles.toolbarUnits}>
          <div className={styles.units} role="radiogroup" aria-label={t.units} onKeyDown={event => {
            const values = ["money", "R", "percent"] as const;
            if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return;
            event.preventDefault();
            const index = event.key === "Home" ? 0 : event.key === "End" ? 2 : (values.indexOf(unit) + (event.key === "ArrowLeft" || event.key === "ArrowUp" ? 2 : 1)) % 3;
            onUnitChange(values[index]);
            event.currentTarget.querySelectorAll<HTMLButtonElement>("button")[index]?.focus();
          }}>{(["money", "R", "percent"] as const).map(value => <button type="button" role="radio" tabIndex={unit === value ? 0 : -1} aria-checked={unit === value} onClick={() => onUnitChange(value)} key={value}>{value === "money" ? "$" : value === "percent" ? "%" : "R"}</button>)}</div>

          {(!ready || !cloudSettled) && <span role="status" aria-label={t.loading}><Loader2 size={14} className="animate-spin motion-reduce:animate-none" aria-hidden="true"/></span>}
          <details className={styles.scopeInfo}><summary aria-label={t.summaryInfo} title={t.summaryInfo}>ⓘ</summary><p>{t.scope}</p></details>
        </div>
        <div className={styles.toolbarFilters}>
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
      </div>

      {propSummaries.filter(({ account }) => filterAccount === "all" || account.id === filterAccount).map(({ account, prop }) => {
        return <div key={account.id} className={styles.prop} data-testid="dashboard-prop"><Shield size={14} className="text-vi"/><strong>{account.name}</strong><span>{account.propRules?.phaseLabel || dict.journal.accountsTab.typeProp}</span><span>{dict.journal.propRules.metrics.dailyLoss}: {prop?.dailyLoss ? prop.dailyLoss.usedPct.toFixed(1)+"%" : "—"}</span><span>{dict.journal.propRules.metrics.totalDrawdown}: {prop?.totalDrawdown ? prop.totalDrawdown.usedPct.toFixed(1)+"%" : "—"}</span><button onClick={() => onOpenPropRules(account)} className={styles.link}>{dict.journal.propRules.homeBlock.viewDetails} →</button><span className={styles.note}>{t.propScope}</span></div>;
      })}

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
                <div className={styles.metricScale}><DashboardKpiScale outcomesConfirmed={!outcomes.unknown} metric={m.key} analytics={analytics} finance={finance} score={processMetrics.avgScore} ready={ready} dict={dict}/></div></dd>
                <dd className={styles.metricContext} title={typeof m.sub === "string" ? m.sub : undefined}>{ready && (m.key === "process" ? processMetrics.avgScore === null ? t.noScore : formatString(t.processContext, { count: processMetrics.rated }) : m.key === "result" ? <span data-testid="dashboard-finance-context" title={coverage} aria-label={coverage}>{m.sub}</span> : m.sub)}</dd>
              </div>
            ))}
          </dl>
        </section>

      <div className={styles.work} data-testid="dashboard-work-row">
        <section className={`${styles.panel} ${styles.recent}`} data-testid="dashboard-recent"><div className="flex items-center justify-between"><h3>{t.recent}</h3><button className={styles.link} onClick={onGoToTrades}>{t.allTrades} →</button></div><div className={styles.recentBody}>{recent.length ? <DashboardTradeList trades={recent} accounts={accounts} unit={unit} basis={finance.basis} dict={dict} lang={lang} timezone={timezone} onOpen={onOpenTrade}/> : <div className={styles.emptyRecent}><span className={styles.emptyIcon} aria-hidden="true">≡</span><p>{t.empty}</p><Button variant="secondary" size="sm" onClick={onEnableDemoMode}>{dict.journal.dashboard.demoMode.showExampleBtn}</Button></div>}</div></section>
        <DashboardDiscipline evidence={processMetrics} plan={todayPlan} total={filteredTrades.length} dict={dict}/>
        <section className={styles.curve} data-testid="dashboard-curve"><DashboardCurve finance={finance} dict={dict} lang={lang}/><DashboardDistribution stats={{...analytics,winsCount:outcomes.wins,lossesCount:outcomes.losses,breakevenCount:outcomes.breakeven}} unknown={outcomes.unknown} dict={dict}/></section>
      </div>
      <DashboardCalendar trades={filteredTrades} accounts={accounts} unit={unit} basis={finance.basis} dict={dict} lang={lang} timezone={timezone} onOpen={onOpenTrade} onAdd={onAddTradeForDate}/>
        <details className={styles.panel}><summary className="cursor-pointer text-sm">{t.additional}</summary><section className="mt-3">
          <SectionTitle>{a.breakdownTitle}</SectionTitle>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            <SliceCard title={a.bySession} type="session" rows={slices.session} />
            <SliceCard title={a.byStrategy} type="strategy" rows={slices.strategy} />
            <SliceCard title={a.byMistake} type="mistake" rows={slices.mistake} />
          </div>
        </section><ProcessMatrix trades={filteredTrades} dict={dict} /></details>

      <PlanProgress accounts={filterAccount === "all" ? "all" : [filterAccount]} days={filterPeriod === "7d" ? 7 : filterPeriod === "90d" ? 90 : 30} from={filterPeriod === "all" ? "0001-01-01" : filterPeriod === "currentMonth" ? today.slice(0,7)+"-01" : undefined}/>
      </div>

      <TodayPanel trades={isDemoMode ? [] : trades.filter(trade => !trade.deletedAt && Number.isFinite(Date.parse(trade.openedAt)) && Date.parse(trade.openedAt) <= Date.now())} plan={todayPlan ?? null} onSavePlan={saveTodayPlan} tz={timezone} dict={dict} lang={lang} formatTradeValue={formatTradeValue} onAddTrade={onAddTrade} onAddNoTrade={onAddNoTrade} onAddNote={onAddNote} onOpenPlan={onOpenPlan} onOpenTrade={onOpenTrade} readOnly={isDemoMode || !ready || !cloudSettled}/>
      <Modal
        isOpen={activeTooltip !== null}
        onClose={() => setActiveTooltip(null)}
        title={activeTooltip === "process" ? dict.journal.processScoreLabel : activeTooltip ? dict.journal.dashboard.kpi[activeTooltip] : ""}
        closeLabel={a.helpClose}
        size="sm"
      >
        {activeTooltip === "result" && unit === "money" && analytics.isMultiCurrency && <p className="mb-2 text-xs text-mu">{dict.journal.dashboard.multiCurrencyWarning}</p>}
        {activeTooltip === "result" && lowData && <p className="mb-2 text-xs text-mu">{lowData}</p>}
        <p className="text-sm leading-relaxed text-mu">{activeTooltip === "process" ? t.processHelp : activeTooltip ? dict.journal.dashboard.kpi.tooltips[activeTooltip] : ""}</p>{activeTooltip === "result" && <div className="mt-2 text-sm text-mu"><p>{coverage}</p>{(finance.reason === "missing-currency" || finance.reason === "percent-base" && ["missing","invalid","conflict"].includes(finance.basis.capitalIssue ?? "missing")) && finance.basis.accountId && <a className={styles.link} href={`/journal?tab=accounts&editAccount=${encodeURIComponent(finance.basis.accountId)}&accountField=${finance.reason === "missing-currency" ? "currency" : "startBalance"}`}>{dict.journal.dashboardFinance.accountSettings} →</a>}</div>}{activeTooltip === "avgWinLoss" && <div className="mt-2 text-sm text-mu break-words"><p>{formatValue(finance.avgWin)} / {formatValue(finance.avgLoss)}</p><p>{coverage}</p></div>}{activeTooltip === "profitFactor" && <p className="mt-2 text-sm text-mu">{dict.journal.dashboardFinance.factorHelp}</p>}{activeTooltip === "result" && unit === "percent" && <div className="mt-2 text-sm text-mu" data-testid="dashboard-capital-method"><p>{dict.journal.dashboardFinance.formula}</p>{finance.basis.capital !== null && <p>{finance.basis.capitalSource ? dict.journal.dashboardFinance.capitalSources[finance.basis.capitalSource] : t.percentShort}: {formatFinance(finance.basis.capital,"money",finance.basis.currency,lang)}{finance.basis.periodStart ? " · "+finance.basis.periodStart : ""}{finance.basis.periodEnd ? " — "+finance.basis.periodEnd : ""}</p>}</div>}
      </Modal>
    </div>
  );
};
