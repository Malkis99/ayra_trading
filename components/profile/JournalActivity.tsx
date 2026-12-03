"use client";

import React from "react";
import Link from "next/link";
import { useApp } from "@/lib/context";
import { formatString } from "@/lib/i18n";
import { formatFinance } from "@/lib/journal/dashboard-finance";
import { profileJournalEvidence, type ProfileJournalPeriod } from "@/lib/journal/profile-evidence";
import { useEvidenceSource } from "@/lib/journal/use-evidence-source";

/** Shared Profile read view. Rendering never saves a journal or awards progress. */
export function JournalActivity({ period = "30d", testId = "profile-journal", now = new Date() }: {
  period?: ProfileJournalPeriod; testId?: string; now?: Date;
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
  return <section className="min-w-0 space-y-3 rounded-2xl border border-line bg-s1/70 p-4" data-testid={testId} data-state={evidence.status} data-period={period} aria-label={t.title}>
    <header className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-sm font-semibold text-tx">{t.title}</h2>
      <span className="text-xs text-mu">{periodLabel} · {t.allAccounts}</span>
    </header>
    {!s ? <p className="text-sm text-mu" role="status">{evidence.status === "loading" ? t.loading : t.invalid}</p> : <>
      {incomplete && <p role="status" className="text-xs text-mu">{t.incomplete}</p>}
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {cards.map(card => <div key={card.id} data-testid={`profile-metric-${card.id}`} className="min-w-0 rounded-xl border border-line/70 bg-s2/40 px-3 py-2.5">
          <dt className="text-[11px] text-mu">{card.title}</dt>
          <dd className="mt-0.5 text-lg font-semibold tabular-nums text-tx">{card.value}</dd>
          {card.detail && <p className="mt-1 text-[11px] text-mu">{card.detail}</p>}
        </div>)}
      </dl>
      <dl className="grid grid-cols-3 gap-2 border-t border-line pt-3 text-xs" data-testid="profile-plan-facts">
        {[[t.plans, evidence.selected!.plannedDays], [t.preparation, evidence.selected!.confirmedPreparationDays], [t.reviews, evidence.selected!.completedReviewDays]].map(([label, value]) =>
          <div key={label} className="min-w-0"><dt className="text-mu">{label}</dt><dd className="mt-1 font-semibold tabular-nums">{value}</dd></div>)}
      </dl>
      {!s.closedCount && !s.openedCount && !evidence.selected!.plannedDays && !incomplete && <p className="text-xs text-mu">{t.empty}</p>}
      <details className="rounded-lg border border-line px-3 py-2">
        <summary className="cursor-pointer rounded text-xs font-semibold text-vi focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">{t.details}</summary>
        <div className="mt-3 space-y-2 text-xs text-mu">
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
    <Link href="/journal?tab=reports" className="inline-block rounded text-xs font-semibold text-vi hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vi">{t.reports}</Link>
  </section>;
}
