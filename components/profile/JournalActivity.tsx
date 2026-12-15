"use client";

import presentation from "./ProfilePresentation.module.css";
import React from "react";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/Button";
import { useApp } from "@/lib/context";
import { formatString } from "@/lib/i18n";
import { dashboardFinance, formatFinance } from "@/lib/journal/dashboard-finance";
import { reportInstant } from "@/lib/journal/reports";
import { profileJournalEvidence, type ProfileJournalPeriod } from "@/lib/journal/profile-evidence";
import { useEvidenceSource } from "@/lib/journal/use-evidence-source";
import { displayTimeZone } from "@/lib/time-zone";

/** Shared Profile read view. Rendering never saves a journal or awards progress. */
export function JournalActivity({ period = "30d", testId = "profile-journal", now = new Date(), compact = false }: {
  period?: ProfileJournalPeriod; testId?: string; now?: Date; compact?: boolean;
}) {
  const { dict, lang } = useApp(), t = dict.profile.journalEvidence;
  const { snapshot, readiness, timezone } = useEvidenceSource();
  const { evidence, statistics: s } = profileJournalEvidence(snapshot, readiness, period, timezone, now.toISOString());
  const context = evidence.context;
  const date = (key: string) => new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${key}T12:00:00Z`));
  const periodLabel = dict.profile.statsTab.periodSelector[period === "all" ? "all" : period === "7d" ? "d7" : period === "90d" ? "d90" : "d30"];
  const incomplete = !["local", "cloud_confirmed"].includes(evidence.status);
  const coverage = (known: number) => formatString(t.coverage, { known, total: s?.closedCount ?? 0 });
  const cards = s ? [
    { id: "closed", title: t.closed, value: String(s.closedCount), detail: null },
    { id: "r", title: t.result, value: formatFinance(s.r.result, "R", null, lang), detail: s.r.known ? coverage(s.r.known) : t.noR },
    { id: "winrate", title: t.winRate, value: s.outcomes.winRate === null ? "—" : `${Math.round(s.outcomes.winRate * 100)}%`, detail: coverage(s.closedCount - s.outcomes.unknown) },
    { id: "process", title: t.process, value: s.process.avgScore === null ? "—" : `${s.process.avgScore}/100`, detail: s.process.rated ? coverage(s.process.rated) : t.noScore },
  ] : [];
  return <section className={`min-w-0 border border-line bg-s1/70 ${compact ? "space-y-2 rounded-xl p-3" : "space-y-3 rounded-2xl p-4"}`} data-testid={testId} data-state={evidence.status} data-period={period} aria-label={t.title}>
    <header className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-sm font-semibold text-tx">{t.title}</h2>
      <span className="text-xs text-mu">{periodLabel} · {t.allAccounts}</span>
    </header>
    {!s ? <p className="text-sm text-mu" role="status">{evidence.status === "loading" ? t.loading : t.invalid}</p> : <>
      {incomplete && <p role="status" className="text-xs text-mu">{t.incomplete}</p>}
      <dl className={`grid gap-2 ${cards.some(card => card.value.length > 12) ? presentation.wideMetrics : compact ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4"}`} data-testid="profile-kpi-grid">
        {cards.map(card => <div key={card.id} data-testid={`profile-metric-${card.id}`} className="min-w-0 rounded-xl border border-line/70 bg-s2/40 px-3 py-2.5">
          <dt className="break-words text-[11px] text-mu">{card.title}</dt>
          <dd className={`${presentation.metricValue} mt-0.5 text-lg font-semibold tabular-nums text-tx`}>{card.value}</dd>
          {card.detail && (!compact || (s.closedCount > 0 && (card.id === "r" ? s.r.known < s.closedCount : card.id === "process" ? s.process.rated < s.closedCount : s.outcomes.unknown > 0))) && <p className="mt-1 text-[11px] text-mu">{card.detail}</p>}
        </div>)}
      </dl>
      {!compact && <dl className="grid grid-cols-3 gap-2 border-t border-line pt-3 text-xs" data-testid="profile-plan-facts">
        {[[t.plans, evidence.selected!.plannedDays], [t.preparation, evidence.selected!.confirmedPreparationDays], [t.reviews, evidence.selected!.completedReviewDays]].map(([label, value]) =>
          <div key={label} className="min-w-0"><dt className="text-mu">{label}</dt><dd className="mt-1 font-semibold tabular-nums">{value}</dd></div>)}
      </dl>}
      {compact && <>
        {s.process.assessed > 0 && <p className="text-[11px] text-mu">{formatString(dict.profile.overviewV3.rules, { passed: s.process.passed, assessed: s.process.assessed })}</p>}
        <div className="border-t border-line pt-2" data-testid="overview-recent-trades">
          <header className="mb-1 flex flex-wrap items-center justify-between gap-1"><h3 className="text-xs font-semibold">{dict.profile.overviewV3.recent}</h3><Link href="/journal?tab=trades" className="inline-flex min-h-8 items-center rounded text-xs text-vi hover:text-tx focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">{dict.profile.overviewV3.trades} →</Link></header>
          {!s.recentClosed.length ? <p className="text-xs text-mu">{dict.profile.overviewV3.noClosed}</p> : <ul className="divide-y divide-line/60">{s.recentClosed.map(trade => {
            const at = reportInstant(trade.closedAt) ?? reportInstant(trade.openedAt);
            const result = dashboardFinance([trade], [], "R", timezone).result;
            return <li key={trade.id} className="flex min-h-7 min-w-0 items-center justify-between gap-2 py-1 text-xs" data-testid="overview-recent-trade">
              <span className="flex min-w-0 flex-wrap items-baseline gap-x-2"><span className="min-w-0 max-w-[150px] truncate font-semibold" title={trade.instrument}>{trade.instrument}</span><span className="text-[11px] text-mu">{trade.direction === "long" ? dict.profile.overviewV3.long : dict.profile.overviewV3.short} · <time title={dict.profile.overviewV3.tradeDate} dateTime={at === null ? undefined : new Date(at).toISOString()}>{at === null ? "—" : new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", timeZone: displayTimeZone(timezone) }).format(new Date(at))}</time></span></span>
              <span className="shrink-0 font-semibold tabular-nums">{formatFinance(result, "R", null, lang)}</span>
            </li>;
          })}</ul>}
        </div>
      </>}
      {!compact && !s.closedCount && !s.openedCount && !evidence.selected!.plannedDays && !incomplete && <p className="text-xs text-mu">{t.empty}</p>}
      <details className="rounded-lg border border-line px-3 py-2">
        <summary className="cursor-pointer rounded text-xs font-semibold text-vi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">{t.details}</summary>
        <div className="mt-3 space-y-2 text-xs text-mu">
          {compact && <dl className="grid grid-cols-3 gap-2" data-testid="profile-plan-facts">{[[t.plans, evidence.selected!.plannedDays], [t.preparation, evidence.selected!.confirmedPreparationDays], [t.reviews, evidence.selected!.completedReviewDays]].map(([label,value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
          {context && <p>{period === "all" ? periodLabel : date(context.from)} — {date(context.to)}</p>}
          <p>{t.method}</p><p>{t.distinction}</p><p>{t.history}</p>
          <dl className="grid grid-cols-2 gap-2">
            <div><dt>{t.opens}</dt><dd data-testid="profile-opened">{s.openedCount}</dd></div>
            <div><dt>{t.streak}</dt><dd data-testid="profile-activity-streak">{s.activityStreak}</dd></div>
            <div><dt>{t.rules}</dt><dd>{s.process.compliancePercent === null ? "—" : `${s.process.compliancePercent}%`} · {formatString(t.assessed, { n: s.process.assessed })}</dd></div>
            <div><dt>{t.notes}</dt><dd>{s.notesCount}</dd></div>
          </dl>
          <p>{t.activity}</p>
        </div>
      </details>
      <p className="text-[11px] text-mu">{t.source}</p>
    </>}
    <div className="flex flex-wrap items-center gap-2">
      <Link href="/journal?tab=reports" className={buttonClasses("secondary", "sm")}>{t.reports}</Link>
      {compact && <Link href="/profile?tab=stats" scroll={false} className={buttonClasses("ghost", "sm")}>{dict.profile.overviewV3.statistics}</Link>}
    </div>
  </section>;
}
